// Choosing between the versions of a sentence (translation plan §4): what is offered, what the person
// has said, and the votes their choice amounts to. The rules themselves are the API's (ADR-0026 §3).

import { choiceOf, openVersions, openVotes, voteRecord, votesFor, type LeksisVoteRecord, type Pair, type SentenceResponse, type SentenceVersion } from "@leksis/types";
import { corpusPath } from "./routes";
import { vote, type SentVote } from "./translations";

/** Asking "Which one is better?" after an exercise. Off: Alan's remark on question 10 of the plan. */
export const ASK_WHICH_IS_BETTER: boolean = import.meta.env?.VITE_ASK_WHICH_IS_BETTER === "1";

/** The person's choice: what they just said, else what the API knows. */
export function presentChoice(d: SentenceResponse, own: readonly SentVote[]): string | null {
  const last = own.filter((x) => !x.remove).at(-1);
  if (last) return last.record.preferred;
  return own.length ? null : (choiceOf(d.versions, d.votes)?.text ?? null);
}

/** The versions to show for choosing; none when the person has nothing to say about them. */
export function versionsToChoose(d: SentenceResponse, did: string | null, choice: string | null): SentenceVersion[] {
  const open = openVersions(d.versions);
  if (open.length > 1) return open;
  const [only] = open;
  if (!only || (did !== null && only.authors.includes(did))) return [];
  return choice !== null || d.state === "to-verify" ? open : [];
}

const record = (d: SentenceResponse, pair: Pair): LeksisVoteRecord =>
  voteRecord({
    language: d.language,
    renders: {
      corpus: d.corpus, address: d.address, language: d.source.language, text: d.source.text,
      ...(typeof window !== "undefined" && { url: window.location.origin + corpusPath(d.corpus) }), ...(d.label && { label: d.label }),
    },
    preferred: pair.preferred, over: pair.over,
  });

const said = (d: SentenceResponse, own: readonly SentVote[]): Pair[] => [
  ...openVotes(d.versions, d.votes),
  ...own.filter((x) => !x.remove).map((x) => ({ preferred: x.record.preferred, ...(x.record.over !== undefined && { over: x.record.over }) })),
];

/** Say that this version is the better one, or the right one if it is alone. */
export function choose(d: SentenceResponse, own: readonly SentVote[], text: string): void {
  vote(votesFor(d.versions, text).map((p) => record(d, p)), said(d, own).map((p) => record(d, p)));
}

/** Take the choice back. */
export function withdraw(d: SentenceResponse, own: readonly SentVote[]): void {
  vote([], [...(choiceOf(d.versions, d.votes)?.votes ?? []), ...said(d, own)].map((p) => record(d, p)));
}

/** Whether a sentence is worth asking about after an exercise: several versions, and no answer yet. */
export const worthAsking = (d: SentenceResponse, did: string | null, own: readonly SentVote[]): boolean =>
  !d.closed && openVersions(d.versions).length > 1 && !openVersions(d.versions).some((v) => did !== null && v.authors.includes(did)) && presentChoice(d, own) === null;
