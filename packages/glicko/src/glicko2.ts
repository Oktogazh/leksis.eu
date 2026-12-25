/**
 * Glicko-2 with the two changes of ADR-0022 §19 (plan of 20 December 2026, decision 10).
 *
 * Standard Glicko-2 (Glickman, "Example of the Glicko-2 system", 2013), one rating period per
 * round, then:
 *
 *  1. **Weighting.** The learner's update is scaled by w, `learnerWeight`:
 *       x ← x + w × (x' − x)   for x in {r, RD, σ}
 *     It is the mask's certainty ∈ [certaintyMin, 1], so that one miss on a mask whose rating is
 *     still uncertain costs less (a settled learner takes no mask to be very uncertain, `seenRd`), raised while the learner is uncertain too and their last
 *     answers all say the same: right answers in a row, or several misses among the last few.
 *     A win on a mask far below the learner proves nothing and weighs nothing. The mask's own
 *     update is not weighted.
 *  2. **Floor at 0.** A learner's rating never drops below 0.
 *
 * Every function is pure: the server applies them, the front may use them to explain a
 * round, and replaying the attempts log gives the same ratings back.
 */

/** Written into every attempt; any change to the formulas or settings bumps it. */
export const GLICKO2_VERSION = "glicko2-weighted-1.5.0";

export const GLICKO2 = {
  /** Glicko-2 scale factor between the rating scale and the internal μ/φ scale. */
  scale: 173.7178,
  /** Centre of the internal scale (only a reference point; ratings start elsewhere). */
  centre: 1500,
  /** System constant τ: how fast volatility may change. */
  tau: 0.5,
  /** Convergence tolerance of the volatility iteration. */
  epsilon: 1e-6,
  /** A new learner or mask. A learner starts low (300 since 1.3.0, 200 before, once 1000): better to begin by succeeding. */
  learnerRating: 300,
  rdNew: 350,
  volNew: 0.06,
  rdMax: 350,
  /** High enough that a usual win of a settled learner on a known mask is worth 8 points or more (60 before 1.3.0). */
  rdMinLearner: 80,
  rdMinMask: 40,
  /** A mask at or below this RD counts as fully certain (weight 1). */
  rdCertain: 80,
  /** Weight of a round against a brand-new mask (RD = rdMax). */
  certaintyMin: 0.1,
  /**
   * A settled learner's update takes no mask to be less certain than this: a new gap's start follows from
   * what it hides, so it is a better guess than its own RD (350) says. That RD stays the mask's, and is
   * what counts for a learner who is uncertain too (`runRd`).
   */
  rdMaskSeen: 140,
  /** The learner's last rated answers, this one included, that may raise the weight of a round. */
  runLength: 5,
  /** …not at all for a learner whose RD is at most the first, fully from the second. */
  runRd: [100, 250],
  /** A win on a mask this far below the learner starts to weigh less, and from the second, nothing. */
  farBelow: [500, 700],
  /** Learner rating floor (ADR-0022 §19). */
  learnerFloor: 0,
} as const;

export type Glicko2Settings = typeof GLICKO2;

export interface Rating2 {
  r: number;
  rd: number;
  vol: number;
}

const g2 = (phi: number): number => 1 / Math.sqrt(1 + (3 * phi * phi) / (Math.PI * Math.PI));

/** Expected score of a player (r) against an opponent (rOpp, rdOpp), Glicko-2. */
export function expected2(r: number, rOpp: number, rdOpp: number, s: Glicko2Settings = GLICKO2): number {
  const mu = (r - s.centre) / s.scale;
  const muJ = (rOpp - s.centre) / s.scale;
  return 1 / (1 + Math.exp(-g2(rdOpp / s.scale) * (mu - muJ)));
}

export interface Game2 {
  opponent: Rating2;
  /** 1 win, 0.5 half point, 0 loss. */
  score: number;
}

/**
 * One rating period of plain Glicko-2 (steps 2–8 of Glickman's paper), unclamped and
 * unweighted. With no games, only φ grows (step 6).
 */
