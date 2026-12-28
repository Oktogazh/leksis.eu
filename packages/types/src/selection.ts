// Which gap a learner plays (ADR-0022, amendment "choosing the sentence"; docs "Which gap you play").
// Pure rules shared by the API (which draws the sentence, apps/api/src/learning/draw.ts), the browser
// (which picks the gap in it) and the simulations of apps/api/src/learning.

import type { LevelRange } from "./corpus.js";
import { LEARNING_SETTINGS, type Mask, type MaskProposal } from "./learning.js";
import { checkGap, gapsByWord, pickGap, type DrawnGap } from "./segmentation.js";

/** The difficulty of the gaps for a learner rated `r`. Only the choice uses it: points are counted from `r`. */
export const learnerTarget = (r: number): number => r - LEARNING_SETTINGS.targetOffset;

/** How much easier a round is made for somebody who has played `plays` in the language: from 1, the very first, to 0 (ADR-0052). */
export const easeOf = (plays: number): number => Math.max(0, LEARNING_SETTINGS.firstRounds - plays) / LEARNING_SETTINGS.firstRounds;

/** The target of their next round. */
export const roundTarget = (r: number, plays: number): number => learnerTarget(r) - LEARNING_SETTINGS.firstEasier * easeOf(plays);

/** The difficulty of the sentences of a corpus made for these levels, when nothing rates them: what suits the middle of the range (ADR-0050). */
export const rangeDifficulty = ({ from, to }: LevelRange): number => Math.round(learnerTarget((from + to) / 2));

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

/** How far new gaps lean to the harder choices for a learner aiming at `target`: from 0, the easier ones, to 1 (`pickGap`). */
export const leanOf = (target: number): number =>
  Math.min(1, Math.max(0, (target + LEARNING_SETTINGS.targetOffset) / LEARNING_SETTINGS.leanFull));

/**
 * How hard a sentence should be for a new gap in it to be, on average, about at `target` (a little under: a letter always stays). The gap is drawn whatever its difficulty, so
 * the sentence alone keeps the exercise at the learner's level: a little harder than the target for beginners, whose gaps lean to
 * one letter, a little easier once they lean to nearly the whole word.
 */
export const sentenceTarget = (target: number): number =>
  target - LEARNING_SETTINGS.leanShare * (LEARNING_SETTINGS.gapSpan / 2) * (2 * leanOf(target) - 1);

/** How far a new gap of a sentence of this difficulty is, on average, from the target. */
export const sentenceFar = (itemDifficulty: number | null | undefined, target: number): number => {
  const { low, high } = gapStarts(itemDifficulty);
  return Math.abs((low + high) / 2 - sentenceTarget(target));
};

/** Whether a difficulty is in the range played: `nearMask` points around the target. */
export const inRange = (r: number, target: number): boolean => Math.abs(r - target) <= LEARNING_SETTINGS.nearMask;

/** Whether a mask was rejected: by a learner, once is enough, or by the rule that did it alone until v0.57.0. */
export const isRejected = (m: Pick<Mask, "state" | "contested">): boolean => m.state === "failed" || (m.contested ?? 0) > 0;

/** What the choice of a gap reads of a mask. */
export type StoredMask = Pick<Mask, "id" | "state" | "rating" | "start" | "end" | "plays" | "contested">;

/** The gap chosen in a sentence, and how many points from the target it is: for a new one, how far its sentence is (`sentenceFar`). */
export type ChosenGap<M> = { far: number } & ({ mask: M } | { gap: MaskProposal });

/**
 * The gap a learner aiming at `target` plays in a sentence. `lately`: the ids of the gaps they played lately in it, which are not
 * relevant for them. `reserved`: those given to somebody else a moment ago.
 *  1. A stored gap in the range, never rejected and not on a name: the most played, whose difficulty is best known.
 *  2. A new gap, at a place no gap of the sentence ever had. Word, letters hidden and place are three draws, which lean
 *     with the level (`pickGap`); names hardly ever.
 *  3. When the sentence is far from the learner's level, the closest stored gap if it is closer. One played lately, or
 *     reserved, comes back only when nothing else is left.
 * `ease`: how much more often than usual a new gap is the easiest one (`easeOf`).
 * Null when the sentence has nothing to play.
 */
export function chooseGap<M extends StoredMask>(
  item: { text: string; language: string; difficulty?: number | null },
  masks: readonly M[],
  target: number,
  lately: readonly string[] = [],
  rng: () => number = Math.random,
  reserved: readonly string[] = [],
  ease = 0,
): ChosenGap<M> | null {
  const { text, language, difficulty } = item;
  const far = (m: M) => Math.abs(m.rating.r - target);
  // Masks made under an older rule are never played, so they do not hold a place either.
  const names = new Set<string>();
  const fitting = masks.filter((m) => {
    const c = checkGap(text, language, m.start, m.end);
    if (c.ok && c.name) names.add(m.id);
    return c.ok;
  });
  const live = fitting.filter((m) => !isRejected(m)).sort((a, b) => far(a) - far(b));
  const unplayed = live.filter((m) => !lately.includes(m.id));
  const free = unplayed.filter((m) => !reserved.includes(m.id));

  const relevant = free.filter((m) => inRange(m.rating.r, target) && !names.has(m.id)).sort((a, b) => b.plays - a.plays)[0];
  if (relevant) return { mask: relevant, far: far(relevant) };

  const taken = new Set(masks.map((m) => `${m.start}-${m.end}`));
  const id = ({ gap }: DrawnGap) => `${gap.kind}:${gap.start}-${gap.end}`;
  // A gap played lately without being stored (found with the translation) is not drawn again either.
  const all = fitting.length >= LEARNING_SETTINGS.maxMasks ? [] : gapsByWord(text, language).map((w) =>
    w.filter((d) => !taken.has(`${d.gap.start}-${d.gap.end}`)));
  const words = all.map((w) => w.filter((d) => !lately.includes(id(d))));
  const away = sentenceFar(difficulty, target);
  const lean = leanOf(target);
  const drawn = pickGap(words.map((w) => w.filter((d) => !reserved.includes(id(d)))), rng, lean, ease);
  if (drawn && !(free[0] && away > LEARNING_SETTINGS.nearSentence && far(free[0]) <= away)) return { gap: drawn.gap, far: away };
  const left = free[0] ?? unplayed[0];
  if (left) return { mask: left, far: far(left) };
  const again = pickGap(words, rng, lean, ease);
  if (again) return { gap: again.gap, far: away };
  const old = live.find((m) => !reserved.includes(m.id)) ?? live[0];
  if (old) return { mask: old, far: far(old) };
  // All of them played lately, and none kept (found with the translation): one comes back.
  const back = pickGap(all.map((w) => w.filter((d) => !reserved.includes(id(d)))), rng, lean, ease) ?? pickGap(all, rng, lean, ease);
  return back && { gap: back.gap, far: away };
}
