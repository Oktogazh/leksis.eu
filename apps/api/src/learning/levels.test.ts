// The levels rules (ADR-0022, amendment of 2026-12-22): who is served what, and a simulation of
// learners of several true levels all starting from the new learner's rating. The simulation
// runs the shipped pure rules (Glicko-2, `choisir`, `roundAim`, `chooseMask`, `newGap`); only
// the database draws of `LearningService.next` are replayed over arrays.

import { test } from "node:test";
import assert from "node:assert/strict";
import { choisir, newLearnerRating, newMaskRating, playRound2 } from "@leksis/glicko";
import {
  canCalibrate, chooseMask, learnerTarget, LEARNING_SETTINGS as S, maskStart, newGap, roundAim,
  type Mask, type MaskKind, type Rating,
} from "@leksis/types";
import { maskId, nextState, summarize } from "./masks";

const TEXT = "Сьогодні дуже холодно надворі";
const settled: Rating = { r: 700, rd: 80, vol: 0.06 };
const wins = (n: number, of: number = S.successWindow) => Array.from({ length: of }, (_, i) => (i < n ? 1 : 0));

/** A small seeded generator, so the simulation gives the same figures on every run. */
function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mask = (r: number, state: Mask["state"] = "proven", rd = 60, i = 0): Mask => ({
  kind: "letter", start: i, end: i + 1, id: `letter:${i}-${i + 1}`, answers: ["x"], rating: { r, rd, vol: 0.06 },
  plays: 0, correct: 0, draws: 0, relevance: 0, state, createdAt: "",
});

test("a learner calibrates new masks only once settled and succeeding near the target", () => {
  assert.equal(canCalibrate(settled, wins(15)), true);
  assert.equal(canCalibrate({ ...settled, rd: S.settledRd + 1 }, wins(15)), false, "rating still uncertain");
  assert.equal(canCalibrate(settled, wins(20)), false, "succeeds too often: level not reached yet");
  assert.equal(canCalibrate(settled, wins(10)), false, "fails too often");
  assert.equal(canCalibrate(settled, wins(8, 10)), false, "too few rounds");
  assert.equal(canCalibrate(settled, undefined), false, "a learner from before outcomes were kept");
  assert.equal(roundAim(newLearnerRating(), [], () => 0), "measure");
  assert.equal(roundAim(settled, wins(15), () => 0), "calibrate");
  assert.equal(roundAim(settled, wins(15), () => 0.99), "measure");
});

test("measure prefers a known mask, even farther than a trial one; calibrate only takes trial masks", () => {
  const masks = [mask(500, "trial", 300, 0), mask(600, "proven", 60, 1), mask(500, "failed", 60, 2)];
  assert.equal(chooseMask(masks, 500, "measure")?.id, masks[1]!.id);
  assert.equal(chooseMask(masks, 500, "calibrate")?.id, masks[0]!.id);
  assert.equal(chooseMask([masks[0]!], 500, "measure")?.id, masks[0]!.id, "no known mask near: the trial one");
  assert.equal(chooseMask([masks[1]!], 500, "calibrate"), null, "a new gap");
  assert.equal(chooseMask(masks, 500 + 2 * S.nearMask, "measure"), null);
});

test("a beginner gets an easy new gap although the stored masks are rated near 1000", () => {
  const rng = mulberry(1);
  const target = learnerTarget(newLearnerRating().r);
  const stored = [mask(950), mask(1000, "trial", 200, 1), mask(1100, "proven", 60, 2)];
  for (let i = 0; i < 500; i++) {
    assert.equal(chooseMask(stored, target, "measure"), null);
    const g = newGap(TEXT, "uk", new Set(), target, null, rng)!;
    assert.ok(maskStart(g.kind, null) <= target + S.newGapAbove, JSON.stringify(g));
    // On a sentence its corpus rates hard, the easiest gap it offers.
    assert.equal(newGap(TEXT, "uk", new Set(), target, 1500, rng)!.kind, "letter");
  }
  // A stronger learner still gets every kind of gap on an ungraded sentence.
  const kinds = new Set(Array.from({ length: 300 }, () => newGap(TEXT, "uk", new Set(), 800, null, rng)!.kind));
  assert.equal(kinds.size, 3);
});

