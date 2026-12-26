// What there is to do in a language, and which sentence is given to somebody who judges or writes (ADR-0044 §2 and §3).
//
// To judge: every sentence with a text, until this account has said something about it: a vote on a version, or a
// version of its own. It comes back once somebody writes another version. No corpus is ever finished for good.
//
// To write: every sentence without a text; when there is none, those that have one, to say better.
//
// The page of the docs that says all of this is `choosing-sentences.md`: a change here is a change there.

import { aql, type Database } from "arangojs";
import {
  CHOICE, neededIn, openVersions,
  LEKSIS_SEGMENT_COLLECTION, type EditionRow, type JudgeOrder, type JudgeResponse, type SentenceVersion, type ToWrite, type WorkResponse, type WriteResponse,
} from "@leksis/types";
import { editionKey } from "../corpus/keys";
import { textsElsewhere } from "./read";
import { corpusSentences, direct, isClosed, sentenceKey, type CorpusInfo, type SourceSentence } from "./settle";

const { near: NEAR, among: AMONG, anywhere: ANYWHERE, close: CLOSE, odds: ODDS } = CHOICE;
/** Sentences are rated by this many at a time, until enough are near… */
const BATCH = 300;
/** …and never more than this many for one call. */
export const MOST_RATED = 1_200;
/** Editions whose lines are kept in memory. */
const KEPT_EDITIONS = 60;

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

/**
 * The sentence to give, among those rated (`list`, in the order of the texts). `level` null: of any difficulty.
 * `all`: where the one in five from anywhere is drawn, rated or not.
 */
export function chooseToJudge<T extends ToJudge>(list: readonly T[], level: number | null, order: JudgeOrder, rng: () => number = Math.random, all: readonly T[] = list): T | null {
  const any = (from: readonly T[]) => from[Math.floor(rng() * from.length)] ?? null;
  const far = (x: ToJudge) => (x.difficulty === null || level === null ? null : Math.abs(x.difficulty - level));
  if (order === "text") return list.find((x) => (far(x) ?? 0) <= NEAR) ?? list[0] ?? null;
  if (level === null || rng() < 1 / ANYWHERE) return any(all);
  return nearest(list, level, rng);
}

/** One among those nearest to a level. */
function nearest<T extends ToJudge>(list: readonly T[], level: number, rng: () => number): T | null {
  const any = (from: readonly T[]) => from[Math.floor(rng() * from.length)] ?? null;
  const far = (x: ToJudge) => (x.difficulty === null ? null : Math.abs(x.difficulty - level));
  const known = list.filter((x) => far(x) !== null).sort((a, b) => far(a)! - far(b)!);
  const near = known.filter((x) => far(x)! <= NEAR);
  if (near.length) return any(near.slice(0, AMONG));
  // Better a sentence nobody has rated than one known to be far.
  const unknown = list.filter((x) => x.difficulty === null);
  return unknown.length ? any(unknown) : any(known.slice(0, AMONG));
}

/** What a vote is worth on a sentence, from the most to the least. */
export type Need = keyof typeof ODDS;

/** `gap`: between the scores of the two best versions; undefined when there is one version. */
export const needOf = (row: Pick<EditionRow, "state">, gap: number | undefined): Need =>
  gap !== undefined ? (gap <= CLOSE ? "close" : "several") : row.state === "to-verify" ? "unchecked" : "checked";

/** One of the needs there are, each with its odds: the first ones come more often, and the last one still comes. */
export function drawNeed(there: ReadonlySet<Need>, rng: () => number = Math.random): Need | null {
  const list = (Object.keys(ODDS) as Need[]).filter((n) => there.has(n));
  let at = rng() * list.reduce((a, n) => a + ODDS[n], 0);
  return list.find((n) => (at -= ODDS[n]) < 0) ?? list.at(-1) ?? null;
}

/**
 * The sentences worth rating for somebody of this level, so that a call never rates a whole corpus: in the
 * order of the text, the next ones; otherwise in a random order, but first those their corpus itself places
 * near (`graded`), and last those it places far. It stops once `enough` of them are near.
 */
