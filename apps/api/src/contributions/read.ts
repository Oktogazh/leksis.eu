// What the pages where people translate read: a corpus's sentences in one language, one sentence with
// all its versions, and what became of a record.

import { aql, type Database } from "arangojs";
import {
  LEKSIS_COMMENT_COLLECTION,
  LEKSIS_SEGMENT_COLLECTION,
  neededIn,
  VOTES,
  type ContributionDoc,
  type ContributionRefusal,
  type ContributionStatus,
  type EditionRow,
  type SegmentDoc,
  type SentenceFilter,
  type SentenceResponse,
  type SentenceRow,
  type SentencesResponse,
  type SentenceVersion,
  WRITTEN_PAGE,
  type WrittenResponse,
} from "@leksis/types";
import { editionKey } from "../corpus/keys";
import { commentStatuses } from "./comments";
import { accountVotes, contributionKey, corpusSentences, direct, isClosed, sentenceKey, type CorpusInfo, type SentenceDoc } from "./settle";

type Rows = Record<string, EditionRow>;

export interface OpenCorpus {
  key: string;
  sourceLanguage: string;
}

/**
 * The lines of a corpus in a language and in the one read, in order, for the addresses it needs. A
 * language the corpus does not have yet has them all to translate: its first sentence can be written
 * before anybody logs in, and it adds the language.
 */
async function lines(db: Database, corpus: OpenCorpus, language: string, from: string) {
  const query = direct(db);
  const [sentences, found] = await Promise.all([
    corpusSentences(db, query, corpus.key, corpus.sourceLanguage),
    query<{ key: string; rows: Rows }>(aql`
      FOR e IN editions FILTER e._key IN ${[editionKey(corpus.key, language), editionKey(corpus.key, from)]} RETURN { key: e._key, rows: e.rows }`),
  ]);
  const rowsOf = (tag: string) => found.find((f) => f.key === editionKey(corpus.key, tag))?.rows ?? null;
  const target = rowsOf(language);
  const read = from === corpus.sourceLanguage ? null : rowsOf(from);
  const list = sentences.filter((s) => neededIn(language, s.tags ?? undefined)).map((s) => {
    const other = read?.[s.address]?.segment;
    return { address: s.address, label: s.label, row: target?.[s.address], source: other ? { language: from, segment: other } : { language: corpus.sourceLanguage, segment: s.segment } };
  });
  return { list, added: target !== null };
}
type Line = Awaited<ReturnType<typeof lines>>["list"][number];

async function withTexts(db: Database, list: Line[]): Promise<SentenceRow[]> {
  const keys = [...new Set(list.flatMap((l) => [l.source.segment, ...(l.row ? [l.row.segment] : [])]))];
  const found = await direct(db)<Pick<SegmentDoc, "_key" | "text" | "difficulty">>(aql`FOR s IN segments FILTER s._key IN ${keys} RETURN KEEP(s, "_key", "text", "difficulty")`);
  const difficulties = new Map(found.map((s) => [s._key, s.difficulty]));
  const texts = new Map(found.map((s) => [s._key, s.text]));
  return list.map(({ address, label, row, source }) => ({
    address,
    label,
    difficulty: (row && difficulties.get(row.segment)) ?? difficulties.get(source.segment) ?? null,
    source: { language: source.language, text: texts.get(source.segment) ?? "" },
    text: row ? (texts.get(row.segment) ?? null) : null,
    state: row?.state ?? "to-translate",
    outdated: row?.outdated === true,
    disputed: row?.disputed === true,
  }));
}

const passes = (filter: SentenceFilter, row: EditionRow | undefined): boolean =>
  filter === "all" || (filter === "disputed" ? row?.disputed === true : (row?.state ?? "to-translate") === filter);

/** One page of a corpus in a language. */
export async function getSentences(
  db: Database, corpus: OpenCorpus, language: string, from: string, filter: SentenceFilter, after: number, limit: number,
): Promise<SentencesResponse> {
  const { list: all, added } = await lines(db, corpus, language, from);
  const matching = all.filter((l) => passes(filter, l.row));
  const rest = matching.filter((l) => l.address > after);
  const page = rest.slice(0, limit);
  return {
    corpus: corpus.key, language, from, added, total: matching.length,
    sentences: await withTexts(db, page),
    next: rest.length > page.length ? page.at(-1)!.address : null,
  };
}

