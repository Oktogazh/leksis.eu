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
import { editionKey } from "../corpus/keys";
import { textsElsewhere } from "./read";
import { corpusSentences, direct, isClosed, sentenceKey, type CorpusInfo, type SourceSentence } from "./settle";

/** A sentence is near somebody's level within this many points. */
const NEAR = 200;
/** The one given is drawn among this many of the nearest, so that two people do not get the same. */
const AMONG = 10;
/** One in this many is drawn from anywhere: a first voter does not decide for good who sees a sentence. */
const ANYWHERE = 5;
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
  const known = list.filter((x) => far(x) !== null).sort((a, b) => far(a)! - far(b)!);
  const near = known.filter((x) => far(x)! <= NEAR);
  if (near.length) return any(near.slice(0, AMONG));
  // Better a sentence nobody has rated than one known to be far.
  const unknown = list.filter((x) => x.difficulty === null);
  return unknown.length ? any(unknown) : any(known.slice(0, AMONG));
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
  /** 1 goes first; null after all of them. */
  priority: number | null;
  total: number;
  /** Both in the order of the text. */
  toWrite: SourceSentence[];
  /** How hard the corpus says each sentence is, in its own language. */
  graded: Map<number, number>;
  toJudge: Row[];
}

interface Lines {
  rev: string;
  /** Addresses that have a text. */
  done: Set<number>;
  /** Those to verify, or with several versions, in order. */
  open: Row[];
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
      lines = { rev: found.rev, done: new Set(rows.map((r) => r.address)), open: rows.filter((r) => r.state === "to-verify" || r.disputed === true) };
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
        RETURN { sentence: c.sentence, text: c.record.text || c.record.preferred, read: c.record.renders.text, from: c.record.renders.language }`)) said.set(x.sentence, [...(said.get(x.sentence) ?? []), x]);
  }
  const versions = new Map((await query<{ key: string; versions: SentenceVersion[] }>(aql`
    FOR v IN sentenceVersions FILTER v._key IN ${[...said.keys()]} RETURN { key: v._key, versions: v.versions }`)).map((v) => [v.key, v.versions]));

  const out: Work[] = [];
  for (const c of corpora) {
    if (isClosed(c) && c.owner !== voter) continue;
    const needed = new Map((await corpusSentences(db, query, c.key, c.sourceLanguage)).filter((s) => neededIn(language, s.tags ?? undefined)).map((s) => [s.address, s]));
    if (!needed.size) continue;
    const { done, open: all } = lines.get(editionKey(c.key, language)) ?? { done: new Set<number>(), open: [] };
    const toJudge = all.filter((r) => {
      if (!needed.has(r.address)) return false;
      const mine = said.get(sentenceKey({ corpus: c.key, language, address: r.address }));
      if (!mine) return true;
      // Its source changed since they judged it: to judge again.
      if (r.outdated && !mine.some((m) => m.from !== c.sourceLanguage || m.read === needed.get(r.address)!.text)) return true;
      const there = versions.get(sentenceKey({ corpus: c.key, language, address: r.address })) ?? [];
      const open = openVersions(there);
      return (open.length ? open : there.filter((v) => v.status !== "superseded")).some((v) => !mine.some((m) => m.text === v.text));
    });
    const toWrite = [...needed.values()].filter((s) => !done.has(s.address));
    out.push({ corpus: c.key, title: c.title, sourceLanguage: c.sourceLanguage, licence: c.licence, priority: c.priority, total: needed.size, toWrite, toJudge,
      graded: new Map([...needed.values()].flatMap((s) => (s.difficulty === null ? [] : [[s.address, s.difficulty] as const]))) });
  }
  return out;
}

export async function getWork(db: Database, language: string, voter: string | null): Promise<WorkResponse> {
  const found = await work(db, language, voter, null);
  return { language, corpora: found.map((w) => ({ corpus: w.corpus, title: w.title, total: w.total, toWrite: w.toWrite.length, toJudge: w.toJudge.length,
    ...(w.priority !== null && w.toWrite.length + w.toJudge.length > 0 && { first: true as const }) })) };
}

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

export async function getJudge(db: Database, q: JudgeQuery, rng: () => number = Math.random): Promise<JudgeResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  const all = found.flatMap((w) => w.toJudge.map((it): Found<Row> => ({ corpus: w.corpus, language: q.language, address: it.address, segment: it.segment, graded: w.graded.get(it.address) ?? null, difficulty: null, it })));
  const rest = goFirst(remaining(all, found.map((w) => w.corpus), q), found);
  // The difficulty is not told: with a single voter, it is their level.
  const next = chooseToJudge(await candidates(db, rest, q, q.order === "text" ? 1 : AMONG, rng), q.level, q.order, rng, rest);
  return { next: next && { corpus: next.corpus, address: next.address }, left: all.length };
}

/**
 * Sentences to write, in the order to take them. Nothing says how hard they are in this language: they
 * are as hard as in the corpus's own.
 */
export async function getWrite(db: Database, q: JudgeQuery & { help: readonly string[]; limit: number }, rng: () => number = Math.random): Promise<WriteResponse> {
  const found = await work(db, q.language, q.voter, q.corpus);
  const all = found.flatMap((w) => w.toWrite.map((s): Found<{ w: Work; s: SourceSentence }> => ({ corpus: w.corpus, language: w.sourceLanguage, address: s.address, segment: s.segment, graded: s.difficulty, difficulty: null, it: { w, s } })));
  let rest = goFirst(remaining(all, found.map((w) => w.corpus), q), found);
  let from = await candidates(db, rest, q, q.order === "text" ? q.limit : AMONG + q.limit, rng);
  const next: ToWrite[] = [];
  while (next.length < q.limit) {
    const x = chooseToJudge(from, q.level, q.order, rng, rest);
    if (!x) break;
    // In the order of the text, those passed over are not for this level: the next ones are further on.
    const others = <T extends ToJudge>(list: T[]) => list.filter((y) => placeName(y) !== placeName(x));
    from = q.order === "text" ? from.slice(from.indexOf(x) + 1) : others(from);
    rest = others(rest);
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