export async function rateSome<T extends { graded: number | null }>(
  list: readonly T[], level: number, order: JudgeOrder, enough: number, rate: (some: T[]) => Promise<(T & ToJudge)[]>, rng: () => number = Math.random,
): Promise<(T & ToJudge)[]> {
  const group = (x: T) => (x.graded === null ? 1 : Math.abs(x.graded - level) <= NEAR ? 0 : 2);
  const inTurn = order === "text" ? list : list.map((x) => ({ x, key: group(x) + rng() })).sort((a, b) => a.key - b.key).map(({ x }) => x);
  const out: (T & ToJudge)[] = [];
  let near = 0;
  while (out.length < Math.min(inTurn.length, MOST_RATED) && near < enough) {
    const some = await rate(inTurn.slice(out.length, Math.min(out.length + BATCH, MOST_RATED)));
    out.push(...some);
    // In the order of the text, one that nothing rates is given too.
    near += some.filter((x) => (x.difficulty === null ? order === "text" : Math.abs(x.difficulty - level) <= NEAR)).length;
  }
  return out;
}

type Row = EditionRow & { address: number };
/** What an account wrote or voted on, and when. */
interface Said {
  at: number;
  wrote: boolean;
}
interface Work {
  corpus: string;
  title: string;
  sourceLanguage: string;
  licence: string | null;
  /** 1 goes first; null after all of them. */
  priority: number | null;
  total: number;
  /** Both in the order of the text. */
  toWrite: SourceSentence[];
  /** How hard the corpus says each sentence is, in its own language. */
  graded: Map<number, number>;
  toJudge: Row[];
  /** Those with a text, that this account has not written: to say better once none is missing. */
  toImprove: { s: SourceSentence; row: Row }[];
}

interface Lines {
  rev: string;
  /** Addresses that have a text. */
  done: Set<number>;
  /** Those that have a text, in order. */
  rows: Row[];
}
const editions = new WeakMap<Database, Map<string, Lines>>();

/** What each of these editions holds, by key. Kept until the edition is written again: reading it is what costs. */
async function linesOf(db: Database, keys: string[]): Promise<Map<string, Lines>> {
  const query = direct(db);
  const kept = editions.get(db) ?? new Map<string, Lines>();
  editions.set(db, kept);
  const revs = new Map((await query<[string, string]>(aql`FOR e IN editions FILTER e._key IN ${keys} RETURN [e._key, e._rev]`)));
  const out = new Map<string, Lines>();
  for (const [key, rev] of revs) {
    let lines = kept.get(key);
    if (lines?.rev !== rev) {
      const [found] = await query<{ rev: string; rows: Record<string, EditionRow> }>(aql`FOR e IN editions FILTER e._key == ${key} RETURN { rev: e._rev, rows: e.rows }`);
      if (!found) continue;
      const rows = Object.entries(found.rows).map(([a, r]): Row => ({ ...r, address: Number(a) })).sort((a, b) => a.address - b.address);
      lines = { rev: found.rev, done: new Set(rows.map((r) => r.address)), rows };
    }
    // The one used longest ago is the first to go.
    kept.delete(key);
    kept.set(key, lines);
    out.set(key, lines);
  }
  for (const key of kept.keys()) {
    if (kept.size <= KEPT_EDITIONS) break;
    kept.delete(key);
  }
  return out;
}

