// The levels rules (ADR-0022, amendment of 2026-12-22): who is served what, and a simulation of
// learners of several true levels all starting from the new learner's rating. The simulation
// runs the shipped pure rules (Glicko-2, `choisir`, `roundAim`, `chooseMask`, `chooseGap`); only
// the database draws of `LearningService.next` are replayed over arrays.

import { test } from "node:test";
import assert from "node:assert/strict";
import { choisir, newLearnerRating, newMaskRating, playRound2 } from "@leksis/glicko";
import {
  canCalibrate, chooseGap, chooseMask, gapStart, gapStarts, learnerTarget, LEARNING_SETTINGS as S, newGap, roundAim, wordRuns,
  type Mask, type Rating,
} from "@leksis/types";
import { maskId, nextState, summarize } from "./masks";

const TEXTS = [
  "Le marché ouvre tôt chaque samedi matin", "Nous avons marché longtemps dans la forêt",
  "Elle apprend la musique depuis son enfance", "Il faut fermer les fenêtres avant la pluie",
  "Cette rivière traverse trois petits villages", "On trouve ici des champignons en automne",
];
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
  const masks = [mask(500, "trial", 300, 0), mask(560, "proven", 60, 1), mask(500, "failed", 60, 2)];
  assert.equal(chooseMask(masks, 500, "measure")?.id, masks[1]!.id);
  assert.equal(chooseMask(masks, 500, "calibrate")?.id, masks[0]!.id);
  assert.equal(chooseMask([masks[0]!], 500, "measure")?.id, masks[0]!.id, "no known mask near: the trial one");
  assert.equal(chooseMask([masks[1]!], 500, "calibrate"), null, "a new gap");
  assert.equal(chooseMask(masks, 500 + 2 * S.nearMask, "measure"), null);
});

/** Shares of what `draws` new gaps hide, on French sentences: by number of letters, and at the word's first letter. */
function lengths(target: number, difficulty: number | null, draws = 6000) {
  const rng = mulberry(5);
  const n = [0, 0, 0, 0];
  let first = 0;
  for (let i = 0; i < draws; i++) {
    const text = TEXTS[i % TEXTS.length]!;
    const g = newGap(text, "fr", new Set(), target, difficulty, rng)!;
    n[Math.min(4, g.end - g.start) - 1]!++;
    if (wordRuns(text, "fr").some((w) => w.start === g.start)) first++;
  }
  return { letters: n.map((x) => x / draws), first: first / draws };
}

test("a new gap starts by the share of its word that it hides", () => {
  const start = (from: number, to: number, difficulty: number | null = null) => gapStart("Сьогодні дуже", "uk", { start: from, end: to }, difficulty);
  assert.equal(start(0, 1), 0, "one letter");
  assert.equal(start(9, 11), 133, "two letters of four");
  assert.equal(start(0, 2), 57, "two letters of eight: easier");
  assert.equal(start(1, 8), 343, "all but one of eight");
  assert.equal(start(3, 4, 700), 500, "a graded sentence is the centre");
  assert.equal(start(0, 8), null, "not a gap the rules allow");
  assert.equal(gapStart("私は学生です。", "ja", { start: 2, end: 3 }, null), 0, "one character, in a script without spaces");
});

test("every length and place is drawn at every level; only the odds of the short ones change", (t) => {
  const uniform = lengths(Infinity, null);
  for (const level of [200, 400, 800, 1300]) {
    const { letters, first } = lengths(learnerTarget(level), null);
    t.diagnostic(`level ${level}: ${letters.map((x) => Math.round(x * 100)).join(" / ")} % hide 1 / 2 / 3 / 4+ letters, ${Math.round(first * 100)} % the first letter`);
    assert.ok(letters.every((x) => x > 0.03), `level ${level}: ${letters}`);
    assert.ok(first > 0.25, `level ${level}: ${first}`);
    assert.ok(letters[0]! >= uniform.letters[0]! - 0.02, "short gaps are favoured, never held back");
    if (level >= 800) assert.deepEqual(letters, uniform.letters, "the bias is gone");
  }
  // A sentence far too hard for the learner still offers every length.
  assert.ok(lengths(learnerTarget(200), 1500).letters.every((x) => x > 0.03));
});

test("a stored letter does not shut out other gaps, except for a learner they would be too easy for", () => {
  const rng = mulberry(3);
  const item = { text: TEXTS[0]!, language: "fr", difficulty: null };
  const share = (level: number) => {
    const target = learnerTarget(level);
    const stored = { ...mask(target, "proven", 60, 4) };
    return Array.from({ length: 1000 }, () => chooseGap(item, [stored], target, "measure", rng)!).filter((x) => "gap" in x).length / 1000;
  };
  assert.ok(Math.abs(share(200) - S.varyLetters) < 0.05, `${share(200)}`);
  assert.equal(share(1300), 0);
  // A script without spaces has only such gaps.
  const ja = { text: "私は学生です。", language: "ja" };
  for (let i = 0; i < 50; i++) assert.ok("mask" in chooseGap(ja, [mask(0)], 0, "measure", rng)!);
});

