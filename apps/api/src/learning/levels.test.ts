// The levels rules (ADR-0022, amendments of 2026-12-22 and 23): where a new gap starts, which gaps a level
// is given, and simulations of learners of several true levels all starting from the new learner's
// rating (`simulation.ts`). The figures of the docs come from `SIM_RUNS=200`.

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGap, gapsByWord, gapStart, inRange, learnerTarget, LEARNING_SETTINGS as S, pickGap, wordRuns } from "@leksis/types";
import { above, freshSentence, knownSentence, mean, mulberry, newPlayer, play, TEXTS, type Player, type Round, type SimSentence } from "./simulation";

const RUNS = Number(process.env.SIM_RUNS ?? 12);

test("a new gap starts by the share of its word that it hides", () => {
  const start = (from: number, to: number, difficulty: number | null = null) => gapStart("Сьогодні дуже", "uk", { start: from, end: to }, difficulty);
  assert.equal(start(0, 1), 0, "one letter");
  assert.equal(start(9, 11), 133, "two letters of four");
  assert.equal(start(0, 2), 57, "two letters of eight: easier");
  assert.equal(start(1, 8), 343, "all but one of eight");
  assert.equal(start(3, 4, 700), 500, "a rated sentence is the centre");
  assert.equal(start(0, 8), null, "not a gap the rules allow");
  assert.equal(gapStart("私は学生です。", "ja", { start: 2, end: 3 }, null), 0, "one character, in a script without spaces");
});

test("the fewer letters a gap hides, the likelier it is", () => {
  const rng = mulberry(11);
  const words = gapsByWord("maison", "fr");
  const n = [0, 0, 0, 0, 0];
  for (let i = 0; i < 20_000; i++) n[pickGap(words, rng)!.hidden - 1]!++;
  // 1/n of 1 + 1/2 + 1/3 + 1/4 + 1/5.
  n.forEach((x, i) => assert.ok(Math.abs(x / 20_000 - 1 / (i + 1) / 2.2833) < 0.015, `${n}`));
});

test("the gaps a level is given: longer ones as it rises, and first letters at every level", (t) => {
  for (const [level, most] of [[200, 1], [300, 1], [400, 2], [500, 3], [600, 4], [700, 4]] as const) {
    const rng = mulberry(5);
    const n = [0, 0, 0, 0];
    let [first, within] = [0, 0];
    for (let i = 0; i < 6000; i++) {
      const text = TEXTS[i % TEXTS.length]!;
      const pick = chooseGap({ text, language: "fr" }, [], learnerTarget(level), [], rng)!;
      assert.ok("gap" in pick);
      n[Math.min(4, pick.gap.end - pick.gap.start) - 1]!++;
      if (wordRuns(text, "fr").some((w) => w.start === pick.gap.start)) first++;
      if (pick.far <= S.nearMask) within++;
    }
    const share = n.map((x) => Math.round((x / 6000) * 100));
    t.diagnostic(`level ${level}: ${share.join(" / ")} % hide 1 / 2 / 3 / 4+ letters, ${Math.round((first / 6000) * 100)} % the first letter, ${Math.round((within / 6000) * 100)} % in the range`);
    assert.equal(n.indexOf(Math.max(...n)) + 1, most, `level ${level}: ${share}`);
    assert.ok(first / 6000 > 0.2, `level ${level}: ${first}`);
  }
});

// ---------------------------------------------------------------- simulation

/** `known` sentences with two proven masks each, and `fresh` ones nobody opened, half of them graded by their corpus. */
const world = (known: number, fresh: number, rng: () => number, from?: number, to?: number): SimSentence[] => [
  ...Array.from({ length: known }, (_, i) => knownSentence(i, null, rng, from, to)),
  ...Array.from({ length: fresh }, (_, i) => freshSentence(i, i % 2 ? rng() * 1400 : null)),
];

/** One player alone in each world. */
async function alone(level: number, rounds: number, seed: number, make: (rng: () => number) => SimSentence[], from?: Partial<Player>) {
  const logs: Round[][] = [];
  const worlds: SimSentence[][] = [];
  for (let i = 0; i < RUNS; i++) {
    const rng = mulberry(seed + i);
    const [w, p] = [make(rng), newPlayer(level, from)];
    await play([p], w, rounds, rng);
    worlds.push(w);
    logs.push(p.log);
  }
  return { logs, worlds };
}

