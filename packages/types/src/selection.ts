// Which gap a learner plays (ADR-0022, amendment of 2026-12-22; docs "Which gap you play").
// Pure rules shared by the API (which draws the sentence), the browser (which picks the gap in
// it) and the simulation in apps/api/src/learning/levels.test.ts.

import { LEARNING_SETTINGS, type Mask, type MaskProposal, type Rating, type RoundAim } from "./learning.js";
import { checkGap, gapDrawer } from "./segmentation.js";

/** The difficulty of the gaps for a learner rated `r`. Only the choice uses it: points are counted from `r`. */
export const learnerTarget = (r: number): number => r - LEARNING_SETTINGS.targetOffset;

/** The share of right answers expected at that difficulty: 76 % for 200 points. */
export const targetSuccess = (): number => 1 / (1 + 10 ** (-LEARNING_SETTINGS.targetOffset / 400));

/** The easiest and hardest starts of a new gap in an item: its difficulty, half the span either way. */
export function gapStarts(itemDifficulty: number | null | undefined): { low: number; high: number } {
  const { ungraded, gapSpan } = LEARNING_SETTINGS;
  const centre = typeof itemDifficulty === "number" && Number.isFinite(itemDifficulty) ? itemDifficulty : ungraded;
  return { low: centre - gapSpan / 2, high: centre + gapSpan / 2 };
}

/**
 * Starting difficulty of a gap hiding `hidden` of its word's `letters`: the easiest start for one
 * hidden letter, then harder with the share of the word's other letters that is hidden too. In a
 * script without spaces a gap is one character, so it takes the easiest start.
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

/**
 * Whether a learner's level is known well enough to measure new masks: their RD is at most
 * `settledRd`, and their mean score over the last `successWindow` rated rounds is within
 * `successBand` of the target. Until then (no recorded rounds included) they are the one being
 * measured, by masks whose difficulty is already known.
 */
export function canCalibrate(rating: Rating, outcomes: readonly number[] | undefined): boolean {
  const S = LEARNING_SETTINGS;
  if (rating.rd > S.settledRd || !outcomes || outcomes.length < S.successWindow) return false;
  const last = outcomes.slice(-S.successWindow);
  const success = last.reduce((a, b) => a + b, 0) / last.length;
  return Math.abs(success - targetSuccess()) <= S.successBand + 1e-9;
}

/** What the next round is for: a settled learner calibrates masks in `calibrateShare` of rounds. */
export function roundAim(rating: Rating, outcomes: readonly number[] | undefined, rng: () => number = Math.random): RoundAim {
  return canCalibrate(rating, outcomes) && rng() < LEARNING_SETTINGS.calibrateShare ? "calibrate" : "measure";
}

/**
 * The stored mask to play, or null for a new gap. Only masks within `nearMask` of the target
 * count. `measure`: the closest proven one, otherwise the closest trial one. `calibrate`: the
 * closest trial one.
 */
export function chooseMask<M extends Pick<Mask, "state" | "rating">>(
  masks: readonly M[],
  target: number,
  aim: RoundAim,
  playable: (m: M) => boolean = () => true,
): M | null {
  const closest = (state: Mask["state"]): M | null => {
    let best: M | null = null;
    for (const m of masks) {
      if (m.state !== state || Math.abs(m.rating.r - target) > LEARNING_SETTINGS.nearMask || !playable(m)) continue;
      if (!best || Math.abs(m.rating.r - target) < Math.abs(best.rating.r - target)) best = m;
    }
    return best;
  };
  return (aim === "measure" ? closest("proven") : null) ?? closest("trial");
}

/**
 * A new random gap for a learner aiming at `target`, among those the exercise does not hold yet
 * (`taken`, by place: `start-end`; a failed one is never re-drawn). Word, length and place are
 * random (`gapDrawer`), and every length stays possible at every level. Only the odds lean towards
 * the shorter gaps while the learner is a beginner: a gap that starts `gapBias` points above the
 * target is e times less likely, an easier one is never held back. Null when nothing can be drawn.
 */
export function newGap(
  text: string,
  language: string,
  taken: ReadonlySet<string>,
  target: number,
  itemDifficulty: number | null | undefined,
  rng: () => number = Math.random,
): MaskProposal | null {
  const draw = gapDrawer(text, language);
  if (!draw) return null;
  let picked: MaskProposal | null = null;
  let best = -Infinity;
  for (let tries = 0; tries < LEARNING_SETTINGS.gapTries; tries++) {
    const { gap, ...share } = draw(rng);
    if (taken.has(`${gap.start}-${gap.end}`)) continue;
    // One of the draws, by weight: the highest log-weight plus Gumbel noise. Only the difference
    // between two gaps counts, so this holds however far above the target the whole sentence is.
    const above = Math.max(0, startIn(share, itemDifficulty) - target);
    const score = -above / LEARNING_SETTINGS.gapBias - Math.log(-Math.log(rng() || Number.MIN_VALUE));
    if (score > best) [picked, best] = [gap, score];
  }
  return picked;
}

/**
 * The gap to play in an item: a stored mask near the target (`chooseMask`), otherwise a new one.
 * Most stored masks hide a single letter, so in `varyLetters` of the rounds where one was chosen a
 * new gap is played instead, unless it would be too easy for this learner. When neither exists (a
 * short or full item): the closest playable mask, however far.
 */
export function chooseGap<M extends Pick<Mask, "id" | "state" | "rating" | "start" | "end">>(
  item: { text: string; language: string; difficulty?: number | null },
  masks: readonly M[],
  target: number,
  aim: RoundAim,
  rng: () => number = Math.random,
): { mask: M } | { gap: MaskProposal } | null {
  const { text, language, difficulty } = item;
  // Masks made under an older rule are never played, so they do not hold a place either.
  const live = masks.filter((m) => checkGap(text, language, m.start, m.end).ok);
  const stored = chooseMask(live, target, aim);
  const vary = stored !== null && hidesOneLetter(text, language, stored) && rng() < LEARNING_SETTINGS.varyLetters;
  if ((!stored || vary) && live.length < LEARNING_SETTINGS.maxMasks) {
    const gap = newGap(text, language, new Set(masks.map((m) => `${m.start}-${m.end}`)), target, difficulty, rng);
    if (gap && (!stored || gapStart(text, language, gap, difficulty)! >= target - LEARNING_SETTINGS.nearMask)) return { gap };
  }
  if (stored) return { mask: stored };
  const far = (m: M) => Math.abs(m.rating.r - target);
  const closest = live.filter((m) => m.state !== "failed").sort((a, b) => far(a) - far(b))[0];
  return closest ? { mask: closest } : null;
}

/** One letter of a word; a script without spaces has no other gap, so it never counts there. */
function hidesOneLetter(text: string, language: string, m: { start: number; end: number }): boolean {
  const c = checkGap(text, language, m.start, m.end);
  return c.ok && c.run.spaced && c.hidden === 1;
}
