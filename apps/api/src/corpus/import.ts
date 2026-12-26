// Corpus importer core: turns a validated LoadedCorpus into the documents of ADR-0022 §2
// (`plugins`, `corpora`, `editions`, `segments`, `translations`) and writes them.
//
// Idempotent and patch-shaped (ADR-0022 §11): a segment's key is derived from its corpus,
// language, address and text, so re-importing the same corpus writes nothing new, and a
// changed text becomes a new segment while the old one keeps `current: false`. Nothing is
// ever deleted. What people wrote is never overwritten either (ADR-0026): the sentences they wrote on
// are left out of every write here, then worked out again with the new texts beside theirs. A starting difficulty changed in the files reaches the stored sentence and its
// masks nobody has played; a rating moved by answers is never touched.

import { aql, type Database } from "arangojs";
import {
  ADDED_AFTER,
  neededIn,
  type CorpusDoc,
  type EditionDoc,
  type EditionRow,
  type ExerciseDoc,
  type PluginDoc,
  type SegmentDoc,
  type TranslationEdge,
} from "@leksis/types";
import { reseedUnplayed, summarize } from "../learning/masks";
import { change, recount, settleCorpus } from "../contributions/settle";
import type { Filed } from "../contributions/consensus";
import type { LoadedCorpus } from "./format";
import { editionKey, segmentKey, textHash, translationKey } from "./keys";
import { ensureCorpusCollections } from "./schema";
import { ensureCourseCollections } from "../courses/schema";

export interface ImportContext {
  ownerDID: string;
  now: string;
}

/** What one language contributes: its segments, its edition, and the edges INTO it. */
export interface LanguagePlan {
  language: string;
  segments: SegmentDoc[];
  edition: EditionDoc;
  edges: TranslationEdge[];
}

/** Address → segment key, per language: what an edge needs to find its source. */
export function keyIndex(c: LoadedCorpus): Map<string, Map<number, string>> {
  const idx = new Map<string, Map<number, string>>();
  for (const [tag, lines] of c.lines) {
    idx.set(tag, new Map(lines.map((l) => [l.address, segmentKey(c.manifest.id, tag, l.address, l.text)])));
  }
  return idx;
}

export function planLanguage(c: LoadedCorpus, tag: string, idx: Map<string, Map<number, string>>, ctx: ImportContext): LanguagePlan {
  const m = c.manifest;
  const lines = c.lines.get(tag) ?? [];
  const segments: SegmentDoc[] = [];
  const edges: TranslationEdge[] = [];
  const rows: Record<string, EditionRow> = {};
  // Counted on what the source language holds and this language needs: neither the addresses of
  // sentences withdrawn since, nor the plural forms it does not have.
  const needed = new Set((c.lines.get(m.sourceLanguage) ?? []).filter((l) => neededIn(tag, l.tags)).map((l) => l.address));
  let translated = 0;
  let toVerify = 0;
  for (const l of lines) {
    const key = idx.get(tag)!.get(l.address)!;
    const seg: SegmentDoc = {
      _key: key,
      text: l.text,
      language: tag,
      author: "import",
      version: m.version,
      current: true,
      origin: l.label ? { corpus: m.id, address: l.address, label: l.label } : { corpus: m.id, address: l.address },
      createdAt: ctx.now,
    };
    if (l.difficulty !== undefined) seg.difficulty = l.difficulty;
    if (l.tags?.length) seg.tags = l.tags;
    segments.push(seg);
    const src = l.from ? idx.get(l.from)?.get(l.address) : undefined;
    // The text it was made from is no longer the source: still shown, but to verify, and not linked
    // to the new text. Its edge from the old one is archived with it.
    const outdated = l.sourceHash !== undefined && src !== undefined && !src.endsWith(`.${l.sourceHash}`);
    const state = outdated ? "to-verify" : (l.state ?? "translated");
    if (needed.has(l.address)) {
      if (state === "translated") translated++;
      else toVerify++;
    }
    rows[String(l.address)] = { state, segment: key, from: l.from ?? null, ...(outdated && { outdated }) };
    if (src && !outdated) {
      edges.push({
        _key: translationKey(src, key),
        _from: `segments/${src}`,
        _to: `segments/${key}`,
        preference: 1,
        corpus: m.id,
        current: true,
        createdAt: ctx.now,
      });
    }
  }
  const toTranslate = needed.size - translated - toVerify;
  return {
    language: tag,
    segments,
    edges,
    edition: {
      _key: editionKey(m.id, tag),
      corpus: m.id,
      language: tag,
      rows,
      counts: { translated, toVerify, toTranslate },
      completion: needed.size ? Math.round((translated / needed.size) * 1000) / 10 : 0,
      updatedAt: ctx.now,
    },
  };
}