/**
 * The sentence in every other language that has it. Read from the segments, language by language: an
 * edition holds a row for each of its sentences, and a corpus may have two hundred of them.
 */
export async function textsElsewhere(db: Database, corpus: string, language: string, address: number): Promise<{ language: string; text: string }[]> {
  return direct(db)(aql`
    FOR l IN DOCUMENT("corpora", ${corpus}).languages
      FILTER l != ${language}
      LET text = FIRST(FOR s IN segments
        FILTER s.origin.corpus == ${corpus} AND s.language == l AND s.origin.address == ${address} AND s.current == true
        RETURN s.text)
      FILTER text != null
      RETURN { language: l, text }`);
}

/** Languages read beyond those missing, in case some of the most complete lack the sentence. */
const SPARE = 3;

/** One sentence with everything about it; null when the corpus has none there for that language. `themselves`: `voter` is asking. */
export async function getSentence(
  db: Database, corpus: CorpusInfo, language: string, address: number, from: string, others: string[], voter: string | null = null, atLeast = 0, themselves = false,
): Promise<SentenceResponse | null> {
  const { list: all } = await lines(db, corpus, language, from);
  const at = all.findIndex((l) => l.address === address);
  if (at < 0) return null;
  const query = direct(db);
  /** The sentence in these languages, in their order, where they have it. */
  const textsIn = (languages: string[]) => query<SentenceResponse["others"][number]>(aql`
    FOR l IN ${languages}
      LET row = DOCUMENT("editions", CONCAT(${corpus.key}, ":", l)).rows[${String(address)}]
      FILTER row != null
      RETURN { language: l, text: DOCUMENT("segments", row.segment).text, state: row.state }`);
  const [rows, [doc], imported, elsewhere, everywhere] = await Promise.all([
    withTexts(db, all.slice(Math.max(0, at - 2), at + 3)),
    query<SentenceDoc>(aql`FOR v IN sentenceVersions FILTER v._key == ${sentenceKey({ corpus: corpus.key, language, address })} RETURN v`),
    query<{ text: string; createdAt: string }>(aql`
      FOR s IN segments FILTER s._key == ${all[at]!.row?.segment ?? ""} RETURN KEEP(s, "text", "createdAt")`),
    textsIn(others),
    textsElsewhere(db, corpus.key, language, address),
  ]);
  const row = rows.find((r) => r.address === address)!;
  // Too few of the languages asked for have it: its own language, then the most complete ones.
  const shown = [language, row.source.language];
  const missing = atLeast - elsewhere.filter((o) => !shown.includes(o.language)).length;
  if (missing > 0) {
    // The languages first, without their `rows`: an edition holds a row for each of its sentences.
    const candidates = await query<string>(aql`
      FOR e IN editions
        FILTER e.corpus == ${corpus.key} AND e.language NOT IN ${[...shown, ...elsewhere.map((o) => o.language)]}
        SORT e.language != ${corpus.sourceLanguage}, e.completion DESC, e.language
        LIMIT ${missing + SPARE}
        RETURN e.language`);
    elsewhere.push(...(await textsIn(candidates)).slice(0, missing));
  }
  const own = all[at]!.row;
  const alone: SentenceVersion[] = imported.map((s) => ({
    text: s.text, authors: ["import"], uri: null, createdAt: s.createdAt, status: "current", score: VOTES.unsettled, agreements: 0,
    from: own?.from ?? null, outdated: row.outdated,
  }));
  const place = { corpus: corpus.key, language, address };
  return {
    corpus: corpus.key, language, ...row,
    neighbours: rows.filter((r) => r !== row),
    // Without a score: worked out by the former release, until db:init has passed.
    versions: doc?.versions.map((v) => ({ ...v, score: v.score ?? 0 })) ?? alone,
    history: doc?.history ?? alone.map((v) => ({ at: v.createdAt, text: v.text, author: "import", why: "import" })),
    others: elsewhere,
    languages: everywhere.length,
    sourceLanguage: corpus.sourceLanguage,
    licence: corpus.licence,
    owner: corpus.owner,
    closed: isClosed(corpus),
    ...(await accountVotes(db, corpus, place, voter, themselves)),
    effects: [],
  };
}

