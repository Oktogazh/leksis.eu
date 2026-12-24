// What is left to do in a language, and which sentence is given to somebody who judges (ADR-0027 §6) or
// writes (ADR-0029).
//
// To judge: a text nobody has checked, or a sentence with several versions, unless this account has
// said something about each of them.

import { aql, type Database } from "arangojs";
import {
  neededIn, openVersions,
  type EditionRow, type JudgeOrder, type JudgeResponse, type SentenceVersion, type ToWrite, type WorkResponse, type WriteResponse,
} from "@leksis/types";
import { textsElsewhere } from "./read";
import { corpusSentences, direct, isClosed, sentenceKey, type CorpusInfo, type SourceSentence } from "./settle";

/** A sentence is near somebody's level within this many points. */
const NEAR = 200;
/** The one given is drawn among this many of the nearest, so that two people do not get the same. */
const AMONG = 10;
/** One in this many is drawn from anywhere: a first voter does not decide for good who sees a sentence. */
const ANYWHERE = 5;

/** A place in a corpus, and how hard its sentence is: one to judge, or one to write. */
export interface ToJudge {
  corpus: string;
  address: number;
  /** Null: nothing says how hard it is. */
  difficulty: number | null;
}

/**
 * How hard a sentence is: what the answers to its gaps say, else the level of those who voted on it,
 * else what its corpus says. One figure per address and language.
 */
export function sentenceDifficulty(known: { gaps: readonly number[]; voters: number | null; graded: number | null }): number | null {
  if (known.gaps.length) return Math.round(known.gaps.reduce((a, b) => a + b, 0) / known.gaps.length);
  return known.voters ?? known.graded;
}

/** The sentence to give. `level` null: of any difficulty. `list` is in the order of the texts. */
export function chooseToJudge<T extends ToJudge>(list: readonly T[], level: number | null, order: JudgeOrder, rng: () => number = Math.random): T | null {
  const any = (from: readonly T[]) => from[Math.floor(rng() * from.length)] ?? null;
  const far = (x: ToJudge) => (x.difficulty === null || level === null ? null : Math.abs(x.difficulty - level));
  if (order === "text") return list.find((x) => (far(x) ?? 0) <= NEAR) ?? list[0] ?? null;
  if (level === null || rng() < 1 / ANYWHERE) return any(list);
  const known = list.filter((x) => far(x) !== null).sort((a, b) => far(a)! - far(b)!);
  const near = known.filter((x) => far(x)! <= NEAR);
  if (near.length) return any(near.slice(0, AMONG));
  // Better a sentence nobody has rated than one known to be far.
  const unknown = list.filter((x) => x.difficulty === null);
  return unknown.length ? any(unknown) : any(known.slice(0, AMONG));
}

type Row = EditionRow & { address: number };
/** What an account wrote or voted on, and the sentence as it read it. */
interface Said {
  text: string;
  read: string;
  from: string;
}
interface Work {
  corpus: string;
  title: string;
  sourceLanguage: string;
  licence: string | null;
  total: number;
  /** Both in the order of the text. */
  toWrite: SourceSentence[];
  toJudge: Row[];
}

/** What there is to do in a language for an account, or for somebody without one; the corpora it may write in. */
async function work(db: Database, language: string, voter: string | null, only: string | null): Promise<Work[]> {
  const query = direct(db);
  const corpora = await query<CorpusInfo & { title: string; open: Row[]; done: string[] }>(aql`
    FOR c IN corpora
      FILTER ${only} == null OR c._key == ${only}
      LET p = DOCUMENT("plugins", c.plugin)
      FILTER p != null AND p.visibility != "private"
      LET rows = DOCUMENT("editions", CONCAT(c._key, ":", ${language})).rows || {}
      SORT c.title, c._key
      RETURN { key: c._key, title: c.title, owner: p.ownerDID, sourceLanguage: c.sourceLanguage, licence: c.licence, closures: c.closures || [],
        done: ATTRIBUTES(rows),
        open: (FOR a IN ATTRIBUTES(rows) FILTER rows[a].state == "to-verify" OR rows[a].disputed == true
          SORT TO_NUMBER(a) RETURN MERGE(rows[a], { address: TO_NUMBER(a) })) }`);
  const said = new Map<string, Said[]>();
  if (voter !== null) {
    for (const x of await query<Said & { sentence: string }>(aql`
      FOR c IN contributions FILTER c.did == ${voter} AND c.language == ${language} AND c.sentence != null
        RETURN { sentence: c.sentence, text: c.record.text || c.record.preferred, read: c.record.renders.text, from: c.record.renders.language }`)) said.set(x.sentence, [...(said.get(x.sentence) ?? []), x]);
  }
  const versions = new Map((await query<{ key: string; versions: SentenceVersion[] }>(aql`
    FOR v IN sentenceVersions FILTER v._key IN ${[...said.keys()]} RETURN { key: v._key, versions: v.versions }`)).map((v) => [v.key, v.versions]));

  const out: Work[] = [];
  for (const c of corpora) {
    if (isClosed(c) && c.owner !== voter) continue;
    const needed = new Map((await corpusSentences(db, query, c.key, c.sourceLanguage)).filter((s) => neededIn(language, s.tags ?? undefined)).map((s) => [s.address, s]));
    if (!needed.size) continue;
    const done = new Set(c.done.map(Number));
    const toJudge = c.open.filter((r) => {
      if (!needed.has(r.address)) return false;
      const mine = said.get(sentenceKey({ corpus: c.key, language, address: r.address }));
      if (!mine) return true;
      // Its source changed since they judged it: to judge again.
      if (r.outdated && !mine.some((m) => m.from !== c.sourceLanguage || m.read === needed.get(r.address)!.text)) return true;
      const all = versions.get(sentenceKey({ corpus: c.key, language, address: r.address })) ?? [];
      const open = openVersions(all);
      return (open.length ? open : all.filter((v) => v.status !== "superseded")).some((v) => !mine.some((m) => m.text === v.text));
    });
    const toWrite = [...needed.values()].filter((s) => !done.has(s.address));
    out.push({ corpus: c.key, title: c.title, sourceLanguage: c.sourceLanguage, licence: c.licence, total: needed.size, toWrite, toJudge });
  }
  return out;
}

