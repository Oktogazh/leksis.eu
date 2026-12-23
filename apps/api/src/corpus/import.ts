// Corpus importer core: turns a validated LoadedCorpus into the documents of ADR-0022 §2
// (`plugins`, `corpora`, `editions`, `segments`, `translations`) and writes them.
//
// Idempotent and patch-shaped (ADR-0022 §11): a segment's key is derived from its corpus,
// language, address and text, so re-importing the same corpus writes nothing new, and a
// changed text becomes a new segment while the old one keeps `current: false`. Nothing is
// ever deleted. A starting difficulty changed in the files reaches the stored sentence and its
// masks nobody has played; a rating moved by answers is never touched.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import {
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
import type { LoadedCorpus } from "./format";
import { ensureCorpusCollections } from "./schema";

const hex = (s: string, n: number) => createHash("sha256").update(s).digest("hex").slice(0, n);

/** What a segment's key keeps of its text, and what `CorpusLine.sourceHash` holds. */
export const textHash = (text: string): string => hex(text, 10);

export function segmentKey(corpus: string, language: string, address: number, text: string): string {
  return `${corpus}.${language}.${address}.${textHash(text)}`;
}

export function editionKey(corpus: string, language: string): string {
  return `${corpus}:${language}`;
}

export function translationKey(fromKey: string, toKey: string): string {
  return hex(`${fromKey}>${toKey}`, 24);
}

export interface ImportContext {
  ownerDID: string;
  certified: boolean;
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
      certified: ctx.certified,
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
      sourceLanguage: m.sourceLanguage,
      languages: Object.keys(m.files).sort(),
      certified: ctx.certified,
      purpose: m.purpose ?? "learning",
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
}

const BATCH = 5000;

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
async function syncDifficulties(db: Database, segments: SegmentDoc[]): Promise<{ changed: number; reseeded: number }> {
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

/** Write a validated corpus. The caller has validated it and checked the uploader. */
export async function writeCorpus(
  db: Database,
  c: LoadedCorpus,
  ctx: ImportContext,
  log: (m: string) => void = () => undefined,
): Promise<ImportResult> {
  await ensureCorpusCollections(db, log);
  const m = c.manifest;
  const { plugin, corpus } = planCorpus(c, ctx);

  // Plugin: created once; later imports add the corpus and refresh the display fields,
  // keeping the original owner and creation date, and a title written in the course editor.
  await db.query(aql`
    UPSERT { _key: ${plugin._key} }
    INSERT ${plugin}
    UPDATE {
      title: OLD.titleFromApp ? OLD.title : ${plugin.title}, summary: ${plugin.summary}, visibility: ${plugin.visibility},
      price: ${plugin.price}, certified: ${plugin.certified}, updatedAt: ${plugin.updatedAt},
      corpora: UNION_DISTINCT(OLD.corpora, ${plugin.corpora})
    }
    IN plugins`);
  await db.query(aql`UPSERT { _key: ${corpus._key} } INSERT ${corpus} REPLACE ${corpus} IN corpora`);

  const idx = keyIndex(c);
  const result: ImportResult = { segmentsCreated: 0, segmentsArchived: 0, edgesCreated: 0, edgesArchived: 0, editions: 0, difficultiesChanged: 0, exercisesReseeded: 0 };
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
    const cur = await db.query(aql`
      FOR s IN segments
        FILTER s.origin.corpus == ${m.id} AND s.language == ${tag}
        LET want = POSITION(${keys}, s._key)
        FILTER s.current != want
        UPDATE s WITH { current: want } IN segments
        RETURN NEW.current`);
    for (const v of await cur.all()) if (v === false) result.segmentsArchived++;
    await db.query(aql`UPSERT { _key: ${plan.edition._key} } INSERT ${plan.edition} REPLACE ${plan.edition} IN editions`);
    result.editions++;
  }
  for (const tag of tags) {
    const plan = planLanguage(c, tag, idx, ctx);
    result.edgesCreated += await importBatches(db, "translations", plan.edges);
    log(`${tag}: ${plan.segments.length} segments, ${plan.edges.length} edges`);
  }
  // An edge whose end is no longer current is history, not a live translation.
  const arch = await db.query(aql`
    FOR e IN translations
      FILTER e.corpus == ${m.id}
      LET live = DOCUMENT(e._from).current == true AND DOCUMENT(e._to).current == true
      FILTER e.current != live
      UPDATE e WITH { current: live } IN translations
      RETURN NEW.current`);
  for (const v of await arch.all()) if (v === false) result.edgesArchived++;
  return result;
}
