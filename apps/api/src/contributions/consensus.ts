// Which version of a sentence is shown (ADR-0027), as one pure function of what was said about it.
// The score of a version is the sum of the votes for it less the votes against it; the highest is
// shown. Every version is an option as long as somebody holds it (ADR-0044): neither a later text of the
// same author nor a low score takes one out. One sentence at a time: nothing said elsewhere counts here.
//
// A replay gives the same scores because all it reads is written with each record when it arrives:
// its text, the time the network announced it, and the level its author had then. Neither the
// order in which records are given here nor the present level of anybody changes anything.
//
// A version is its text. Writing it is its author's vote for it, and an account has one voice on each
// version: the last thing it said.

import { voteWeight, type ContributionRefusal, type SentenceChange, type SentenceVersion } from "@leksis/types";

export const IMPORT = "import";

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
interface Said {
  uri: string;
  did: string;
  at: number;
  /** The author's level when the record was received; null when exercises had not settled it. */
  level: number | null;
}
export interface Submission extends Said {
  kind: "segment";
  text: string;
  /** Null for a correction in the sentence's own language: it keeps that of what it corrects. */
  base: Base | null;
  replaces: string | null;
}
export interface Vote extends Said {
  kind: "vote";
  text: string;
  side: 1 | -1;
  base: Base | null;
  /** The sentence as the voter read it. */
  source?: string;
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
  /**
   * The files are the app's code: a new text there says something else, so what people made of the
   * former one is set aside.
   */
  code?: boolean;
  records: (Submission | Vote)[];
}

/** What an account said last about a version. */
interface Voice {
  side: 1 | -1;
  level: number | null;
  at: number;
  /** Writing a text comes before voting on it, at the same moment. */
  order: number;
  uri: string;
}

export interface Version {
  text: string;
  authors: string[];
  uri: string | null;
  at: number;
  status: SentenceVersion["status"];
  /** One decimal. */
  score: number;
  /** Accounts other than the first author's that are for it. */
  agreements: number;
  base: Base | null;
  /** The text its first author wrote it from, in the same language. */
  replaces: string | null;
  voices: Map<string, Voice>;
}

export interface Outcome {
  current: Version | null;
  /** The current one, the other options, those the app's code set aside, those only the files had; each by score. */
  versions: Version[];
  disputed: boolean;
  /** The current text needs nobody to check it, as far as its own words go. */
  verified: boolean;
  /** From those who voted on the current text; null when none had a settled level. */
  difficulty: number | null;
  history: (Omit<SentenceChange, "at"> & { at: number })[];
  refused: Map<string, ContributionRefusal>;
}

const ORDER: Version["status"][] = ["current", "waiting", "set-aside", "superseded"];
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order in which what one account said counts, the last word last: at the same moment, a text comes before a vote. */
export const inTurn = (a: Submission | Vote, b: Submission | Vote): number => a.at - b.at || compare(a.kind, b.kind) || compare(a.uri, b.uri);

const later = (a: Voice, b: Voice): boolean => (a.at - b.at || a.order - b.order || compare(a.uri, b.uri)) > 0;

/** Added in the order of the accounts, so that the last digits do not depend on who came first. */
function scoreOf(v: Version): number {
  const sum = [...v.voices].sort(([a], [b]) => compare(a, b)).reduce((s, [, x]) => s + x.side * voteWeight(x.level), 0);
  return Math.round(sum * 10) / 10 || 0;
}

/**
 * How hard a sentence is, from those who judged it: the mean level of their lowest quarter. Everybody
 * can judge an easy sentence, so the mean of them all would be that of the community.
 */
export function votersDifficulty(levels: readonly number[]): number | null {
  if (!levels.length) return null;
  const lowest = [...levels].sort((a, b) => a - b).slice(0, Math.ceil(levels.length / 4));
  return Math.round(lowest.reduce((a, b) => a + b, 0) / lowest.length);
}

/**
 * The texts that say the same as the one shown: every version somebody wrote for the sentence, and the text its files hold now.
 * Votes choose between versions of one meaning (ADR-0040). A text only the files had, and have no more, is not one of them.
 */
export function sameTexts(versions: readonly Pick<SentenceVersion, "text" | "authors">[], filed: string | null, shown: string): Set<string> {
  return new Set([shown, ...versions.filter((v) => v.text === filed || v.authors.some((a) => a !== IMPORT)).map((v) => v.text)]);
}

