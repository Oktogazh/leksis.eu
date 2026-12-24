// Choosing between the versions of a sentence (ADR-0027): what is offered, what the person has said, and
// the votes their choice amounts to: one for the version chosen, and none left on the others. What the
// votes come to is the API's.

import { openVersions, voteRecord, type AccountVote, type LeksisVoteRecord, type SentenceResponse, type SentenceVersion, type VoteSide } from "@leksis/types";
import { corpusPath } from "./routes";
import { vote, type SentVote } from "./translations";

/** Asking "Which one is better?" after an exercise. Off: Alan's remark on question 10 of the plan. */
export const ASK_WHICH_IS_BETTER: boolean = import.meta.env?.VITE_ASK_WHICH_IS_BETTER === "1";

/** What this person says of each version, the last word last: what the API knows, then what is on its way. */
function said(d: SentenceResponse, own: readonly SentVote[]): (Pick<AccountVote, "text" | "vote"> & { key: string })[] {
  const known = d.votes.map((v) => ({ text: v.text, vote: v.vote, key: v.uri.slice(v.uri.lastIndexOf("/") + 1) }));
  return [
    ...known.filter((v) => !own.some((x) => x.key === v.key)),
    ...own.filter((x) => !x.remove).map((x) => ({ text: x.record.text, vote: x.record.vote, key: x.key })),
  ];
}

/** The version this person is for: the last one, when there are several. */
export function presentChoice(d: SentenceResponse, own: readonly SentVote[]): string | null {
  const open = openVersions(d.versions);
  return said(d, own).filter((v) => v.vote === "for" && open.some((x) => x.text === v.text)).at(-1)?.text ?? null;
}

/** The versions to show for choosing; none when the person has nothing to say about them. */
export function versionsToChoose(d: SentenceResponse, did: string | null, choice: string | null): SentenceVersion[] {
  const open = openVersions(d.versions);
  if (open.length > 1) return open;
  const [only] = open;
  if (!only || (did !== null && only.authors.includes(did))) return [];
  return choice !== null || d.state === "to-verify" ? open : [];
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

/** Every record that says something about one of the versions there is a choice between. */
const open = (d: SentenceResponse, own: readonly SentVote[]) =>
  said(d, own).filter((v) => openVersions(d.versions).some((x) => x.text === v.text)).map((v) => ({ key: v.key, record: record(d, v.text, v.vote) }));

/** Say that this version is the better one, or the right one if it is alone. */
export function choose(d: SentenceResponse, own: readonly SentVote[], text: string): void {
  const mine = record(d, text, "for");
  vote([mine], open(d, own).filter((x) => x.record.vote === "for" || x.record.text === text));
}

/** Take the choice back. */
export function withdraw(d: SentenceResponse, own: readonly SentVote[]): void {
  vote([], open(d, own).filter((x) => x.record.vote === "for"));
}

/** Whether a sentence is worth asking about after an exercise: several versions, and no answer yet. */
export const worthAsking = (d: SentenceResponse, did: string | null, own: readonly SentVote[]): boolean =>
  !d.closed && openVersions(d.versions).length > 1 && !openVersions(d.versions).some((v) => did !== null && v.authors.includes(did)) && presentChoice(d, own) === null;
