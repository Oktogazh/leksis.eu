// Judging the versions of a sentence (ADR-0027, ADR-0029): which ones are shown, what the person says of each,
// and the score each has with it. The scores are the API's; what is on its way from here is added to
// them, so that a vote shows at once and nothing moves when it arrives.

import { openVersions, VOTES, voteRecord, type LeksisVoteRecord, type SentenceResponse, type SentenceVersion, type VoteSide } from "@leksis/types";
import { corpusPath } from "./routes";
import { vote, withdrawText, type OwnText, type SentVote } from "./translations";

/** Asking "Which one is better?" after an exercise. Off: Alan's remark on question 10 of the plan. */
export const ASK_WHICH_IS_BETTER: boolean = import.meta.env?.VITE_ASK_WHICH_IS_BETTER === "1";

interface Voice {
  text: string;
  vote: VoteSide;
  weight: number;
  /** The key of the vote's record; null for the text they wrote, which is a vote for it. */
  key: string | null;
}

/** The API tells the account alone what its votes weigh. Not told, when the login is over for instance: a newcomer's, until the vote arrives. */
const weightOf = (x: { weight?: number }): number => x.weight ?? VOTES.unsettled;

const keyOf = (uri: string) => uri.slice(uri.lastIndexOf("/") + 1);
/** The keys of the texts this person is taking out. */
const withdrawn = (own: readonly SentVote[]) => new Set(own.flatMap((x) => (x.remove && x.written ? [x.key] : [])));

/** What this person says, the last word last: what the API knows, then what is on its way. */
function said(d: SentenceResponse, own: readonly SentVote[]): Voice[] {
  const out = withdrawn(own);
  const known = d.votes.filter((v) => !(v.written && out.has(keyOf(v.uri)))).map((v): Voice => ({ text: v.text, vote: v.vote, weight: weightOf(v), key: v.written ? null : keyOf(v.uri) }));
  return [
    ...known.filter((v) => !own.some((x) => x.key === v.key)),
    ...own.filter((x) => !x.remove).map((x): Voice => ({ text: x.record.text, vote: x.record.vote, weight: weightOf(d), key: x.key })),
  ];
}
const about = (voices: readonly Voice[], text: string): Voice | null => voices.filter((v) => v.text === text).at(-1) ?? null;
const signed = (v: Pick<Voice, "vote" | "weight"> | null): number => (v ? (v.vote === "for" ? v.weight : -v.weight) : 0);

/** One version as Judge shows it. */
export interface JudgedVersion {
  text: string;
  /** With what this person says that the API does not know yet. */
  score: number;
  /** What this person says of it. */
  side: VoteSide | null;
  yours: boolean;
  /** One's own text on its way. */
  going: OwnText["state"] | null;
}

/**
 * The versions to judge, the best first: every one that somebody holds, whatever its score and however many each person
 * wrote (ADR-0044). `mine`: one's own texts, which the API may not have yet.
 */
export function versionsToJudge(d: SentenceResponse, own: readonly SentVote[], mine: readonly OwnText[], did: string | null): JudgedVersion[] {
  const voices = said(d, own);
  const wrote = (v: SentenceVersion) => did !== null && v.authors.includes(did);
  // Taken out, and still in what was read.
  const out = withdrawn(own);
  const left = new Set(d.votes.filter((v) => v.written && out.has(keyOf(v.uri))).map((v) => v.text));
  const by = (v: SentenceVersion) => wrote(v) && !left.has(v.text);
  const goingOf = (text: string) => mine.find((m) => m.text === text && !d.versions.some((v) => v.text === text && by(v))) ?? null;
  const writing: Pick<Voice, "vote" | "weight"> = { vote: "for", weight: weightOf(d) };
  const judged = (text: string, score: number, yours: boolean): JudgedVersion => {
    const going = goingOf(text);
    // Texts leave before votes: a vote on its way is the last word.
    const now = about(voices.filter((v) => own.some((x) => x.key === v.key)), text) ?? (going ? writing : about(voices, text));
    const before = about(said(d, []), text);
    return { text, score: Math.round((score - signed(before) + signed(now)) * 10) / 10 || 0, side: now?.vote ?? null, yours: yours || going !== null, going: going?.state ?? null };
  };
  const offered = (v: SentenceVersion) => goingOf(v.text) !== null || ((v.status === "current" || v.status === "waiting") && !(left.has(v.text) && v.authors.length === 1));
  const list = d.versions.filter(offered).map((v) => judged(v.text, v.score, by(v)));
  const fresh = [...new Set(mine.map((m) => m.text))].filter((text) => goingOf(text) && !list.some((v) => v.text === text));
  return fresh.length ? inOrder(list.map((v) => v.text), [...list, ...fresh.map((text) => judged(text, 0, true))]) : list;
}