/** What there is to do in a language for an account, or for somebody without one; the corpora it may write in. */
async function work(db: Database, language: string, voter: string | null, only: string | null): Promise<Work[]> {
  const query = direct(db);
  const corpora = await query<CorpusInfo & { title: string; priority: number | null }>(aql`
    FOR c IN corpora
      FILTER ${only} == null OR c._key == ${only}
      LET p = DOCUMENT("plugins", c.plugin)
      FILTER p != null AND p.visibility != "private"
      SORT c.priority == null, c.priority, c.title, c._key
      RETURN { key: c._key, title: c.title, owner: p.ownerDID, sourceLanguage: c.sourceLanguage, licence: c.licence, priority: c.priority, closures: c.closures || [] }`);
  const lines = await linesOf(db, corpora.map((c) => editionKey(c.key, language)));
  const said = new Map<string, Said[]>();
  if (voter !== null) {
    for (const x of await query<Said & { sentence: string }>(aql`
      FOR c IN contributions FILTER c.did == ${voter} AND c.language == ${language} AND c.sentence != null
        RETURN { sentence: c.sentence, at: c.at, wrote: c.record.$type == ${LEKSIS_SEGMENT_COLLECTION} }`)) said.set(x.sentence, [...(said.get(x.sentence) ?? []), x]);
  }
  const versions = new Map((await query<{ key: string; versions: SentenceVersion[] }>(aql`
    FOR v IN sentenceVersions FILTER v._key IN ${[...said.keys()]} RETURN { key: v._key, versions: v.versions }`)).map((v) => [v.key, v.versions]));

  const out: Work[] = [];
  for (const c of corpora) {
    if (isClosed(c) && c.owner !== voter) continue;
    const needed = new Map((await corpusSentences(db, query, c.key, c.sourceLanguage)).filter((s) => neededIn(language, s.tags ?? undefined)).map((s) => [s.address, s]));
    if (!needed.size) continue;
    const { done, rows: all } = lines.get(editionKey(c.key, language)) ?? { done: new Set<number>(), rows: [] };
    const mineAt = (address: number) => said.get(sentenceKey({ corpus: c.key, language, address }));
    const toJudge = all.filter((r) => {
      if (!needed.has(r.address)) return false;
      const mine = mineAt(r.address);
      if (!mine) return true;
      // Judged, whichever of its versions they voted on: only what somebody else wrote since brings it back.
      const last = Math.max(...mine.map((m) => m.at));
      return openVersions(versions.get(sentenceKey({ corpus: c.key, language, address: r.address })) ?? []).some((v) => !v.authors.includes(voter!) && Date.parse(v.createdAt) > last);
    });
    const toImprove = all.flatMap((row) => (needed.has(row.address) && !mineAt(row.address)?.some((m) => m.wrote) ? [{ s: needed.get(row.address)!, row }] : []));
    const toWrite = [...needed.values()].filter((s) => !done.has(s.address));
    out.push({ corpus: c.key, title: c.title, sourceLanguage: c.sourceLanguage, licence: c.licence, priority: c.priority, total: needed.size, toWrite, toJudge, toImprove,
      graded: new Map([...needed.values()].flatMap((s) => (s.difficulty === null ? [] : [[s.address, s.difficulty] as const]))) });
  }
  return out;
}

export async function getWork(db: Database, language: string, voter: string | null): Promise<WorkResponse> {
  const found = await work(db, language, voter, null);
  return { language, corpora: found.map((w) => ({ corpus: w.corpus, title: w.title, total: w.total, toWrite: w.toWrite.length, toJudge: w.toJudge.length,
    ...(w.priority !== null && w.toWrite.length + w.toJudge.length > 0 && { first: true as const }) })) };
}

const textOf = async (db: Database, segment: string): Promise<string | null> => (await direct(db)<string>(aql`RETURN DOCUMENT("segments", ${segment}).text`))[0] ?? null;

/** `graded`: how hard its corpus says it is, in its own language. `difficulty` stays null until it is rated. */
type Found<T> = { corpus: string; language: string; address: number; segment: string; graded: number | null; difficulty: number | null; it: T };

/** The difficulty of these sentences, in their order. */
async function rated<T>(db: Database, list: Found<T>[]): Promise<Found<T>[]> {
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
  const not = new Set(q.not);
  const past = (x: Found<T>) => corpora.indexOf(x.corpus) > from || (x.corpus === corpus && x.address > Number(address));
  return list.filter((x) => !not.has(placeName(x)) && (from < 0 || past(x)));
}

/**
 * Those of the corpora that go first, as long as one of them has something here; the level comes after. What was skipped
 * is not in `rest`, so somebody who skips all of them gets the next corpora.
 */
export function goFirst<T extends { corpus: string }>(rest: T[], works: readonly { corpus: string; priority: number | null }[]): T[] {
  const priority = new Map(works.map((w) => [w.corpus, w.priority ?? Infinity]));
  const best = rest.reduce((a, x) => Math.min(a, priority.get(x.corpus)!), Infinity);
  return best === Infinity ? rest : rest.filter((x) => priority.get(x.corpus) === best);
}

/** Some of these with their difficulty: none when it does not count. */
const candidates = <T>(db: Database, rest: Found<T>[], q: JudgeQuery, enough: number, rng: () => number) =>
  q.level === null ? Promise.resolve(rest) : rateSome(rest, q.level, q.order, enough, (some) => rated(db, some), rng);

