// What is left to do in a language, and which sentence is given to somebody who judges (ADR-0027 §6).
//
// To judge: a text nobody has checked, or a sentence with several versions, unless this account has
// said something about each of them.

import { aql, type Database } from "arangojs";
import {
  neededIn, openVersions,
  type EditionRow, type JudgeOrder, type JudgeResponse, type SentenceVersion, type WorkResponse,
} from "@leksis/types";
import { corpusSentences, direct, isClosed, sentenceKey, type CorpusInfo } from "./settle";

/** A sentence is near somebody's level within this many points. */
const NEAR = 200;
/** The one given is drawn among this many of the nearest, so that two people do not get the same. */
const AMONG = 10;
/** One in this many is drawn from anywhere: a first voter does not decide for good who sees a sentence. */
const ANYWHERE = 5;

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
export function chooseToJudge(list: readonly ToJudge[], level: number | null, order: JudgeOrder, rng: () => number = Math.random): ToJudge | null {
  const any = (from: readonly ToJudge[]) => from[Math.floor(rng() * from.length)] ?? null;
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
  toWrite: number;
  /** In the order of the text. */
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
      RETURN { key: c._key, title: c.title, owner: p.ownerDID, sourceLanguage: c.sourceLanguage, closures: c.closures || [],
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
    out.push({ corpus: c.key, title: c.title, toWrite: [...needed.keys()].filter((a) => !done.has(a)).length, toJudge });
  }
  return out;
}

export async function getWork(db: Database, language: string, voter: string | null): Promise<WorkResponse> {
  const found = await work(db, language, voter, null);
  return { language, corpora: found.map((w) => ({ corpus: w.corpus, title: w.title, toWrite: w.toWrite, toJudge: w.toJudge.length })) };
}

/** The difficulty of these sentences, in their order. */
async function rated(db: Database, language: string, list: { corpus: string; row: Row }[]): Promise<ToJudge[]> {
  const places = list.map(({ corpus, row }) => ({ key: sentenceKey({ corpus, language, address: row.address }), segment: row.segment }));
  const known = await direct(db)<{ gaps: number[]; voters: number | null; graded: number | null }>(aql`
    FOR p IN ${places}
      RETURN {
        gaps: (FOR m IN DOCUMENT("exercises", CONCAT("s:", p.segment)).masks || []
          FILTER m.plays > 0 AND m.state != "failed" AND !(m.contested > 0) RETURN m.rating.r),
        voters: DOCUMENT("sentenceVersions", p.key).difficulty,
        graded: DOCUMENT("segments", p.segment).difficulty
      }`);
  return list.map(({ corpus, row }, i) => ({ corpus, address: row.address, difficulty: sentenceDifficulty(known[i]!) }));
}

export interface JudgeQuery {
  language: string;
  corpus: string | null;
  voter: string | null;
  level: number | null;
  order: JudgeOrder;
  after: number;
  /** `corpus.address` */
  not: readonly string[];
}

export async function getJudge(db: Database, q: JudgeQuery, rng: () => number = Math.random): Promise<JudgeResponse> {
  const all = (await work(db, q.language, q.voter, q.corpus)).flatMap((w) => w.toJudge.map((row) => ({ corpus: w.corpus, row })));
  const rest = all.filter((x) => !q.not.includes(`${x.corpus}.${x.row.address}`) && (q.order !== "text" || x.row.address > q.after));
  return { next: chooseToJudge(await rated(db, q.language, rest), q.level, q.order, rng), left: all.length };
}