export async function getWork(db: Database, language: string, voter: string | null): Promise<WorkResponse> {
  const found = await work(db, language, voter, null);
  return { language, corpora: found.map((w) => ({ corpus: w.corpus, title: w.title, total: w.total, toWrite: w.toWrite.length, toJudge: w.toJudge.length })) };
}

type Found<T> = { corpus: string; language: string; address: number; segment: string; it: T };

/** The difficulty of these sentences, in their order. */
async function rated<T>(db: Database, list: Found<T>[]): Promise<(Found<T> & ToJudge)[]> {
  const places = list.map((x) => ({ key: sentenceKey(x), segment: x.segment }));
  const known = await direct(db)<{ gaps: number[]; voters: number | null; graded: number | null }>(aql`
    FOR p IN ${places}
      RETURN {
        gaps: (FOR m IN DOCUMENT("exercises", CONCAT("s:", p.segment)).masks || []
          FILTER m.plays > 0 AND m.state != "failed" AND !(m.contested > 0) RETURN m.rating.r),
        voters: DOCUMENT("sentenceVersions", p.key).difficulty,
        graded: DOCUMENT("segments", p.segment).difficulty
      }`);
  return list.map((x, i) => ({ ...x, difficulty: sentenceDifficulty(known[i]!) }));
}

export interface JudgeQuery {
  language: string;
  corpus: string | null;
  voter: string | null;
  level: number | null;
  order: JudgeOrder;
  /** `corpus.address`, as in `not`. */
  after: string | null;
  not: readonly string[];
}

const placeName = (p: { corpus: string; address: number }) => `${p.corpus}.${p.address}`;

/** Those not skipped and, in the order of the text, those after the last one. */
function remaining<T>(list: Found<T>[], corpora: readonly string[], q: JudgeQuery): Found<T>[] {
  const [corpus = "", address] = (q.order === "text" && q.after?.split(".")) || [];
  const from = corpora.indexOf(corpus);
  const past = (x: Found<T>) => corpora.indexOf(x.corpus) > from || (x.corpus === corpus && x.address > Number(address));
  return list.filter((x) => !q.not.includes(placeName(x)) && (from < 0 || past(x)));
}

export async function getJudge(db: Database, q: JudgeQuery, rng: () => number = Math.random): Promise<JudgeResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  const all = found.flatMap((w) => w.toJudge.map((it): Found<Row> => ({ corpus: w.corpus, language: q.language, address: it.address, segment: it.segment, it })));
  const next = chooseToJudge(await rated(db, remaining(all, found.map((w) => w.corpus), q)), q.level, q.order, rng);
  return { next: next && { corpus: next.corpus, address: next.address, difficulty: next.difficulty }, left: all.length };
}

/**
 * Sentences to write, in the order to take them. Nothing says how hard they are in this language: they
 * are as hard as in the corpus's own.
 */
export async function getWrite(db: Database, q: JudgeQuery & { help: readonly string[]; limit: number }, rng: () => number = Math.random): Promise<WriteResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  const all = found.flatMap((w) => w.toWrite.map((s): Found<{ w: Work; s: SourceSentence }> => ({ corpus: w.corpus, language: w.sourceLanguage, address: s.address, segment: s.segment, it: { w, s } })));
  const rest = remaining(all, found.map((w) => w.corpus), q);
  let from = q.level === null ? rest.map((x) => ({ ...x, difficulty: null })) : await rated(db, rest);
  const next: ToWrite[] = [];
  while (next.length < q.limit) {
    const x = chooseToJudge(from, q.level, q.order, rng);
    if (!x) break;
    // In the order of the text, those passed over are not for this level: the next ones are further on.
    from = q.order === "text" ? from.slice(from.indexOf(x) + 1) : from.filter((y) => y !== x);
    const { w, s } = x.it;
    const elsewhere = new Map((await textsElsewhere(db, w.corpus, q.language, s.address)).map((t) => [t.language, t.text]));
    const texts = q.help.flatMap((language) => (elsewhere.has(language) ? [{ language, text: elsewhere.get(language)! }] : []));
    next.push({
      corpus: w.corpus, address: s.address, label: s.label ?? null, licence: w.licence ?? null, sourceLanguage: w.sourceLanguage,
      texts: texts.length || w.sourceLanguage === q.language ? texts : [{ language: w.sourceLanguage, text: s.text }],
      languages: elsewhere.size,
    });
  }
  return { next, left: all.length };
}
