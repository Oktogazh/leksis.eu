// Which gap a learner plays (ADR-0022, amendment "choosing the sentence"; docs "Which gap you play").
// Pure rules shared by the API (which draws the sentence, apps/api/src/learning/draw.ts), the browser
// (which picks the gap in it) and the simulations of apps/api/src/learning.

import { LEARNING_SETTINGS, type Mask, type MaskProposal } from "./learning.js";
import { checkGap, gapsByWord, pickGap, type DrawnGap } from "./segmentation.js";

/** The difficulty of the gaps for a learner rated `r`. Only the choice uses it: points are counted from `r`. */
export const learnerTarget = (r: number): number => r - LEARNING_SETTINGS.targetOffset;

/** The share of rated rounds won at that difficulty: 85 % for 300 points. Rounds found with the translation are not rated. */
export const targetSuccess = (): number => 1 / (1 + 10 ** (-LEARNING_SETTINGS.targetOffset / 400));

/** The easiest and hardest starts of a new gap in an item: its rating, from its voters or its corpus, half the span either way. */
export function gapStarts(itemDifficulty: number | null | undefined): { low: number; high: number } {
  const { ungraded, gapSpan } = LEARNING_SETTINGS;
  const centre = typeof itemDifficulty === "number" && Number.isFinite(itemDifficulty) ? itemDifficulty : ungraded;
  return { low: centre - gapSpan / 2, high: centre + gapSpan / 2 };
}

/**
 * Starting difficulty of a gap hiding `hidden` of its word's `letters`: the item's rating, shifted by what
 * is hidden (without the shift, the simulations leave the band: ADR-0028). The easiest start for one hidden
 * letter, then harder with the share of the word's other letters that is hidden too. In a script without
 * spaces a gap is one character, so it takes the easiest start.
 */
function startIn({ hidden, letters }: { hidden: number; letters: number }, itemDifficulty: number | null | undefined): number {
  const { low, high } = gapStarts(itemDifficulty);
  const share = letters > 1 ? (hidden - 1) / (letters - 1) : 0;
  return Math.round(low + (high - low) * share);
}

/** Starting difficulty of a gap in a text; null when the rules do not allow that gap. */
export function gapStart(text: string, language: string, gap: { start: number; end: number }, itemDifficulty: number | null | undefined): number | null {
  const c = checkGap(text, language, gap.start, gap.end);
  return c.ok ? startIn(c, itemDifficulty) : null;
}

/** How much a new gap prefers longer words, for a learner aiming at `target` (`pickGap`). */
export function longerWords(target: number): number {
  const { from, step, most } = LEARNING_SETTINGS.longWords;
  return Math.min(most, Math.max(0, (target + LEARNING_SETTINGS.targetOffset - from) / step));
}

/** Whether a difficulty is in the range played: `nearMask` points around the target. */
export const inRange = (r: number, target: number): boolean => Math.abs(r - target) <= LEARNING_SETTINGS.nearMask;

/** Whether a mask was rejected: by a learner, once is enough, or for being guessed from the translation. */
export const isRejected = (m: Pick<Mask, "state" | "contested">): boolean => m.state === "failed" || (m.contested ?? 0) > 0;

/** What the choice of a gap reads of a mask. */
export type StoredMask = Pick<Mask, "id" | "state" | "rating" | "start" | "end" | "plays" | "contested">;

/** The gap chosen in a sentence, and how many points it is from the target. */
export type ChosenGap<M> = { far: number } & ({ mask: M } | { gap: MaskProposal });

/**
 * The gap a learner aiming at `target` plays in a sentence. `lately`: the ids of the masks they
 * played lately in it, which are not relevant for them.
 *  1. A relevant mask, in the range, never rejected and not on a name: the most played, whose difficulty is best known.
 *  2. A new gap in the range, at a place no mask of the sentence ever had. Word, length and place are
 *     random; longer words are likelier as the level rises, names hardly ever.
 *  3. Nothing in the range: the closest of both. A mask played lately comes back only when nothing else is left.
 * Null when the sentence has nothing to play.
 */
export function chooseGap<M extends StoredMask>(
  item: { text: string; language: string; difficulty?: number | null },
  masks: readonly M[],
  target: number,
  lately: readonly string[] = [],
  rng: () => number = Math.random,
): ChosenGap<M> | null {
  const { text, language, difficulty } = item;
  const far = (r: number) => Math.abs(r - target);
  // Masks made under an older rule are never played, so they do not hold a place either.
  const names = new Set<string>();
  const fitting = masks.filter((m) => {
    const c = checkGap(text, language, m.start, m.end);
    if (c.ok && c.name) names.add(m.id);
    return c.ok;
  });
  const live = fitting.filter((m) => !isRejected(m)).sort((a, b) => far(a.rating.r) - far(b.rating.r));
  const free = live.filter((m) => !lately.includes(m.id));

  const relevant = free.filter((m) => inRange(m.rating.r, target) && !names.has(m.id)).sort((a, b) => b.plays - a.plays)[0];
  if (relevant) return { mask: relevant, far: far(relevant.rating.r) };

  const taken = new Set(masks.map((m) => `${m.start}-${m.end}`));
  // A gap played lately without being stored (found with the translation) is not drawn again either.
  const unstored = new Set(lately);
  const start = (d: DrawnGap) => far(startIn(d, difficulty));
  const words = fitting.length >= LEARNING_SETTINGS.maxMasks ? [] : gapsByWord(text, language).map((w) =>
    w.filter(({ gap }) => !taken.has(`${gap.start}-${gap.end}`) && !unstored.has(`${gap.kind}:${gap.start}-${gap.end}`)));
  const within = (most: number) => pickGap(words.map((w) => w.filter((d) => start(d) <= most)), rng, longerWords(target));
  let drawn = within(LEARNING_SETTINGS.nearMask);
  if (!drawn) {
    const nearest = words.flat().reduce((least, d) => Math.min(least, start(d)), Infinity);
    if (free[0] && far(free[0].rating.r) <= nearest) return { mask: free[0], far: far(free[0].rating.r) };
    drawn = within(nearest);
  }
  if (drawn) return { gap: drawn.gap, far: start(drawn) };
  return live[0] ? { mask: live[0], far: far(live[0].rating.r) } : null;
}