// ---------------------------------------------------------------- simulation

/** A stored mask or a gap to be: what it is rated, and how hard it truly is. */
interface SimMask extends Mask {
  truth: number;
}
interface SimItem {
  id: string;
  difficulty: number | null;
  masks: SimMask[];
}

/** The chance a learner of this true level finds a gap of this true difficulty (the logistic curve ratings use). */
const chance = (level: number, truth: number) => 1 / (1 + 10 ** ((truth - level) / 400));
const gauss = (rng: () => number) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());

/**
 * `known` exercises with two proven masks each, truly spread over [from, to], and `fresh`
 * sentences nobody opened, half of them graded by their corpus. The range starts below 0 by
 * default: one-letter gaps start at 0, so the easier half of them settles under it.
 */
function world(known: number, fresh: number, rng: () => number, from = -300, to = 1500): SimItem[] {
  const items: SimItem[] = [];
  for (let i = 0; i < known; i++) {
    const masks = [0, 1].map((k): SimMask => {
      const truth = from + rng() * (to - from);
      return { ...mask(truth + gauss(rng) * 60, "proven", 80, 100 + k), truth };
    });
    items.push({ id: `known-${i}`, difficulty: null, masks });
  }
  for (let i = 0; i < fresh; i++) items.push({ id: `fresh-${i}`, difficulty: i % 2 ? rng() * 1400 : null, masks: [] });
  return items;
}

interface Played {
  score: 0 | 1;
  aim: "measure" | "calibrate";
  state: "proven" | "trial" | "new";
  start: number;
  r: number;
}

/** Play `rounds` rounds as `LearningService.next` + the browser would serve them. */
function play(level: number, items: SimItem[], rounds: number, rng: () => number): Played[] {
  let rating: Rating = newLearnerRating();
  let outcomes: number[] = [];
  let recent: string[] = [];
  const log: Played[] = [];
  for (let n = 0; n < rounds; n++) {
    const target = learnerTarget(rating.r);
    const aim = roundAim(rating, outcomes, rng);
    const near = (state: "proven" | "trial") => () => {
      const cand = items.flatMap((it) => {
        if (recent.includes(it.id)) return [];
        const m = chooseMask(it.masks.filter((x) => x.state === state), target, state === "proven" ? "measure" : "calibrate");
        return m ? [{ id: it.id, type: "segment", score: m.rating.r, rd: m.rating.rd, it }] : [];
      });
      return cand.length ? (choisir({ x: rating.r, rd: rating.rd, vues: recent }, cand, () => "segment", rng)?.it ?? null) : null;
    };
    const fresh = () => {
      let best: SimItem | null = null;
      let bestAt = Infinity;
      for (const it of items) {
        if (it.masks.length) continue;
        const [lo, hi] = [maskStart("letter", it.difficulty), maskStart("word-minus-first", it.difficulty)];
        const at = Math.max(0, lo - target, target - hi) + rng() * 300;
        if (at < bestAt) [best, bestAt] = [it, at];
      }
      return best;
    };
    const order = aim === "measure" ? [near("proven"), near("trial"), fresh]
      : rng() < S.freshShare ? [fresh, near("trial")] : [near("trial"), fresh];
    let item: SimItem | null = null;
    for (const draw of order) if ((item = draw())) break;
    assert.ok(item, "the simulated corpus ran out");

    let m = chooseMask(item.masks, target, aim);
    const state = m ? (m.state as "proven" | "trial") : "new";
    if (!m) {
      const g = newGap(TEXT, "uk", new Set(item.masks.map((x) => x.id)), target, item.difficulty, rng)!;
      const start = maskStart(g.kind as MaskKind, item.difficulty);
      // The starting difficulty is a guess: the truth lies around it.
      m = { ...mask(start, "trial"), ...g, id: maskId(g), rating: newMaskRating(start), truth: start + gauss(rng) * 150 };
      item.masks.push(m);
    }
    const score = rng() < chance(level, m.truth) ? 1 : 0;
    log.push({ score, aim, state, start: m.rating.r, r: rating.r });
    const round = playRound2(rating, m.rating, score);
    rating = round.learner.after;
    m.rating = round.mask.after;
    m.plays++;
    m.state = nextState(m);
    outcomes = [...outcomes, score].slice(-S.successWindow);
    recent = [...recent.filter((k) => k !== item!.id), item.id].slice(-S.recentWindow);
  }
  return log;
}

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