export function planCorpus(c: LoadedCorpus, ctx: ImportContext): { plugin: PluginDoc; corpus: CorpusDoc } {
  const m = c.manifest;
  return {
    plugin: {
      _key: m.plugin.id,
      title: m.plugin.title,
      summary: m.plugin.summary,
      ownerDID: ctx.ownerDID,
      visibility: m.plugin.visibility,
      price: m.plugin.price,
      corpora: [m.id],
      createdAt: ctx.now,
      updatedAt: ctx.now,
    },
    corpus: {
      _key: m.id,
      plugin: m.plugin.id,
      title: m.title,
      summary: m.summary,
      licence: m.licence ?? null,
      citation: m.citation,
      url: m.url ?? null,
      version: m.version,
      addresses: m.addresses,
      description: m.description ?? null,
      difficultyBands: m.difficultyBands ?? [],
      levels: m.levels ?? null,
      sourceLanguage: m.sourceLanguage,
      languages: Object.keys(m.files).sort(),
      purpose: m.purpose ?? "learning",
      ...(m.priority !== undefined && { priority: m.priority }),
      importedBy: ctx.ownerDID,
      importedAt: ctx.now,
    },
  };
}

export interface ImportResult {
  segmentsCreated: number;
  segmentsArchived: number;
  edgesCreated: number;
  edgesArchived: number;
  editions: number;
  /** Stored sentences whose starting difficulty the files changed. */
  difficultiesChanged: number;
  /** Exercises with an unplayed mask moved to its new starting difficulty. */
  exercisesReseeded: number;
  /** Sentences people wrote or voted on, kept as they left them. */
  contributed: number;
}

const BATCH = 5000;

/** Again when another writer (the firehose, in the API) changed the same document meanwhile. */
async function retried<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await f();
    } catch (err) {
      if ((err as { errorNum?: number }).errorNum !== 1200 || i >= 9) throw err;
      await new Promise((r) => setTimeout(r, 50 * (i + 1)));
    }
  }
}

/** What the files hold, for the sentences people wrote on. */
export function filedLines(c: LoadedCorpus): Map<string, Map<number, Omit<Filed, "at">>> {
  const texts = new Map([...c.lines].map(([tag, lines]) => [tag, new Map(lines.map((l) => [l.address, l.text]))]));
  return new Map([...c.lines].map(([tag, lines]) => [tag, new Map(lines.map((l) => {
    const source = l.from === undefined ? undefined : texts.get(l.from)?.get(l.address);
    const outdated = l.sourceHash !== undefined && source !== undefined && textHash(source) !== l.sourceHash;
    const base = l.from === undefined ? null : { language: l.from, text: outdated ? "" : (source ?? "") };
    return [l.address, { text: l.text, state: outdated ? "to-verify" as const : (l.state ?? "translated"), base }];
  }))]));
}

async function importBatches(db: Database, collection: string, docs: object[]): Promise<number> {
  let created = 0;
  for (let i = 0; i < docs.length; i += BATCH) {
    const r = await db.collection(collection).import(docs.slice(i, i + BATCH), { onDuplicate: "ignore", complete: true });
    created += r.created;
  }
  return created;
}

/**
 * Bring the stored starting difficulties in line with the files: absolute values, so a second run
 * changes nothing. Only this corpus's sentences, and only those the files grade. Masks still at
 * the start follow, whatever an interrupted run left behind; a mask that was played keeps its rating.
 */