export function period2(player: Rating2, games: Game2[], s: Glicko2Settings = GLICKO2): Rating2 {
  const mu = (player.r - s.centre) / s.scale;
  const phi = player.rd / s.scale;
  const sigma = player.vol;
  if (games.length === 0) {
    return { r: player.r, rd: Math.sqrt(phi * phi + sigma * sigma) * s.scale, vol: sigma };
  }
  let vInv = 0;
  let dSum = 0;
  for (const { opponent, score } of games) {
    const gj = g2(opponent.rd / s.scale);
    const muJ = (opponent.r - s.centre) / s.scale;
    const e = 1 / (1 + Math.exp(-gj * (mu - muJ)));
    vInv += gj * gj * e * (1 - e);
    dSum += gj * (score - e);
  }
  const v = 1 / vInv;
  const delta = v * dSum;

  // Step 5: new volatility (Illinois algorithm).
  const a = Math.log(sigma * sigma);
  const tau2 = s.tau * s.tau;
  const f = (x: number): number => {
    const ex = Math.exp(x);
    const den = phi * phi + v + ex;
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * den * den) - (x - a) / tau2;
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) {
    B = Math.log(delta * delta - phi * phi - v);
  } else {
    let k = 1;
    while (f(a - k * s.tau) < 0) k++;
    B = a - k * s.tau;
  }
  let fA = f(A);
  let fB = f(B);
  for (let i = 0; i < 100 && Math.abs(B - A) > s.epsilon; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) {
      A = B;
      fA = fB;
    } else {
      fA = fA / 2;
    }
    B = C;
    fB = fC;
  }
  const sigmaNew = Math.exp(A / 2);

  // Steps 6–8.
  const phiStar = Math.sqrt(phi * phi + sigmaNew * sigmaNew);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * dSum;
  return { r: muNew * s.scale + s.centre, rd: phiNew * s.scale, vol: sigmaNew };
}

/** Certainty of a mask's rating, in [certaintyMin, 1]: linear from rdMax (min) down to rdCertain (1). */
export function certainty(rd: number, s: Glicko2Settings = GLICKO2): number {
  const t = (s.rdMax - rd) / (s.rdMax - s.rdCertain);
  return Math.min(1, Math.max(s.certaintyMin, s.certaintyMin + (1 - s.certaintyMin) * t));
}

/** How far x is from a to b, in [0, 1]. */
const ramp = (x: number, [a, b]: readonly [number, number]): number => Math.min(1, Math.max(0, (x - a) / (b - a)));

/** The mask's RD as the learner's update reads it: at most `rdMaskSeen` once they are settled. */
export function seenRd(learnerRd: number, maskRd: number, s: Glicko2Settings = GLICKO2): number {
  return Math.min(maskRd, s.rdMaskSeen + (s.rdMax - s.rdMaskSeen) * ramp(learnerRd, s.runRd));
}

/**
 * The weight of a round for the learner, and `run`, the part of it their last answers alone give.
 * `recent`: their scores in the rated rounds before this one, oldest first.
 *  - `run` rises with the right answers in a row, this one included, up to `runLength`; for a
 *    miss, with the misses among the last `runLength` answers: none for one, half for two, all
 *    for three. Both are for an uncertain learner only (`runRd`). Misses need no unbroken row,
 *    or the wins of a learner who has gone too high would always outweigh them.
 */
export function learnerWeight(
  learner: Rating2,
  mask: Rating2,
  score: number,
  recent: readonly number[] = [],
  s: Glicko2Settings = GLICKO2,
): { weight: number; run: number } {
  const last = [...recent, score].slice(-s.runLength);
  let evidence = 0;
  if (score === 1) {
    let row = 0;
    while (row < last.length && last[last.length - 1 - row] === 1) row++;
    evidence = row / s.runLength;
  }
  if (score === 0) evidence = ramp(last.filter((x) => x === 0).length, [1, 3]);
  const worth = score === 1 ? 1 - ramp(learner.r - mask.r, s.farBelow) : 1;
  const run = ramp(learner.rd, s.runRd) * evidence * worth;
  return { weight: Math.max(certainty(seenRd(learner.rd, mask.rd, s), s) * worth, run), run };
}