test("simulation: from 200, success settles at 70 to 80 % for learners of several true levels", (t) => {
  const RUNS = 40;
  const ROUNDS = 200;
  // Rounds before success stays in the band: the farther the true level is from 200, the longer
  // the climb. The limits hold the measured figures (in the docs) with a small margin.
  for (const [level, limit] of [[200, 10], [500, 20], [900, 60], [1300, 120]] as const) {
    const logs = Array.from({ length: RUNS }, (_, i) => {
      const rng = mulberry(level * 1000 + i);
      return play(level, world(400, 200, rng), ROUNDS, rng);
    });
    // Success of the whole cohort, by block of 10 rounds.
    const blocks = Array.from({ length: ROUNDS / 10 }, (_, b) => mean(logs.flatMap((l) => l.slice(b * 10, b * 10 + 10).map((p) => p.score))));
    // Settled: the first block from which the mean of every following 50 rounds is in the band.
    const ok = blocks.map((_, b) => {
      const w = mean(blocks.slice(b, b + 5));
      return b + 5 > blocks.length || (w >= 0.7 && w <= 0.8);
    });
    const from = ok.lastIndexOf(false) + 1;
    const late = mean(logs.flatMap((l) => l.slice(100).map((p) => p.score)));
    const rating = mean(logs.map((l) => mean(l.slice(100).map((p) => p.r))));
    const calib = logs.flatMap((l) => l.slice(100)).filter((p) => p.aim === "calibrate").length / (RUNS * (ROUNDS - 100));
    t.diagnostic(
      `true level ${level}: success ${blocks.slice(0, 6).map((x) => Math.round(x * 100)).join(" ")} % per 10 rounds, ` +
      `in the band from round ${from * 10 + 1}, ${(late * 100).toFixed(1)} % after round 100 (mean rating ${Math.round(rating)}, ${Math.round(calib * 100)} % calibrating)`,
    );
    assert.ok(late >= 0.7 && late <= 0.8, `level ${level}: ${late}`);
    assert.ok(from * 10 <= limit, `level ${level}: settled only from round ${from * 10 + 1}`);
    assert.ok(Math.abs(rating - level) < 100, `level ${level}: rated ${rating}`);
    assert.ok(calib > 0.1, "a settled learner is offered new masks");
    // Before settling, new masks are not what measures them.
    assert.ok(logs.every((l) => l.slice(0, S.successWindow).every((p) => p.aim === "measure")));
  }
});

test("simulation: a beginner in a language whose known masks all sit near 1000 meets easy gaps", (t) => {
  const logs = Array.from({ length: 40 }, (_, i) => {
    const rng = mulberry(77_000 + i);
    return play(200, world(100, 400, rng, 900, 1150), 100, rng);
  });
  const first = logs.flatMap((l) => l.slice(0, 20));
  const success = mean(logs.flatMap((l) => l.map((p) => p.score)));
  t.diagnostic(`success ${(success * 100).toFixed(1)} % over 100 rounds; hardest gap served in the first 20: ${Math.round(Math.max(...first.map((p) => p.start)))}`);
  assert.ok(first.every((p) => p.start < 600), "no gap near 1000 is served");
  assert.ok(success >= 0.7 && success <= 0.8, `${success}`);
});

test("an exercise's mean ignores failed masks after a calibrating round", () => {
  assert.equal(summarize([mask(0), mask(900, "failed")]).rating, 0);
});