export async function syncDifficulties(db: Database, segments: SegmentDoc[]): Promise<{ changed: number; reseeded: number }> {
  const graded = segments.filter((s) => s.difficulty !== undefined);
  if (!graded.length) return { changed: 0, reseeded: 0 };
  const want = Object.fromEntries(graded.map((s) => [s._key, s.difficulty!]));
  const cursor = await db.query(aql`
    LET want = ${want}
    FOR s IN segments
      FILTER s._key IN ATTRIBUTES(want) AND s.difficulty != want[s._key]
      UPDATE s WITH { difficulty: want[s._key] } IN segments
      RETURN 1`);
  const changed = (await cursor.all()).length;

  const exercises = db.collection("exercises");
  if (!(await exercises.exists())) return { changed, reseeded: 0 };
  let reseeded = 0;
  for (const s of graded) {
    // Learners may be playing meanwhile: written only if unchanged since it was read.
    for (let i = 0; ; i++) {
      const ex = (await exercises.document(`s:${s._key}`, { graceful: true })) as (ExerciseDoc & { _rev: string }) | null;
      const masks = ex && !ex.excluded && reseedUnplayed(ex.text, ex.language, ex.masks, s.difficulty!);
      if (!ex || !masks) break;
      try {
        await exercises.update(ex._key, { masks, ...summarize(masks) }, { ifMatch: ex._rev, mergeObjects: false });
        reseeded++;
        break;
      } catch (err) {
        if ((err as { errorNum?: number }).errorNum !== 1200 || i >= 9) throw err;
      }
    }
  }
  return { changed, reseeded };
}

/** Somebody started a course in the app at the address of this plugin, or the lessons of a course write this corpus. */
export class AddressHeld extends Error {}