test("simulation: from the start, success settles at 65 to 85 % for learners of several true levels", async (t) => {
  const ROUNDS = 200;
  // Rounds before success stays in the band: the farther the true level is from the start, the longer the climb.
  for (const [level, limit] of [[200, 30], [500, 20], [900, 60], [1300, 120]] as const) {
    const { logs } = await alone(level, ROUNDS, level * 1000, (rng) => world(400, 200, rng));
    // Success of the whole cohort, by block of 10 rounds.
    const blocks = Array.from({ length: ROUNDS / 10 }, (_, b) => mean(logs.flatMap((l) => l.slice(b * 10, b * 10 + 10).map((p) => Number(p.right)))));
    // Settled: the first block from which the mean of every following 50 rounds is in the band.
    const ok = blocks.map((_, b) => {
      const w = mean(blocks.slice(b, b + 5));
      return b + 5 > blocks.length || (w >= 0.65 && w <= 0.85);
    });
    const from = ok.lastIndexOf(false) + 1;
    const settled = logs.flatMap((l) => l.slice(100));
    const late = mean(settled.map((p) => Number(p.right)));
    const rating = mean(settled.map((p) => p.before));
    const near = settled.filter((p) => inRange(p.rated, learnerTarget(p.before))).length / settled.length;
    t.diagnostic(
      `true level ${level}: success ${blocks.slice(0, 6).map((x) => Math.round(x * 100)).join(" ")} % per 10 rounds, ` +
      `in the band from round ${from * 10 + 1}, ${(late * 100).toFixed(1)} % after round 100 (mean rating ${Math.round(rating)}, ` +
      `${Math.round(mean(settled.map((p) => (p.fresh ? 100 : 0))))} % new gaps, ${Math.round(near * 100)} % in the range)`,
    );
    assert.ok(late >= 0.65 && late <= 0.85, `level ${level}: ${late}`);
    assert.ok(from * 10 <= limit, `level ${level}: settled only from round ${from * 10 + 1}`);
    assert.ok(Math.abs(rating - level - above()) < 100, `level ${level}: rated ${rating}`);
    // Few sentences of this world are hard enough for the higher levels; the closest gap is given then.
    assert.ok(near > (level > 500 ? 0.6 : 0.9), `level ${level}: ${near} in the range`);
  }
});

test("simulation: a beginner in a language whose known masks all sit near 1000 meets easy gaps", async (t) => {
  const { logs } = await alone(200, 100, 77_000, (rng) => world(100, 400, rng, 900, 1150));
  const first = logs.flatMap((l) => l.slice(0, 20));
  const success = mean(logs.flatMap((l) => l.map((p) => Number(p.right))));
  t.diagnostic(`success ${(success * 100).toFixed(1)} % over 100 rounds; hardest gap served in the first 20: ${Math.round(Math.max(...first.map((p) => p.rated)))}`);
  assert.ok(first.every((p) => p.rated < 800), "no gap near 1000 is served");
  // While the level is being found, the first try succeeds less often: ADR-0028, and a little less since half wins, ADR-0034.
  const late = mean(logs.flatMap((l) => l.slice(50).map((p) => Number(p.right))));
  t.diagnostic(`${(late * 100).toFixed(1)} % after round 50`);
  assert.ok(success >= 0.6 && late >= 0.62 && late <= 0.85, `${success}, ${late}`);
});

/** Mean and 5th to 95th centile of the players' levels before round `n`. */
function levelsAt(logs: Round[][], n: number): { mean: number; low: number; high: number } {
  const v = logs.map((l) => l[n]!.before).sort((a, b) => a - b);
  return { mean: mean(v), low: v[Math.floor(v.length * 0.05)]!, high: v[Math.floor(v.length * 0.95)]! };
}

test("simulation: a language nobody has played (French on FLORES)", async (t) => {
  const at: Record<number, Record<number, number>> = {};
  for (const level of [200, 500, 900, 1300, 1800]) {
    const { logs, worlds } = await alone(level, 200, level * 1000, () => Array.from({ length: 600 }, (_, i) => freshSentence(i, null)));
    const success = (a: number, b: number) => mean(logs.flatMap((l) => l.slice(a, b).map((p) => Number(p.right))));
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
  assert.ok(Math.abs(at[200]![199]! - 200 - above()) < 60, "no inflation beyond that of the misses that cost nothing");
  assert.ok(at[1800]![7]! > 500 && at[1800]![10]! > 600, "a fluent player gets every gap the corpus has within ten rounds");
  assert.ok(at[1800]![199]! < 1100 && at[1800]![199]! - at[1800]![50]! < 100, "and levels off, for want of harder gaps");
});

test("simulation: a fluent player among proven gaps, and one who starts again from 270", async (t) => {
  for (const [who, from, least] of [["a new account", undefined, 700], ["Alan's level", { rating: { r: 270, rd: 320, vol: 0.06 }, outcomes: Array<number>(7).fill(1) }, 900]] as const) {
    const { logs } = await alone(1800, 60, 1_800_000, (rng) => world(400, 200, rng), from);
    t.diagnostic(`${who}: ${[3, 7, 10, 20, 50].map((n) => Math.round(levelsAt(logs, n).mean)).join(", ")} after 3, 7, 10, 20, 50 rounds`);
    assert.ok(levelsAt(logs, 10).mean > least);
  }
});
