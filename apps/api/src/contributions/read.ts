// What the pages where people translate read: a corpus's sentences in one language, one sentence with
// all its versions, and what became of a record.

import { aql, type Database } from "arangojs";
import {
  neededIn,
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
} from "@leksis/types";
import { editionKey } from "../corpus/keys";
import { contributionKey, corpusSentences, direct, sentenceKey, type SentenceDoc } from "./settle";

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
  const found = await direct(db)<Pick<SegmentDoc, "_key" | "text">>(aql`FOR s IN segments FILTER s._key IN ${keys} RETURN KEEP(s, "_key", "text")`);
  const texts = new Map(found.map((s) => [s._key, s.text]));
  return list.map(({ address, label, row, source }) => ({
    address,
    label,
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

/** One sentence with everything about it; null when the corpus has none there for that language. */
export async function getSentence(
  db: Database, corpus: OpenCorpus, language: string, address: number, from: string, others: string[],
): Promise<SentenceResponse | null> {
  const { list: all } = await lines(db, corpus, language, from);
  const at = all.findIndex((l) => l.address === address);
  if (at < 0) return null;
  const query = direct(db);
  const [rows, [doc], imported, elsewhere] = await Promise.all([
    withTexts(db, all.slice(Math.max(0, at - 2), at + 3)),
    query<SentenceDoc>(aql`FOR v IN sentenceVersions FILTER v._key == ${sentenceKey({ corpus: corpus.key, language, address })} RETURN v`),
    query<{ text: string; createdAt: string }>(aql`
      FOR s IN segments FILTER s._key == ${all[at]!.row?.segment ?? ""} RETURN KEEP(s, "text", "createdAt")`),
    query<SentenceResponse["others"][number]>(aql`
      FOR l IN ${others}
        LET row = DOCUMENT("editions", CONCAT(${corpus.key}, ":", l)).rows[${String(address)}]
        FILTER row != null
        RETURN { language: l, text: DOCUMENT("segments", row.segment).text, state: row.state }`),
  ]);
  const row = rows.find((r) => r.address === address)!;
  const own = all[at]!.row;
  const alone: SentenceVersion[] = imported.map((s) => ({
    text: s.text, authors: ["import"], uri: null, createdAt: s.createdAt, status: "current", rating: 1000, agreements: 0,
    from: own?.from ?? null, outdated: row.outdated,
  }));
  return {
    corpus: corpus.key, language, ...row,
    neighbours: rows.filter((r) => r !== row),
    versions: doc?.versions ?? alone,
    history: doc?.history ?? alone.map((v) => ({ at: v.createdAt, text: v.text, author: "import", why: "import" })),
    others: elsewhere,
  };
}

/** What became of these records, for the app that wrote them. */
export async function getContributions(db: Database, uris: string[]): Promise<ContributionStatus[]> {
  const found = await direct(db)<{ uri: string; removed: boolean; text: string | null; refused: ContributionRefusal | null; versions: SentenceVersion[] }>(aql`
    FOR c IN contributions FILTER c._key IN ${uris.map(contributionKey)}
      LET v = c.sentence == null ? null : DOCUMENT("sentenceVersions", c.sentence)
      RETURN { uri: c.uri, removed: c.removed == true, text: c.record.text, refused: c.refused || v.refused[c._key], versions: v.versions || [] }`);
  const by = new Map(found.map((f) => [f.uri as ContributionDoc["uri"], f]));
  return uris.map((uri): ContributionStatus => {
    const f = by.get(uri);
    if (!f) return { uri, state: "unknown" };
    if (f.refused) return { uri, state: "refused", reason: f.refused };
    if (f.removed) return { uri, state: "removed" };
    const version = f.versions.find((v) => v.text === f.text)?.status;
    return { uri, state: "indexed", ...(version && { version }) };
  });
}