/** Write a validated corpus. The caller has validated it and checked the uploader. */
export async function writeCorpus(
  db: Database,
  files: LoadedCorpus,
  ctx: ImportContext,
  log: (m: string) => void = () => undefined,
): Promise<ImportResult> {
  await ensureCorpusCollections(db, log);
  await ensureCourseCollections(db);
  // What its owner took out in the app stays out, though the files still have it (ADR-0041).
  const gone = await db.query(aql`RETURN ATTRIBUTES(DOCUMENT("corpora", ${files.manifest.id}).removed || {})[* RETURN TO_NUMBER(CURRENT)]`);
  const removed = new Set((await gone.next()) as number[]);
  const c: LoadedCorpus = removed.size ? { ...files, lines: new Map([...files.lines].map(([tag, lines]) => [tag, lines.filter((l) => !removed.has(l.address))])) } : files;
  const m = c.manifest;
  const { plugin, corpus } = planCorpus(c, ctx);

  const taken = await db.query(aql`LET c = DOCUMENT("corpora", ${corpus._key}) FILTER c.fromLessons == true RETURN 1`);
  if ((await taken.all()).length) throw new AddressHeld(`corpus ${corpus._key}: it holds the sentences written in the lessons of a course. Nothing was written: choose another corpus id`);

  // Plugin: created once; later imports add the corpus and refresh the display fields,
  // keeping the original owner and creation date, and a title written in the course editor.
  // An address where somebody else started a course in the app, still unpublished, is theirs.
  const written = await db.query(aql`
    LET started = DOCUMENT("courseDrafts", ${plugin._key}).owner
    FILTER started == null OR started == ${plugin.ownerDID} OR DOCUMENT("plugins", ${plugin._key}) != null
    UPSERT { _key: ${plugin._key} }
    INSERT ${plugin}
    UPDATE {
      title: OLD.titleFromApp ? OLD.title : ${plugin.title}, summary: ${plugin.summary}, visibility: ${plugin.visibility},
      price: ${plugin.price}, updatedAt: ${plugin.updatedAt},
      corpora: UNION_DISTINCT(OLD.corpora, ${plugin.corpora})
    }
    IN plugins
    RETURN 1`);
  if (!(await written.all()).length) throw new AddressHeld(`plugin ${plugin._key}: another account started a course at this address and has not published it. Nothing was written: choose another plugin id`);
  // Whether it is closed is its owner's to say, and its levels once they were written in the app, and languages added in the app stay.
  await retried(() => db.query(aql`
    LET old = DOCUMENT("corpora", ${corpus._key})
    LET added = (FOR e IN editions FILTER e.corpus == ${corpus._key} AND e.addedBy != null RETURN e.language)
    INSERT MERGE(${corpus}, { languages: SORTED_UNIQUE(APPEND(${corpus.languages}, added)) }, old.closures == null ? {} : { closures: old.closures }, old.removed == null ? {} : { removed: old.removed },
      old.levelsFromApp == true ? { levels: old.levels, levelsFromApp: true } : {})
      INTO corpora OPTIONS { overwriteMode: "replace" }`));

  const idx = keyIndex(c);
  const result: ImportResult = { segmentsCreated: 0, segmentsArchived: 0, edgesCreated: 0, edgesArchived: 0, editions: 0, difficultiesChanged: 0, exercisesReseeded: 0, contributed: 0 };
  // Segments first, every language, so each edge's both ends exist when edges go in.
  const tags = [...c.lines.keys()].sort();
  for (const tag of tags) {
    const plan = planLanguage(c, tag, idx, ctx);
    result.segmentsCreated += await importBatches(db, "segments", plan.segments);
    const synced = await syncDifficulties(db, plan.segments);
    result.difficultiesChanged += synced.changed;
    result.exercisesReseeded += synced.reseeded;
    const keys = plan.segments.map((s) => s._key);
    // Archive what this import superseded; revive a text that came back.
    const cur = await retried(() => db.query(aql`
      LET people = (FOR v IN sentenceVersions FILTER v.corpus == ${m.id} AND v.language == ${tag} RETURN v.address)
      FOR s IN segments
        FILTER s.origin.corpus == ${m.id} AND s.language == ${tag} AND s.origin.address NOT IN people AND s.origin.address <= ${ADDED_AFTER}
        LET want = POSITION(${keys}, s._key)
        FILTER s.current != want
        UPDATE s WITH { current: want } IN segments
        RETURN NEW.current`));
    for (const v of await cur.all()) if (v === false) result.segmentsArchived++;
    await retried(() => db.query(aql`
      LET old = DOCUMENT("editions", ${plan.edition._key})
      LET kept = (FOR a IN ATTRIBUTES(old.rows || {}) FILTER old.rows[a].contributed == true OR TO_NUMBER(a) > ${ADDED_AFTER} RETURN a)
      INSERT MERGE(${plan.edition}, { rows: MERGE(${plan.edition.rows}, ZIP(kept, (FOR a IN kept RETURN old.rows[a]))) },
        old.addedBy == null ? {} : { addedBy: old.addedBy, addedAt: old.addedAt })
        INTO editions OPTIONS { overwriteMode: "replace" }`));
    result.editions++;
  }
  for (const tag of tags) {
    const plan = planLanguage(c, tag, idx, ctx);
    result.edgesCreated += await importBatches(db, "translations", plan.edges);
    log(`${tag}: ${plan.segments.length} segments, ${plan.edges.length} edges`);
  }
  // A link made while its translation was to verify again, and that the files now give as good.
  const doubtful = await db.query(aql`FOR e IN translations FILTER e.corpus == ${m.id} AND e.outdated == true RETURN e._key`);
  const stale = new Set((await doubtful.all()) as string[]);
  if (stale.size) {
    const good = tags.flatMap((tag) => planLanguage(c, tag, idx, ctx).edges.map((e) => e._key)).filter((k) => stale.has(k));
    await retried(() => db.query(aql`FOR k IN ${good} UPDATE k WITH { outdated: false, preference: 1 } IN translations`));
  }
  // An edge whose end is no longer current is history, not a live translation.
  const arch = await retried(() => db.query(aql`
    FOR e IN translations
      FILTER e.corpus == ${m.id}
      LET live = DOCUMENT(e._from).current == true AND DOCUMENT(e._to).current == true
      FILTER e.current != live
      UPDATE e WITH { current: live } IN translations
      RETURN NEW.current`));
  for (const v of await arch.all()) if (v === false) result.edgesArchived++;
  result.contributed = await settleCorpus(db, m.id, filedLines(files));
  // The files say nothing of the sentences their owner added in the app: every language is counted again with them.
  const added = await db.query(aql`
    FOR s IN segments FILTER s.origin.corpus == ${m.id} AND s.language == ${m.sourceLanguage} AND s.origin.address > ${ADDED_AFTER} LIMIT 1 RETURN 1`);
  if ((await added.all()).length) {
    const all = await db.query(aql`FOR e IN editions FILTER e.corpus == ${m.id} RETURN e.language`);
    for (const language of (await all.all()) as string[]) await change(db, (query) => recount(db, query, m.id, language, m.sourceLanguage));
  }
  return result;
}
