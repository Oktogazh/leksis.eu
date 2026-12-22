// Which gap a learner plays (ADR-0022, amendment of 2026-12-22; docs "Which gap you play").
// Pure rules shared by the API (which draws the sentence), the browser (which picks the gap in
// it) and the simulation in apps/api/src/learning/levels.test.ts.

import { LEARNING_SETTINGS, type Mask, type MaskKind, type MaskProposal, type Rating, type RoundAim } from "./learning.js";
import { randomGap } from "./segmentation.js";

/** The difficulty at which a learner rated `r` succeeds with probability `targetSuccess`. */
export function learnerTarget(r: number): number {
  const p = LEARNING_SETTINGS.targetSuccess;
  return r - 400 * Math.log10(p / (1 - p));
}

/** Starting difficulty of a new mask: the item's difficulty plus the kind's offset, or the kind's default. */
export function maskStart(kind: MaskKind, itemDifficulty: number | null | undefined): number {
  return typeof itemDifficulty === "number" && Number.isFinite(itemDifficulty)
    ? itemDifficulty + LEARNING_SETTINGS.maskOffset[kind]
    : LEARNING_SETTINGS.maskStart[kind];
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
  return Math.abs(success - S.targetSuccess) <= S.successBand + 1e-9;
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
 * (a failed one is never re-drawn). Gaps are drawn at random, and the first whose starting
 * difficulty is at most `newGapAbove` over the target and `nearMask` under it is kept. When none
 * is: the first of the easier gaps drawn, or the easiest of all when every one is too hard. Null
 * when nothing can be drawn.
 */
export function newGap(
  text: string,
  language: string,
  taken: ReadonlySet<string>,
  target: number,
  itemDifficulty: number | null | undefined,
  rng: () => number = Math.random,
): MaskProposal | null {
  const { nearMask, newGapAbove } = LEARNING_SETTINGS;
  let easier: MaskProposal | null = null;
  let easiest: MaskProposal | null = null;
  for (let tries = 0; tries < LEARNING_SETTINGS.gapTries; tries++) {
    const g = randomGap(text, language, rng);
    if (!g) return null;
    if (taken.has(`${g.kind}:${g.start}-${g.end}`)) continue;
    const start = maskStart(g.kind, itemDifficulty);
    if (start <= target + newGapAbove) {
      if (start >= target - nearMask) return g;
      easier ??= g;
    }
    if (!easiest || start < maskStart(easiest.kind, itemDifficulty)) easiest = g;
  }
  return easier ?? easiest;
}
