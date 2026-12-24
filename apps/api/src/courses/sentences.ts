// The sentences written in the lessons of a course, from their recordings (ADR-0025, amendment
// "sentences from a recording"). A publication writes them, in its own transaction, in a corpus that is
// only theirs: an import of the plugin's other corpora archives what its files do not hold, and must not
// meet them. A sentence keeps its address by its id: neither is given to another one, ever.

import { aql, type Database } from "arangojs";
import { lessonCorpusId, type CorpusDoc, type CourseContent, type CorpusLine, type LessonSentence, type PluginDoc } from "@leksis/types";
import { filedLines, keyIndex, planCorpus, planLanguage } from "../corpus/import";
import type { LoadedCorpus } from "../corpus/format";
import { recount, settleCorpus } from "../contributions/settle";
import { logError } from "../log";

export const LESSON_CORPUS_COLLECTIONS = ["corpora", "editions", "segments", "translations"];

type Query = <T>(q: ReturnType<typeof aql>) => Promise<T[]>;
const direct = (db: Database): Query => async <T>(q: ReturnType<typeof aql>) => (await db.query(q)).all() as Promise<T[]>;

/** `other`: something else has this corpus's id. */
const stateOf = (c: Pick<CorpusDoc, "plugin" | "fromLessons"> | undefined, plugin: string) =>
  !c ? "none" : c.fromLessons && c.plugin === plugin ? "own" : "other";
const readCorpus = async (query: Query, plugin: string) =>
  (await query<CorpusDoc>(aql`LET c = DOCUMENT("corpora", ${lessonCorpusId(plugin)}) FILTER c != null RETURN c`))[0];

export const lessonCorpusState = async (db: Database, plugin: string) => stateOf(await readCorpus(direct(db), plugin), plugin);

/** Sentence id → address, for every sentence ever published in this course. Segments are never deleted. */
async function known(query: Query, corpus: string): Promise<Map<string, number>> {
  const rows = await query<[string, number]>(aql`
    FOR s IN segments FILTER s.origin.corpus == ${corpus} AND s.origin.sentence != null RETURN DISTINCT [s.origin.sentence, s.origin.address]`);
  return new Map(rows);
}

/** Addresses people wrote on, in any language: they stay in the corpus, whatever the lessons become. */
const writtenOn = async (query: Query, corpus: string) =>
  new Set(await query<number>(aql`FOR v IN sentenceVersions FILTER v.corpus == ${corpus} RETURN DISTINCT v.address`));

/** The addresses there will be once this course is published, but for its new sentences, which have none yet. */
export async function lessonCorpusAddresses(db: Database, c: CourseContent): Promise<Set<number>> {
  const corpus = lessonCorpusId(c.plugin);
  const at = await known(direct(db), corpus);
  return new Set([...c.lessons.flatMap((l) => l.sentences ?? []).flatMap((s) => at.get(s.id) ?? []), ...(await writtenOn(direct(db), corpus))]);
}

function corpusOf(c: CourseContent, plugin: PluginDoc, sentences: readonly LessonSentence[], addresses: ReadonlyMap<string, number>, last: number): LoadedCorpus {
  const lines = new Map<string, CorpusLine[]>([[c.teaches, []]]);
  for (const s of sentences) {
    const address = addresses.get(s.id)!;
    lines.get(c.teaches)!.push({ address, text: s.text });
    for (const [tag, text] of Object.entries(s.translations ?? {})) lines.set(tag, [...(lines.get(tag) ?? []), { address, text, from: c.teaches }]);
  }
  return {
    lines,
    manifest: {
      format: 1, id: lessonCorpusId(c.plugin), title: plugin.title, summary: "The sentences of the lessons, written from their recordings.",
      citation: plugin.title, version: c.version, sourceLanguage: c.teaches, addresses: last,
      plugin: { id: plugin._key, title: plugin.title, summary: plugin.summary, visibility: plugin.visibility, price: plugin.price },
      files: Object.fromEntries([...lines.keys()].map((tag) => [tag, `${tag}.jsonl`])),
    },
  };
}

export interface LessonCorpus {
  corpus: LoadedCorpus;
  addresses: Map<string, number>;
}