// ---------------------------------------------------------------- simulation

/** A stored mask or a gap to be: what it is rated, and how hard it truly is. */
interface SimMask extends Mask {
  truth: number;
}
interface SimItem {
  id: string;
  text: string;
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
      return { ...mask(truth + gauss(rng) * 60, "proven", 80, 4 + k), truth };
    });
    items.push({ id: `known-${i}`, text: TEXTS[i % TEXTS.length]!, difficulty: null, masks });
  }
  for (let i = 0; i < fresh; i++) items.push({ id: `fresh-${i}`, text: TEXTS[i % TEXTS.length]!, difficulty: i % 2 ? rng() * 1400 : null, masks: [] });
  return items;
}

interface Played {
  score: 0 | 1;
  aim: "measure" | "calibrate";
  state: "proven" | "trial" | "new";
  start: number;
  r: number;
}

/** Play `rounds` rounds as `LearningService.next` + the browser would serve them. `from`: a learner who has played. */
function play(level: number, items: SimItem[], rounds: number, rng: () => number, from?: { rating: Rating; outcomes: number[] }): Played[] {
  let rating: Rating = from?.rating ?? newLearnerRating();
  let outcomes: number[] = from?.outcomes ?? [];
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
      return cand.length ? (choisir({ x: rating.r, rd: rating.rd, vues: recent }, cand, () => "segment", rng, target)?.it ?? null) : null;
    };
    const fresh = () => {
      let best: SimItem | null = null;
      let bestAt = Infinity;
      for (const it of items) {
        if (it.masks.length) continue;
        const { low, high } = gapStarts(it.difficulty);
        const at = Math.max(0, low - target, target - high) + rng() * 300;
        if (at < bestAt) [best, bestAt] = [it, at];
      }
      return best;
    };
    const order = aim === "measure" ? [near("proven"), near("trial"), fresh]
      : rng() < S.freshShare ? [fresh, near("trial")] : [near("trial"), fresh];
    let item: SimItem | null = null;
    for (const draw of order) if ((item = draw())) break;
    assert.ok(item, "the simulated corpus ran out");

    const chosen = chooseGap({ text: item.text, language: "fr", difficulty: item.difficulty }, item.masks, target, aim, rng);
    assert.ok(chosen);
    let m: SimMask;
    const state = "mask" in chosen ? (chosen.mask.state as "proven" | "trial") : "new";
    if ("mask" in chosen) m = chosen.mask;
    else {
      const g = chosen.gap;
      const start = gapStart(item.text, "fr", g, item.difficulty)!;
      // The starting difficulty is a guess: the truth lies around it.
      m = { ...mask(start, "trial"), ...g, id: maskId(g), rating: newMaskRating(start), truth: start + gauss(rng) * 150 };
      item.masks.push(m);
    }
    const score = rng() < chance(level, m.truth) ? 1 : 0;
    log.push({ score, aim, state, start: m.rating.r, r: rating.r });
    const round = playRound2(rating, m.rating, score, outcomes);
    rating = round.learner.after;
    m.rating = round.mask.after;
    m.plays++;
    m.state = nextState(m);
    outcomes = [...outcomes, score].slice(-S.successWindow);
    recent = [...recent.filter((k) => k !== item!.id), item.id].slice(-S.recentWindow);
  }
  return log;
}

/** Players per case; the figures of the docs and of ADR-0022 come from `SIM_RUNS=200`. */
const RUNS = Number(process.env.SIM_RUNS ?? 20);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

test("simulation: from the start, success settles at 65 to 85 % for learners of several true levels", (t) => {
  const ROUNDS = 200;
  // Rounds before success stays in the band: the farther the true level is from the start, the longer
  // the climb. The limits hold the measured figures with a small margin. The band starts at 65 %,
  // under the 70 aimed at: what it costs a beginner to meet gaps of every length,
  // and ends at 85: a stronger learner now also meets short new gaps.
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
      return b + 5 > blocks.length || (w >= 0.65 && w <= 0.85);
    });
    const from = ok.lastIndexOf(false) + 1;
    const late = mean(logs.flatMap((l) => l.slice(100).map((p) => p.score)));
    const rating = mean(logs.map((l) => mean(l.slice(100).map((p) => p.r))));
    const calib = logs.flatMap((l) => l.slice(100)).filter((p) => p.aim === "calibrate").length / (RUNS * (ROUNDS - 100));
    t.diagnostic(
      `true level ${level}: success ${blocks.slice(0, 6).map((x) => Math.round(x * 100)).join(" ")} % per 10 rounds, ` +
      `in the band from round ${from * 10 + 1}, ${(late * 100).toFixed(1)} % after round 100 (mean rating ${Math.round(rating)}, ${Math.round(calib * 100)} % calibrating)`,
    );
    assert.ok(late >= 0.65 && late <= 0.85, `level ${level}: ${late}`);
    assert.ok(from * 10 <= limit, `level ${level}: settled only from round ${from * 10 + 1}`);
    assert.ok(Math.abs(rating - level) < 100, `level ${level}: rated ${rating}`);
    assert.ok(calib > 0.1, "a settled learner is offered new masks");
    // Before settling, new masks are not what measures them.
    assert.ok(logs.every((l) => l.slice(0, S.successWindow).every((p) => p.aim === "measure")));
  }
});

