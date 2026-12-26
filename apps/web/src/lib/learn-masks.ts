// How a gap is shown in its sentence (docs "How a gap is made"). Positions are Unicode grapheme-cluster indices.

import { graphemes, wordRuns, type MaskProposal } from "@leksis/types";

export { graphemes };

/** The text around a mask, cut at the masked word so that word is drawn as one unbreakable unit. */
export interface MaskedParts {
  /** Text before the masked word and what is written against it. */
  before: string;
  /** What is written against the word, before and after it (French "l'", a comma): never on another line. */
  against: { before: string; after: string };
  /** Visible graphemes of the masked word before the hidden run (may be empty). */
  wordBefore: string;
  hidden: string;
  /** Visible graphemes of the masked word after the hidden run (may be empty). */
  wordAfter: string;
  /** Text after the masked word. */
  after: string;
  /** Number of hidden graphemes: what the slots show. A letter written with several has as many. */
  slots: number;
  /**
   * True when the word around the gap is known (a script that spaces its words), so it is drawn
   * framed. False in a script without spaces: no frame, since no word boundary is known there.
   */
  framed: boolean;
}

/** Cut the split around the word that contains the hidden run. */
export function splitAtMaskWord(text: string, language: string, mask: Pick<MaskProposal, "start" | "end">): MaskedParts {
  const g = graphemes(text);
  const hidden = g.slice(mask.start, mask.end).join("");
  const slots = mask.end - mask.start;
  // The unit is the rule's own word.
  const run = wordRuns(text, language).find((r) => r.start <= mask.start && mask.end <= r.end);
  if (!run?.spaced) {
    return {
      before: g.slice(0, mask.start).join(""), against: { before: "", after: "" }, wordBefore: "", hidden,
      wordAfter: "", after: g.slice(mask.end).join(""), slots, framed: false,
    };
  }
  const { start: ws, end: we } = run;
  // A line may still break at a space or a hyphen.
  const before = /[^\s\p{Pd}/]*$/u.exec(g.slice(0, ws).join(""))!;
  const after = g.slice(we).join("");
  const againstAfter = /^[^\s\p{Pd}/]*/u.exec(after)![0];
  return {
    before: before.input.slice(0, before.index),
    against: { before: before[0], after: againstAfter },
    wordBefore: g.slice(ws, mask.start).join(""),
    hidden,
    wordAfter: g.slice(mask.end, we).join(""),
    after: after.slice(againstAfter.length),
    slots,
    framed: true,
  };
}