/** The same versions in the order `was`, where they were there; the others before the first one with a lower score. */
export function inOrder(was: readonly string[], list: readonly JudgedVersion[]): JudgedVersion[] {
  const out = was.flatMap((text) => list.find((v) => v.text === text) ?? []);
  for (const v of list) {
    if (was.includes(v.text)) continue;
    const at = out.findIndex((x) => x.score < v.score);
    out.splice(at < 0 ? out.length : at, 0, v);
  }
  return out;
}

const record = (d: SentenceResponse, text: string, side: VoteSide): LeksisVoteRecord =>
  voteRecord({
    language: d.language,
    renders: {
      corpus: d.corpus, address: d.address, language: d.source.language, text: d.source.text,
      ...(typeof window !== "undefined" && { url: window.location.origin + corpusPath(d.corpus) }), ...(d.label && { label: d.label }),
    },
    text, vote: side,
  });

/**
 * Vote for or against a version; the same vote again takes it back. False when there is nothing to take
 * back: having written it stays a vote for it.
 */
export function castVote(d: SentenceResponse, own: readonly SentVote[], v: Pick<JudgedVersion, "text" | "side" | "yours">, side: VoteSide): boolean {
  if (v.yours && v.side === "for" && side === "for") return false;
  const records = said(d, own).flatMap((x) => (x.text === v.text && x.key !== null ? [{ key: x.key, record: record(d, x.text, x.vote) }] : []));
  vote(v.side === side ? [] : [record(d, v.text, side)], records);
  return true;
}

/** The text one has just corrected, one's own, that Judge offers to take out (ADR-0045). Never taken out by itself. */
let offered: { place: string; text: string } | null = null;
const at = (corpus: string, language: string, address: number) => `${corpus}/${language}/${address}`;
export const offerRemoval = (corpus: string, language: string, address: number, text: string): void => void (offered = { place: at(corpus, language, address), text });
export const offeredRemoval = (corpus: string, language: string, address: number): string | null => (offered?.place === at(corpus, language, address) ? offered.text : null);
/** Answered, or another sentence is open. */
export const forgetRemoval = (): void => void (offered = null);

/** Take one's own version out. One's votes for or against it go with it, unless somebody else holds the same text. */
export function withdrawVersion(d: SentenceResponse, own: readonly SentVote[], text: string, did: string | null): void {
  withdrawText(record(d, text, "for"), d.votes.filter((v) => v.written && v.text === text).map((v) => keyOf(v.uri)));
  if (d.versions.some((v) => v.text === text && v.authors.some((a) => a !== did))) return;
  const votes = said(d, own).flatMap((x) => (x.text === text && x.key !== null ? [{ key: x.key, record: record(d, text, x.vote) }] : []));
  if (votes.length) vote([], votes);
}

/** Whether a sentence is worth asking about after an exercise: several versions, and no answer yet. */
export const worthAsking = (d: SentenceResponse, did: string | null, own: readonly SentVote[]): boolean => {
  const [open, voices] = [openVersions(d.versions), said(d, own)];
  return !d.closed && open.length > 1 && !open.some((v) => (did !== null && v.authors.includes(did)) || about(voices, v.text) !== null);
};