test("simulation: a beginner in a language whose known masks all sit near 1000 meets easy gaps", (t) => {
  const logs = Array.from({ length: RUNS }, (_, i) => {
    const rng = mulberry(77_000 + i);
    return play(200, world(100, 400, rng, 900, 1150), 100, rng);
  });
  const first = logs.flatMap((l) => l.slice(0, 20));
  const success = mean(logs.flatMap((l) => l.map((p) => p.score)));
  t.diagnostic(`success ${(success * 100).toFixed(1)} % over 100 rounds; hardest gap served in the first 20: ${Math.round(Math.max(...first.map((p) => p.start)))}`);
  assert.ok(first.every((p) => p.start < 800), "no gap near 1000 is served");
  assert.ok(success >= 0.65 && success <= 0.8, `${success}`);
});

/** Mean and 5th to 95th centile of the players' levels before round `n`. */
function levelsAt(logs: Played[][], n: number): { mean: number; low: number; high: number } {
  const v = logs.map((l) => l[n]!.r).sort((a, b) => a - b);
  return { mean: mean(v), low: v[Math.floor(v.length * 0.05)]!, high: v[Math.floor(v.length * 0.95)]! };
}

test("simulation: a language nobody has played (French on FLORES)", (t) => {
  const at: Record<number, Record<number, number>> = {};
  for (const level of [200, 500, 900, 1300, 1800]) {
    const sentences = (): SimItem[] => Array.from({ length: 600 }, (_, i) => ({ id: `fresh-${i}`, text: TEXTS[i % TEXTS.length]!, difficulty: null, masks: [] }));
    const worlds: SimItem[][] = [];
    const logs = Array.from({ length: RUNS }, (_, i) => {
      worlds.push(sentences());
      return play(level, worlds[i]!, 200, mulberry(level * 1000 + i));
    });
    const success = (a: number, b: number) => mean(logs.flatMap((l) => l.slice(a, b).map((p) => p.score)));
    const played = worlds.flatMap((w) => w.flatMap((it) => it.masks)).filter((m) => m.plays > 0);
    const bias = mean(played.map((m) => m.rating.r - m.truth));
    at[level] = Object.fromEntries([7, 10, 50, 199].map((n) => [n, levelsAt(logs, n).mean]));
    t.diagnostic(
      `true level ${level}: level after 7, 10, 20, 50, 199 rounds ${[7, 10, 20, 50, 199].map((n) => { const x = levelsAt(logs, n); return `${Math.round(x.mean)} (${Math.round(x.low)} to ${Math.round(x.high)})`; }).join(", ")}; ` +
      `success ${[[0, 10], [10, 20], [20, 50], [50, 200]].map(([a, b]) => Math.round(success(a!, b!) * 100)).join(" ")} %; gaps rated ${Math.round(bias)} from their true difficulty`,
    );
    assert.ok(Math.abs(bias) < 40, `level ${level}: the gaps are dragged by ${bias}`);
    if (level === 200) assert.ok(success(0, 10) >= 0.6 && success(0, 200) >= 0.65, "a beginner keeps succeeding");
  }
  assert.ok(Math.abs(at[200]![199]! - 200) < 60, "no inflation: a beginner's level stays theirs");
  assert.ok(at[1800]![7]! > 500 && at[1800]![10]! > 600, "a fluent player gets every gap the corpus has within ten rounds");
  assert.ok(at[1800]![199]! < 1050 && at[1800]![199]! - at[1800]![50]! < 100, "and levels off, for want of harder gaps");
});

test("simulation: a fluent player among proven gaps, and one who starts again from 270", (t) => {
  const run = (from?: { rating: Rating; outcomes: number[] }) => Array.from({ length: RUNS }, (_, i) => {
    const rng = mulberry(1_800_000 + i);
    return play(1800, world(400, 200, rng), 60, rng, from);
  });
  for (const [who, from, least] of [["a new account", undefined, 700], ["Alan's level", { rating: { r: 270, rd: 320, vol: 0.06 }, outcomes: wins(7, 7) }, 900]] as const) {
    const logs = run(from);
    t.diagnostic(`${who}: ${[3, 7, 10, 20, 50].map((n) => Math.round(levelsAt(logs, n).mean)).join(", ")} after 3, 7, 10, 20, 50 rounds`);
    assert.ok(levelsAt(logs, 10).mean > least);
  }
});

test("an exercise's mean ignores failed masks after a calibrating round", () => {
  assert.equal(summarize([mask(0), mask(900, "failed")]).rating, 0);
});