export interface Update2 {
  before: Rating2;
  after: Rating2;
  /** Expected score before the round, from this side. */
  expected: number;
  /** Weight applied to this side's update (1 when unweighted). */
  weight: number;
}

/** One side's update against one opponent, weighted, with an RD clamp and an optional rating floor. */
export function update2(
  player: Rating2,
  opponent: Rating2,
  score: number,
  opts: { weight?: number; rdMin: number; floor?: number; keepRd?: number },
  s: Glicko2Settings = GLICKO2,
): Update2 {
  const w = opts.weight ?? 1;
  const p = period2(player, [{ opponent, score }], s);
  const mix = (a: number, b: number) => a + w * (b - a);
  let r = mix(player.r, p.r);
  if (opts.floor !== undefined) r = Math.max(opts.floor, r);
  // `keepRd`: the part of the RD's change that is held back.
  const rd = Math.min(s.rdMax, Math.max(opts.rdMin, mix(player.rd, p.rd) + (opts.keepRd ?? 0) * w * (player.rd - p.rd)));
  return {
    before: { ...player },
    after: { r, rd, vol: mix(player.vol, p.vol) },
    expected: expected2(player.r, opponent.r, opponent.rd, s),
    weight: w,
  };
}

export interface Round2 {
  learner: Update2;
  mask: Update2;
  version: string;
}

/**
 * One rated round between a learner and a mask. `score` is the learner's result (1, 0.5, 0).
 * Both updates start from the values before the round. `recent`: the learner's scores in the rated
 * rounds before, oldest first (`learnerWeight`). While right answers follow each other, their RD
 * hardly falls: each says the level is higher, none says where it stops.
 */
export function playRound2(
  learner: Rating2,
  mask: Rating2,
  score: number,
  recent: readonly number[] = [],
  s: Glicko2Settings = GLICKO2,
): Round2 {
  if (!(score === 0 || score === 0.5 || score === 1)) throw new Error(`invalid score: ${score}`);
  const { weight, run } = learnerWeight(learner, mask, score, recent, s);
  const seen = { ...mask, rd: seenRd(learner.rd, mask.rd, s) };
  return {
    learner: update2(learner, seen, score, { weight, keepRd: score === 1 ? run : 0, rdMin: s.rdMinLearner, floor: s.learnerFloor }, s),
    mask: update2(mask, learner, 1 - score, { rdMin: s.rdMinMask }, s),
    version: GLICKO2_VERSION,
  };
}

/**
 * A round scored 1, 0 or 0.5, where 0.5 is half a win (ADR-0034): both ratings move half as far as a win would have moved
 * them. As a score, ½ would lower the learner on a gap they were expected to find. What is learnt of the RD is a win's.
 */
export function playRound(learner: Rating2, mask: Rating2, score: 1 | 0.5 | 0, recent: readonly number[] = [], s: Glicko2Settings = GLICKO2): Round2 {
  if (score !== 0.5) return playRound2(learner, mask, score, recent, s);
  const win = playRound2(learner, mask, 1, recent, s);
  const half = (from: Rating2, u: Update2): Update2 => ({ ...u, after: { ...u.after, r: from.r + (u.after.r - from.r) / 2 } });
  return { ...win, learner: half(learner, win.learner), mask: half(mask, win.mask) };
}

/** A learner's RD after an absence of `days` (Glicko-2 step 6 once per day of inactivity), capped. */
export function rdAfterAbsence2(rating: Rating2, days: number, s: Glicko2Settings = GLICKO2): number {
  if (!(days > 0)) return rating.rd;
  const phi = rating.rd / s.scale;
  return Math.min(s.rdMax, Math.sqrt(phi * phi + days * rating.vol * rating.vol) * s.scale);
}

/** A new learner's rating. */
export const newLearnerRating = (s: Glicko2Settings = GLICKO2): Rating2 => ({ r: s.learnerRating, rd: s.rdNew, vol: s.volNew });

/** A new mask's rating, from a starting difficulty. */
export const newMaskRating = (difficulty: number, s: Glicko2Settings = GLICKO2): Rating2 => ({ r: difficulty, rd: s.rdNew, vol: s.volNew });
