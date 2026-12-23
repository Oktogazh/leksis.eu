// Which version of a sentence is shown (ADR-0026 §3), as one pure function of the records: the
// formulas of docs/design/weighted-voting.md, replayed from the first record to the last. Nothing is
// stored that this cannot compute again, so the numbers below can change. One of them is corrected: the
// note's decrement grew as the voter stood lower, against its own table; here it shrinks, like the gain.
//
// A version is its text. The same text written by a second person is their agreement with it.

import type { ContributionRefusal, SentenceChange, SentenceVersion } from "@leksis/types";

export const CONSENSUS = {
  /** Standing of a contributor nobody has settled a dispute about, per language. */
  start: 1000,
  /** No standing goes under it. */
  floor: 100,
  /** 400 points of difference: ten to one. */
  scale: 400,
  /** Most a vote moves a version, and a settled dispute its authors. */
  k: 32,
  /** Most a settled dispute moves those who voted. */
  voterK: 8,
  /** How far under the current version a new one starts. Under `k`, so one equal's vote is enough. */
  handicap: 24,
  /** Once a waiting version is this far under the current one, the dispute is over. */
  settledGap: 48,
} as const;

export const IMPORT = "import";

/** Expected score of `a` against `b`. */
export const expected = (a: number, b: number): number => 1 / (1 + 10 ** ((b - a) / CONSENSUS.scale));

/** What a version was translated from. */
export interface Base {
  language: string;
  text: string;
}

export interface Filed {
  /** A text of the corpus files. A new one takes the place of the former. */
  text: string;
  state: "translated" | "to-verify";
  /** Null in the corpus's own language. */
  base: Base | null;
  at: number;
}
export interface Submission {
  kind: "segment";
  uri: string;
  did: string;
  at: number;
  text: string;
  /** Null for a correction in the sentence's own language: it keeps that of what it corrects. */
  base: Base | null;
  replaces: string | null;
}
export interface Vote {
  kind: "vote";
  uri: string;
  did: string;
  at: number;
  preferred: string;
  over: string | null;
  base: Base | null;
  /** The sentence as the voter read it. */
  source?: string;
}
export interface Ruling {
  text: string;
  at: number;
  base: Base | null;
}

/** All that was said about one sentence in one language. */
export interface Sentence {
  key: string;
  owner: string | null;
  closed: (at: number) => boolean;
  /** Why a text somebody wrote cannot be shown here. */
  refuse: (text: string) => ContributionRefusal | null;
  /** Oldest first. */
  filed: Filed[];
  records: (Submission | Vote)[];
  rulings: Ruling[];
}

export interface Version {
  text: string;
  authors: string[];
  uri: string | null;
  at: number;
  status: SentenceVersion["status"];
  rating: number;
  /** Accounts other than the author's that said it is right. */
  agreed: Set<string>;
  base: Base | null;
  /** Someone else voted on it or wrote it too: its author no longer replaces it alone. */
  touched: boolean;
  raisedBy: Set<string>;
  loweredBy: Set<string>;
  /** The files hold it as checked. */
  filedVerified: boolean;
  /** The owner chose it. */
  ruled: boolean;
}

export interface Outcome {
  current: Version | null;
  versions: Version[];
  disputed: boolean;
  /** The current text needs nobody to check it, as far as its own words go. */
  verified: boolean;
  history: (Omit<SentenceChange, "at"> & { at: number })[];
  refused: Map<string, ContributionRefusal>;
}

/** Whether standings matter here. Without two people, nothing is weighed. */
export function isWeighed(s: Pick<Sentence, "records">): boolean {
  return s.records.some((r) => r.kind === "vote" || r.did !== s.records[0]!.did);
}

const ORDER: Version["status"][] = ["current", "waiting", "set-aside", "superseded"];
type Event = { at: number; order: number; id: string; run: () => void };

/** For the same two versions, only the latest vote of an account counts. */
function standingVotes(records: readonly (Submission | Vote)[]): Vote[] {
  const last = new Map<string, Vote>();
  for (const v of records) {
    if (v.kind !== "vote") continue;
    const pair = JSON.stringify([v.did, ...[v.preferred, v.over ?? ""].sort()]);
    const old = last.get(pair);
    if (!old || v.at > old.at || (v.at === old.at && v.uri > old.uri)) last.set(pair, v);
  }
  return [...last.values()];
}

/**
 * Replay every sentence of a language together: a standing earned on one weighs on the others.
 * `known`: standings to begin with, to try something on a single sentence.
 */