/** What became of these records, for the app that wrote them. */
export async function getContributions(db: Database, uris: string[]): Promise<ContributionStatus[]> {
  const comments = await commentStatuses(db, uris.filter((uri) => uri.split("/")[3] === LEKSIS_COMMENT_COLLECTION));
  const found = await direct(db)<{ uri: string; cid: string | null; removed: boolean; text: string | null; refused: ContributionRefusal | null; versions: SentenceVersion[] }>(aql`
    FOR c IN contributions FILTER c._key IN ${uris.map(contributionKey)}
      LET v = c.sentence == null ? null : DOCUMENT("sentenceVersions", c.sentence)
      RETURN { uri: c.uri, cid: c.cid, removed: c.removed == true, text: c.record.text, refused: c.refused || v.refused[c._key], versions: v.versions || [] }`);
  const by = new Map(found.map((f) => [f.uri as ContributionDoc["uri"], f]));
  return uris.map((uri): ContributionStatus => {
    const comment = comments.get(uri);
    if (comment) return comment;
    const f = by.get(uri);
    if (!f) return { uri, state: "unknown" };
    const cid = f.cid !== null && { cid: f.cid };
    if (f.refused) return { uri, state: "refused", reason: f.refused, ...cid };
    if (f.removed) return { uri, state: "removed" };
    const version = f.versions.find((v) => v.text === f.text)?.status;
    return { uri, state: "indexed", ...cid, ...(version && { version }) };
  });
}

/** What an account wrote, the last first, with the score each text has now. */
export async function getWritten(
  db: Database, { author, language, corpus: only, help, before }: { author: string; language: string | null; corpus: string | null; help: readonly string[]; before: number },
): Promise<WrittenResponse> {
  type Row = Omit<WrittenResponse["texts"][number], "at"> & { at: number };
  // Not those of a private plugin: its sentences are read by nobody here.
  const rows = await direct(db)<Row>(aql`
    FOR c IN contributions
      FILTER c.did == ${author} AND c.at < ${before} AND c.sentence != null AND c.record.$type == ${LEKSIS_SEGMENT_COLLECTION}
      FILTER ${language} == null OR c.language == ${language}
      FILTER ${only} == null OR c.record.renders.corpus == ${only}
      LET corpus = DOCUMENT("corpora", c.record.renders.corpus)
      FILTER corpus != null AND DOCUMENT("plugins", corpus.plugin).visibility != "private"
      SORT c.at DESC
      LIMIT ${WRITTEN_PAGE + 1}
      LET s = DOCUMENT("sentenceVersions", c.sentence)
      LET v = FIRST(FOR x IN s.versions || [] FILTER x.text == c.record.text RETURN x)
      LET shown = FIRST(FOR x IN s.versions || [] FILTER x.status == "current" RETURN x.text)
      LET source = FIRST(FOR l IN PUSH(${help}, corpus.sourceLanguage)
        FILTER l != c.language
        LET text = FIRST(FOR x IN segments
          FILTER x.origin.corpus == corpus._key AND x.language == l AND x.origin.address == c.record.renders.address AND x.current == true
          RETURN x.text)
        FILTER text != null
        LIMIT 1
        RETURN { language: l, text })
      RETURN { uri: c.uri, corpus: corpus._key, address: c.record.renders.address, language: c.language, source, text: c.record.text, at: c.at,
        version: v == null ? null : { status: v.status, score: v.score || 0 }, reason: s.refused[c._key],
        shown: shown == c.record.text ? null : shown }`);
  const page = rows.slice(0, WRITTEN_PAGE);
  return {
    texts: page.map(({ reason, at, ...t }) => ({ ...t, at: new Date(at).toISOString(), ...(reason && { reason }) })),
    next: rows.length > page.length ? page.at(-1)!.at : null,
  };
}