/** Bring the corpus in line with the lessons. Like an import, it leaves alone the sentences people wrote on. */
export async function writeLessonCorpus(query: Query, c: CourseContent, ctx: { by: string; now: string }): Promise<LessonCorpus | { refused: string }> {
  const before = await readCorpus(query, c.plugin);
  if (stateOf(before, c.plugin) === "other") return { refused: "the name of the corpus of these lessons is taken by another corpus" };
  const [plugin] = await query<PluginDoc>(aql`RETURN DOCUMENT("plugins", ${c.plugin})`);
  const sentences = c.lessons.flatMap((l) => l.sentences ?? []);
  const key = lessonCorpusId(c.plugin);
  const addresses = await known(query, key);
  let last = Math.max(before?.addresses ?? 0, ...addresses.values());
  for (const s of sentences) if (!addresses.has(s.id)) addresses.set(s.id, ++last);

  const corpus = corpusOf(c, plugin!, sentences, addresses, last);
  const context = { ownerDID: ctx.by, certified: plugin!.certified, now: ctx.now };
  const doc: CorpusDoc = { ...planCorpus(corpus, context).corpus, fromLessons: true };
  await query(aql`
    LET old = DOCUMENT("corpora", ${key})
    LET added = (FOR e IN editions FILTER e.corpus == ${key} AND e.addedBy != null RETURN e.language)
    INSERT MERGE(${doc}, { languages: SORTED_UNIQUE(APPEND(${doc.languages}, added)) }, old.closures == null ? {} : { closures: old.closures })
      INTO corpora OPTIONS { overwriteMode: "replace" }`);
  await query(aql`
    LET p = DOCUMENT("plugins", ${c.plugin})
    UPDATE p WITH { corpora: PUSH(p.corpora, ${key}, true) } IN plugins`);

  // A language no sentence is translated into any more keeps an edition, empty but for what people wrote.
  const editions = await query<string>(aql`FOR e IN editions FILTER e.corpus == ${key} RETURN e.language`);
  const ids = new Map([...addresses].map(([id, address]) => [address, id]));
  const idx = keyIndex(corpus);
  // Taken out of the lessons, but written on: left as it is in every language, or its translations would have no original.
  const inLessons = new Set(sentences.map((s) => addresses.get(s.id)!));
  const held = [...(await writtenOn(query, key))].filter((a) => !inLessons.has(a));
  const plans = [...new Set([...corpus.lines.keys(), ...editions])].map((tag) => planLanguage(corpus, tag, idx, context));
  for (const { language, segments, edition } of plans) {
    const docs = segments.map((s) => ({ ...s, origin: { ...s.origin, sentence: ids.get(s.origin.address)! } }));
    await query(aql`FOR s IN ${docs} INSERT s INTO segments OPTIONS { overwriteMode: "ignore" }`);
    await query(aql`
      LET people = (FOR v IN sentenceVersions FILTER v.corpus == ${key} AND v.language == ${language} RETURN v.address)
      FOR s IN segments
        FILTER s.origin.corpus == ${key} AND s.language == ${language} AND s.origin.address NOT IN people AND s.origin.address NOT IN ${held}
        LET want = s._key IN ${docs.map((s) => s._key)}
        FILTER s.current != want
        UPDATE s WITH { current: want } IN segments`);
    await query(aql`
      LET old = DOCUMENT("editions", ${edition._key})
      LET kept = (FOR a IN ATTRIBUTES(old.rows || {}) FILTER old.rows[a].contributed == true OR TO_NUMBER(a) IN ${held} RETURN a)
      INSERT MERGE(${edition}, { rows: MERGE(${edition.rows}, ZIP(kept, (FOR a IN kept RETURN old.rows[a]))) },
        old.addedBy == null ? {} : { addedBy: old.addedBy, addedAt: old.addedAt })
        INTO editions OPTIONS { overwriteMode: "replace" }`);
  }
  await query(aql`
    FOR e IN ${plans.flatMap((p) => p.edges)}
      UPSERT { _key: e._key } INSERT e UPDATE { outdated: false, preference: 1 } IN translations`);
  await query(aql`
    FOR e IN translations
      FILTER e.corpus == ${key}
      LET live = DOCUMENT(e._from).current == true AND DOCUMENT(e._to).current == true
      FILTER e.current != live
      UPDATE e WITH { current: live } IN translations`);
  return { corpus, addresses };
}

/** What people wrote about these sentences, worked out again beside the new texts. The course is already published: a failure is repaired by the next one. */
export async function resettle(db: Database, corpus: LoadedCorpus): Promise<void> {
  try {
    await settleCorpus(db, corpus.manifest.id, filedLines(corpus));
    // An original that stays only for its translations is counted here: nobody wrote on it in its own language.
    const { id, sourceLanguage } = corpus.manifest;
    const languages = await direct(db)<string>(aql`FOR e IN editions FILTER e.corpus == ${id} RETURN e.language`);
    for (const language of languages) await recount(db, direct(db), id, language, sourceLanguage);
  } catch (err) {
    logError(`contributions of ${corpus.manifest.id} not settled again`, err);
  }
}