/** The sentence to judge (ADR-0044 §3). In the order of the text when that is what the person chose; otherwise by what a vote is worth. */
export async function getJudge(db: Database, q: JudgeQuery, rng: () => number = Math.random): Promise<JudgeResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  const all = found.flatMap((w) => w.toJudge.map((it): Found<Row> => ({ corpus: w.corpus, language: q.language, address: it.address, segment: it.segment, graded: w.graded.get(it.address) ?? null, difficulty: null, it })));
  const rest = remaining(all, found.map((w) => w.corpus), q);
  // The difficulty is not told: with a single voter, it is their level.
  const answer = (next: Found<Row> | null): JudgeResponse => ({ next: next && { corpus: next.corpus, address: next.address }, left: all.length });
  if (q.order === "text") {
    const first = goFirst(rest, found);
    return answer(chooseToJudge(await candidates(db, first, q, 1, rng), q.level, q.order, rng, first));
  }
  const any = (list: Found<Row>[]) => list[Math.floor(rng() * list.length)] ?? null;
  if (rng() < 1 / ANYWHERE) return answer(any(rest));
  const gaps = await gapsOf(db, rest.filter((x) => x.it.disputed).map(sentenceKey));
  const needs = rest.map((x) => needOf(x.it, gaps.get(sentenceKey(x))));
  const need = drawNeed(new Set(needs), rng);
  const group = goFirst(rest.filter((_, i) => needs[i] === need), found);
  return answer(q.level === null ? any(group) : nearest(await candidates(db, group, q, AMONG, rng), q.level, rng));
}

/** Between the scores of the two best versions of these sentences, where there are two. */
async function gapsOf(db: Database, keys: string[]): Promise<Map<string, number>> {
  if (!keys.length) return new Map();
  return new Map(await direct(db)<[string, number]>(aql`
    FOR v IN sentenceVersions
      FILTER v._key IN ${keys}
      LET best = (FOR x IN v.versions FILTER x.status IN ["current", "waiting"] SORT x.score DESC LIMIT 2 RETURN x.score)
      FILTER LENGTH(best) == 2
      RETURN [v._key, best[0] - best[1]]`));
}

/**
 * Sentences to write, in the order to take them. Nothing says how hard they are in this language: they
 * are as hard as in the corpus's own. Once none is missing, those that have a text come, to be said better: first
 * those nobody has checked.
 */
export async function getWrite(db: Database, q: JudgeQuery & { help: readonly string[]; limit: number }, rng: () => number = Math.random): Promise<WriteResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  type One = Found<{ w: Work; s: SourceSentence; row: Row | null }>;
  const one = (w: Work, s: SourceSentence, row: Row | null): One => ({ corpus: w.corpus, language: w.sourceLanguage, address: s.address, segment: s.segment, graded: s.difficulty, difficulty: null, it: { w, s, row } });
  const order = found.map((w) => w.corpus);
  const all = found.flatMap((w) => w.toWrite.map((s) => one(w, s, null)));
  let rest = goFirst(remaining(all, order, q), found);
  if (!all.length) {
    const better = remaining(found.flatMap((w) => w.toImprove.map(({ s, row }) => one(w, s, row))), order, q);
    const unchecked = better.filter((x) => x.it.row!.state === "to-verify");
    rest = goFirst(q.order === "mixed" && unchecked.length ? unchecked : better, found);
  }
  let from = await candidates(db, rest, q, q.order === "text" ? q.limit : AMONG + q.limit, rng);
  const next: ToWrite[] = [];
  while (next.length < q.limit) {
    const x = chooseToJudge(from, q.level, q.order, rng, rest);
    if (!x) break;
    // In the order of the text, those passed over are not for this level: the next ones are further on.
    const others = <T extends ToJudge>(list: T[]) => list.filter((y) => placeName(y) !== placeName(x));
    from = q.order === "text" ? from.slice(from.indexOf(x) + 1) : others(from);
    rest = others(rest);
    const { w, s, row } = x.it;
    const elsewhere = new Map((await textsElsewhere(db, w.corpus, q.language, s.address)).map((t) => [t.language, t.text]));
    const texts = q.help.flatMap((language) => (elsewhere.has(language) ? [{ language, text: elsewhere.get(language)! }] : []));
    next.push({
      corpus: w.corpus, address: s.address, label: s.label ?? null, licence: w.licence ?? null, sourceLanguage: w.sourceLanguage,
      texts: texts.length || w.sourceLanguage === q.language ? texts : [{ language: w.sourceLanguage, text: s.text }],
      languages: elsewhere.size, text: row && (await textOf(db, row.segment)),
    });
  }
  return { next, left: all.length };
}