export function replay(sentences: readonly Sentence[], known?: ReadonlyMap<string, number>): { outcomes: Map<string, Outcome>; standings: Map<string, number> } {
  const standings = new Map<string, number>(known);
  const standing = (did: string) => standings.get(did) ?? CONSENSUS.start;
  const outcomes = new Map<string, Outcome>();
  const events: Event[] = [];
  const outcomesDone: (() => void)[] = [];

  for (const s of sentences) {
    const versions = new Map<string, Version>();
    const out: Outcome = { current: null, versions: [], disputed: false, verified: false, history: [], refused: new Map() };
    outcomes.set(s.key, out);
    let filed: Version | null = null;
    let unsettled: { did: string; preferred: string; expected: number }[] = [];

    const show = (v: Version, at: number, why: SentenceChange["why"]) => {
      out.current = v;
      v.status = "current";
      out.history.push({ at, text: v.text, author: v.authors[0]!, why });
    };
    const isWaiting = (v: Version) => v.status === "waiting";
    const others = (v: Version | null) => [...versions.values()].filter((o) => o !== v);
    const add = (text: string, author: string, uri: string | null, at: number, base: Base | null): Version => {
      const v: Version = {
        text, authors: [author], uri, at, status: "waiting", rating: CONSENSUS.start, agreed: new Set(), base,
        touched: false, raisedBy: new Set(), loweredBy: new Set(), filedVerified: false, ruled: false,
      };
      versions.set(text, v);
      return v;
    };
    const propose = (v: Version) => {
      v.status = "waiting";
      v.rating = out.current!.rating - CONSENSUS.handicap;
    };
    /** The author's own text, or the files', gives way at once. */
    const takeOver = (v: Version, old: Version, at: number, why: SentenceChange["why"]) => {
      v.rating = old.rating;
      old.status = "superseded";
      show(v, at, why);
    };

    const flip = (winner: Version, at: number) => {
      const loser = out.current!;
      const move = (did: string, by: number) => standings.set(did, Math.max(CONSENSUS.floor, standing(did) + by));
      const gains = winner.authors.filter((a) => a !== IMPORT && !loser.authors.includes(a))
        .map((a) => [a, CONSENSUS.k * (1 - expected(standing(a), winner.rating))] as const);
      const losses = loser.authors.filter((a) => a !== IMPORT && !winner.authors.includes(a))
        .map((a) => [a, -CONSENSUS.k * (1 - expected(loser.rating, standing(a)))] as const);
      const votes = unsettled.filter((v) => v.preferred === winner.text || v.preferred === loser.text)
        .map((v) => [v.did, CONSENSUS.voterK * ((v.preferred === winner.text ? 1 : 0) - v.expected)] as const);
      for (const [did, by] of [...gains, ...losses, ...votes]) move(did, by);
      unsettled = [];
      for (const o of others(winner)) if (o === loser || isWaiting(o)) o.status = "set-aside";
      show(winner, at, "agreed");
    };

    const vote = (did: string, p: Version, o: Version | null, at: number) => {
      const weight = standing(did);
      const up = p.raisedBy.has(did) ? 0 : CONSENSUS.k * (1 - expected(p.rating, weight));
      const down = !o || o.loweredBy.has(did) ? 0 : CONSENSUS.k * expected(weight, o.rating);
      if (o) unsettled.push({ did, preferred: p.text, expected: expected(p.rating, o.rating) });
      p.rating += up;
      p.raisedBy.add(did);
      p.agreed.add(did);
      p.touched = true;
      if (p !== out.current) p.status = "waiting";
      if (o) {
        o.rating -= down;
        o.loweredBy.add(did);
        o.agreed.delete(did);
        o.touched = true;
      }
      const cur = out.current!;
      const best = others(cur).filter((v) => isWaiting(v) && v.agreed.size > 0 && v.rating > cur.rating).sort((a, b) => b.rating - a.rating)[0];
      if (best) flip(best, at);
      else for (const v of others(cur)) if (isWaiting(v) && cur.rating - v.rating > CONSENSUS.settledGap) v.status = "set-aside";
    };

    // ---- the files. The first text was there before any record that quotes it, whenever it was
    // imported: after a rebuild, the import is newer than everything.
    const quoting = (text: string) =>
      s.records.filter((r) => (r.kind === "vote" ? r.preferred === text || r.over === text : r.replaces === text)).map((r) => r.at);
    const born = new Map<string, number>();
    const bear = (text: string, at: number) => born.set(text, Math.min(at, born.get(text) ?? Infinity));
    s.filed.forEach((f, i) => {
      const at = i === 0 ? Math.min(f.at, ...quoting(f.text)) : f.at;
      bear(f.text, at);
      events.push({ at, order: 0, id: s.key, run: () => {
        const cur = out.current;
        const former = filed;
        const known = versions.get(f.text);
        const v = known ?? add(f.text, IMPORT, null, at, f.base);
        if (known && !known.authors.includes(IMPORT)) known.authors.push(IMPORT);
        v.base = f.base;
        filed = v;
        for (const o of others(v)) o.filedVerified = false;
        v.filedVerified = f.state === "translated";
        // The files say one thing: their former text no longer waits.
        if (former && former !== cur && former !== v && former.authors.every((a) => a === IMPORT)) former.status = "superseded";
        if (cur === v) return;
        if (!cur) show(v, at, "import");
        else if (former === cur && cur.authors.every((a) => a === IMPORT)) takeOver(v, cur, at, "import");
        else propose(v);
      } });
    });

    // ---- what people wrote
    for (const r of s.records) {
      if (r.kind !== "segment") continue;
      const refusal = s.refuse(r.text) ?? (s.closed(r.at) && r.did !== s.owner ? "closed" : null);
      if (refusal) {
        out.refused.set(r.uri, refusal);
        continue;
      }
      bear(r.text, r.at);
      events.push({ at: r.at, order: 1, id: r.uri, run: () => {
        const cur = out.current;
        const known = versions.get(r.text);
        const base = r.base ?? (r.replaces === null ? undefined : versions.get(r.replaces))?.base ?? cur?.base ?? null;
        if (known && !known.authors.includes(r.did)) {
          // Two people wrote the same thing: the second one agrees with the first.
          if (r.base) known.base = r.base;
          if (known !== cur && !isWaiting(known)) propose(known);
          known.uri ??= r.uri;
          vote(r.did, known, known === cur ? null : cur, r.at);
          known.authors.push(r.did);
          return;
        }
        const v = known ?? add(r.text, r.did, r.uri, r.at, base);
        v.base = base;
        if (v === cur) return;
        for (const o of others(v)) if (isWaiting(o) && !o.touched && o.authors.length === 1 && o.authors[0] === r.did) o.status = "superseded";
        if (!cur) {
          if (isWeighed(s)) v.rating = standing(r.did);
          show(v, r.at, "first");
        } else if (cur.authors.length === 1 && cur.authors[0] === r.did && !cur.touched) takeOver(v, cur, r.at, "own");
        else if (r.did === s.owner && s.closed(r.at)) takeOver(v, cur, r.at, "owner");
        else propose(v);
      } });
    }

    for (const r of standingVotes(s.records)) {
      if (s.closed(r.at) && r.did !== s.owner) {
        out.refused.set(r.uri, "closed");
        continue;
      }
      // Never before the versions it names: one of them may have been written again since.
      const at = Math.max(r.at, born.get(r.preferred) ?? 0, (r.over !== null && born.get(r.over)) || 0);
      events.push({ at, order: 2, id: r.uri, run: () => {
        const p = versions.get(r.preferred);
        if (!p) return void out.refused.set(r.uri, "unknown-version");
        if (p.authors.includes(r.did)) return void out.refused.set(r.uri, "own-version");
        if (r.base) p.base = r.base;
        vote(r.did, p, (r.over !== null && versions.get(r.over)) || null, at);
      } });
    }

    for (const r of s.rulings) {
      events.push({ at: Math.max(r.at, born.get(r.text) ?? 0), order: 3, id: s.key, run: () => {
        const v = versions.get(r.text);
        if (!v || !out.current) return;
        // The owner's word settles the sentence, and moves nobody's standing: it is not an agreement.
        v.rating = Math.max(v.rating, ...others(v).map((o) => o.rating + CONSENSUS.handicap));
        v.ruled = true;
        if (r.base) v.base = r.base;
        for (const o of others(v)) if (o.status !== "superseded") o.status = "set-aside";
        unsettled = [];
        if (v !== out.current) show(v, r.at, "owner");
      } });
    }

    outcomesDone.push(() => {
      out.versions = [...versions.values()].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || b.rating - a.rating || a.at - b.at);
      out.disputed = out.versions.some(isWaiting);
      out.verified = !!out.current && (out.current.filedVerified || out.current.ruled || out.current.agreed.size > 0);
    });
  }

  events.sort((a, b) => a.at - b.at || a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const e of events) e.run();
  for (const done of outcomesDone) done();
  return { outcomes, standings };
}