/** Work a sentence out from all that was said about it. */
export function tally(s: Sentence): Outcome {
  const versions = new Map<string, Version>();
  const out: Outcome = { current: null, versions: [], disputed: false, verified: false, difficulty: null, history: [], refused: new Map() };
  let filed = null as Filed | null;
  /** When the files began: a text that takes the place of their former one has its age. */
  let begun = Infinity;
  /** When the app's code last said something else: the versions there were are of another sentence. */
  let since = -Infinity;

  const add = (text: string, author: string, uri: string | null, at: number, base: Base | null): Version => {
    const known = versions.get(text);
    if (known) {
      if (!known.authors.includes(author)) known.authors.push(author);
      known.uri ??= uri;
      if (base) known.base = base;
      return known;
    }
    const v: Version = { text, authors: [author], uri, at, status: "waiting", score: 0, agreements: 0, base, replaces: null, voices: new Map() };
    versions.set(text, v);
    return v;
  };
  const say = (v: Version, did: string, voice: Voice) => {
    const old = v.voices.get(did);
    if (!old || later(voice, old)) v.voices.set(did, voice);
  };

  /** The files had it, have another text now, and nobody else ever held it or is for it. */
  const left = (v: Version): boolean => v.text !== filed?.text && v.authors.every((a) => a === IMPORT) && ![...v.voices.values()].some((x) => x.side > 0);

  const rank = (at: number, why: SentenceChange["why"]) => {
    const all = [...versions.values()];
    for (const v of all) {
      v.score = scoreOf(v);
      v.agreements = [...v.voices].filter(([did, x]) => x.side > 0 && did !== v.authors[0] && did !== IMPORT).length;
    }
    for (const v of all) v.status = left(v) ? "superseded" : v.at <= since && v.text !== filed?.text ? "set-aside" : "waiting";
    // Between equals, the first one.
    const age = (v: Version) => (v.text === filed?.text ? Math.min(v.at, begun) : v.at);
    const best = (a: Version, b: Version) => b.score - a.score || age(a) - age(b) || a.at - b.at || compare(a.text, b.text);
    const current = all.filter((v) => v.status === "waiting").sort(best)[0] ?? null;
    if (current) current.status = "current";
    out.versions = all.sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || best(a, b));
    if (current && current !== out.current) {
      out.history.push({ at, text: current.text, author: current.authors[0]!, why: !out.history.length && why !== "import" ? "first" : why });
    }
    out.current = current;
    out.disputed = out.versions.some((v) => v.status === "waiting");
    out.verified = !!current && current.score >= 0 && ((filed?.text === current.text && filed.state === "translated") || current.agreements > 0);
    out.difficulty = current && votersDifficulty([...current.voices.values()].flatMap((x) => (x.level === null ? [] : [x.level])));
  };

  const events: { at: number; order: number; id: string; run: () => void }[] = [];

  // ---- the files. The first text was there before any record that quotes it, whenever it was
  // imported: after a rebuild, the import is newer than everything.
  const quoting = (text: string) => s.records.filter((r) => (r.kind === "vote" ? r.text : r.replaces) === text).map((r) => r.at - 1);
  const born = new Map<string, number>();
  const bear = (text: string, at: number) => born.set(text, Math.min(at, born.get(text) ?? Infinity));
  s.filed.forEach((f, i) => {
    const at = i === 0 ? Math.min(f.at, ...quoting(f.text)) : f.at;
    bear(f.text, at);
    events.push({ at, order: 0, id: String(i).padStart(6, "0"), run: () => {
      // The files have one voice, on the text they hold now, and weigh as somebody without a settled level.
      for (const v of versions.values()) v.voices.delete(IMPORT);
      const v = add(f.text, IMPORT, null, at, f.base);
      v.base = f.base;
      say(v, IMPORT, { side: 1, level: null, at, order: 0, uri: "" });
      filed = f;
      begun = Math.min(begun, at);
      if (s.code && i > 0) since = at;
      rank(at, "import");
    } });
  });

  // ---- what people wrote, which is also their vote for it
  for (const r of s.records) {
    if (r.kind !== "segment") continue;
    const closed = s.closed(r.at);
    const refusal = s.refuse(r.text) ?? (closed && r.did !== s.owner ? "closed" : null);
    if (refusal) {
      out.refused.set(r.uri, refusal);
      continue;
    }
    bear(r.text, r.at);
    events.push({ at: r.at, order: 1, id: r.uri, run: () => {
      const known = versions.get(r.text);
      const base = r.base ?? (known ? null : ((r.replaces === null ? undefined : versions.get(r.replaces))?.base ?? out.current?.base ?? null));
      const v = add(r.text, r.did, r.uri, r.at, base);
      if (!known && r.replaces !== null && r.replaces !== r.text && versions.has(r.replaces)) v.replaces = r.replaces;
      say(v, r.did, { side: 1, level: r.level, at: r.at, order: 1, uri: r.uri });
      rank(r.at, "agreed");
    } });
  }

  for (const r of s.records) {
    if (r.kind !== "vote") continue;
    if (s.closed(r.at) && r.did !== s.owner) {
      out.refused.set(r.uri, "closed");
      continue;
    }
    // Never before the version it names, which may have been written again since.
    const at = Math.max(r.at, born.get(r.text) ?? 0);
    events.push({ at, order: 2, id: r.uri, run: () => {
      const v = versions.get(r.text);
      if (!v) return void out.refused.set(r.uri, "unknown-version");
      if (r.base && r.side > 0) v.base = r.base;
      say(v, r.did, { side: r.side, level: r.level, at: r.at, order: 2, uri: r.uri });
      rank(at, "agreed");
    } });
  }

  events.sort((a, b) => a.at - b.at || a.order - b.order || compare(a.id, b.id));
  for (const e of events) e.run();
  return out;
}
