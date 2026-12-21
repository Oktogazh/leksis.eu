// On-the-fly masks (ADR-0022 §14): the front derives the exercises from the item's text. The
// server validates every proposal with the same rules (apps/api/src/learning/masks.ts), so a
// proposal refused there is simply skipped. Positions are Unicode grapheme-cluster indices.

// Gaps drawn on the fly (ADR-0022 §14, docs "How a gap is made"): the front draws a random gap
// in the item's text with the rule shared with the server (`randomGap` / `checkGap` in
// packages/types), and the server checks it again before storing it. Positions are Unicode
// grapheme-cluster indices.

import { checkGap, graphemes, LEARNING_SETTINGS, randomGap, wordRuns, type Mask, type MaskProposal } from "@leksis/types";

export { graphemes };

export const maskId = (p: MaskProposal): string => `${p.kind}:${p.start}-${p.end}`;

/**
 * Which stored mask to play (docs "Which gap you play"): the playable mask closest to the
 * learner's target, when it is at most `nearMask` from it. Null when none is that close: the
 * round then plays a new gap.
 */
export function chooseMask(masks: Mask[], target: number, playable: (m: Mask) => boolean = () => true): Mask | null {
  let best: Mask | null = null;
  for (const m of masks) {
    if (m.state === "failed" || !playable(m)) continue;
    if (!best || Math.abs(m.rating.r - target) < Math.abs(best.rating.r - target)) best = m;
  }
  return best && Math.abs(best.rating.r - target) <= LEARNING_SETTINGS.nearMask ? best : null;
}

/** A new random gap that the exercise does not hold yet (a failed one is never re-drawn). Null if none found. */
export function newGap(text: string, language: string, taken: Set<string>, rng: () => number = Math.random): MaskProposal | null {
  for (let tries = 0; tries < 12; tries++) {
    const g = randomGap(text, language, rng);
    if (!g) return null;
    if (!taken.has(maskId(g))) return g;
  }
  return null;
}

/** The mask a new gap will be once stored, so it can be played before the server has seen it. */
export function provisionalMask(text: string, language: string, p: MaskProposal): Mask | null {
  const c = checkGap(text, language, p.start, p.end);
  if (!c.ok) return null;
  return {
    ...p, id: maskId(p), answers: c.answers, rating: { r: 0, rd: 350, vol: 0.06 },
    plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: new Date().toISOString(),
  };
}

/** False for a stored mask the current rule no longer allows (made under an older rule): never played. */
export const maskFitsRules = (text: string, language: string, m: Pick<Mask, "start" | "end">): boolean =>
  checkGap(text, language, m.start, m.end).ok;

/** The text around a mask, cut at the masked word so that word is drawn as one unbreakable unit. */
export interface MaskedParts {
  /** Text before the masked word. */
  before: string;
  /** Visible graphemes of the masked word before the hidden run (may be empty). */
  wordBefore: string;
  hidden: string;
  /** Visible graphemes of the masked word after the hidden run (may be empty). */
  wordAfter: string;
  /** Text after the masked word. */
  after: string;
  /** Number of hidden graphemes: what the slots show. */
  slots: number;
  /**
   * True when the word around the gap is known (a script that spaces its words), so it is drawn
   * framed. False in a script without spaces: no frame, since no word boundary is known there.
   */
  framed: boolean;
}

/** Cut the split around the word that contains the hidden run. */
export function splitAtMaskWord(
  text: string,
  language: string,
  mask: Pick<MaskProposal, "start" | "end"> & { answers?: string[] },
): MaskedParts {
  const p = splitAtMask(text, mask);
  const slots = graphemes(p.hidden).length;
  // The unit is the run between spaces and punctuation that holds the gap (the rule's own word).
  const g = graphemes(text);
  const local = g.slice(mask.start, mask.end).join("") === p.hidden;
  const run = local ? wordRuns(text, language).find((r) => r.start <= mask.start && mask.end <= r.end) : undefined;
  if (!run || !run.spaced) return { before: p.before, wordBefore: "", hidden: p.hidden, wordAfter: "", after: p.after, slots, framed: false };
  const { start: ws, end: we } = run;
  return {
    before: g.slice(0, ws).join(""),
    wordBefore: g.slice(ws, mask.start).join(""),
    hidden: p.hidden,
    wordAfter: g.slice(mask.end, we).join(""),
    after: g.slice(we).join(""),
    slots,
    framed: true,
  };
}

/**
 * The text split around a mask, for display. Positions are the server's grapheme indices; the
 * browser's ICU may segment differently (Indic conjuncts, Thai words), so when the local split
 * does not hide the server's answer, the answer's occurrence nearest the local position is used.
 */
export function splitAtMask(
  text: string,
  mask: Pick<MaskProposal, "start" | "end"> & { answers?: string[] },
): { before: string; hidden: string; after: string } {
  const g = graphemes(text);
  const local = { before: g.slice(0, mask.start).join(""), hidden: g.slice(mask.start, mask.end).join(""), after: g.slice(mask.end).join("") };
  const expected = mask.answers?.[0];
  if (!expected || local.hidden === expected) return local;
  let best = -1;
  for (let at = text.indexOf(expected); at !== -1; at = text.indexOf(expected, at + 1)) {
    if (best === -1 || Math.abs(at - local.before.length) < Math.abs(best - local.before.length)) best = at;
  }
  if (best === -1) return local;
  return { before: text.slice(0, best), hidden: expected, after: text.slice(best + expected.length) };
}
