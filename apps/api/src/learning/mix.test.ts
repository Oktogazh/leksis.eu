// What a round is worth once most masks are new (ADR-0022, amendment of 2026-12-23, "level rules").
//
// `serve` below is a model of the sentence choice ordered on 23 December and not built yet (item D2 of
// docs/plan/night/QUEUE-2026-12-23.md). Whoever builds it: put the real rules in its place, and run
//   cd apps/api && SIM_RUNS=60 node --import tsx --test src/learning/mix.test.ts
// The ratings, the starts and the gaps allowed are the shipped code. The figures of the docs come from there.

import { test } from "node:test";
import assert from "node:assert/strict";
import { GLICKO2, newLearnerRating, newMaskRating, playRound2 } from "@leksis/glicko";
import { checkGap, gapStart, learnerTarget, LEARNING_SETTINGS as S, targetSuccess, type Rating } from "@leksis/types";

const RUNS = Number(process.env.SIM_RUNS ?? 20);
const LEVELS = [200, 500, 900, 1300];
const TEXTS = [
  "Le marché ouvre tôt chaque samedi matin", "Nous avons marché longtemps dans la forêt",
  "Elle apprend la musique depuis son enfance", "Il faut fermer les fenêtres avant la pluie",
  "Cette rivière traverse trois petits villages", "On trouve ici des champignons en automne",
];
/** Every gap the rules allow in each text, with its start in a sentence of difficulty 0. */
const GAPS = TEXTS.map((text) => {
  const all: { id: string; start: number }[] = [];
  for (let start = 0; start < text.length; start++) {
    for (let end = start + 1; end <= text.length; end++) {
      if (checkGap(text, "fr", start, end).ok) all.push({ id: `${start}-${end}`, start: gapStart(text, "fr", { start, end }, 0)! });
    }
  }
  return all;
});

interface SimMask { id: string; rating: Rating; truth: number; plays: number }
interface Sentence { id: number; difficulty: number; masks: SimMask[] }
interface Player { level: number; rating: Rating; outcomes: number[]; recent: number[]; log: Round[] }
interface Round { score: 0 | 1; before: number; gain: number; fresh: boolean }
interface World {
  sentences: number;
  /** Sentences that already hold two well-known masks, of true difficulty -300 to 1500. */
  known?: number;
  /** Sentence difficulties from 0 to 1500, given by the corpus; otherwise none is graded. */
  graded: boolean;
}

/** A small seeded generator, so the simulation gives the same figures on every run. */
function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const gauss = (rng: () => number) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * The order of 23 December. A relevant mask is within `nearMask` of the target, on a sentence not given
 * lately; the most played first. With none, a new gap in that range: on a random sentence without a
 * mask, else on one of those with the fewest. A sentence that has no gap in the range is passed over:
 * taken at random whatever its difficulty, new gaps leave a level of 200 at 49 % of success. With
 * nothing in range at all, the closest mask or gap. (No mask is ever rejected here.)
 */
function serve(world: Sentence[], p: Player, rng: () => number): { sentence: Sentence; mask: SimMask; fresh: boolean } {
  const target = learnerTarget(p.rating.r);
  const open = world.filter((s) => !p.recent.includes(s.id));
  const shift = Math.floor(rng() * open.length);
  let known: { sentence: Sentence; mask: SimMask } | null = null;
  let far = Infinity;
  let closest: { sentence: Sentence; mask?: SimMask; gap?: { id: string; start: number } } | null = null;
  for (let i = 0; i < open.length; i++) {
    const sentence = open[(i + shift) % open.length]!;
    for (const mask of sentence.masks) {
      const d = Math.abs(mask.rating.r - target);
      if (d <= S.nearMask && (!known || mask.plays > known.mask.plays)) known = { sentence, mask };
      if (d < far) [far, closest] = [d, { sentence, mask }];
    }
  }
  if (known) return { ...known, fresh: false };

  const free = (s: Sentence) => GAPS[s.id % GAPS.length]!.filter((g) => !s.masks.some((m) => m.id === g.id));
  const inRange = (s: Sentence) => free(s).filter((g) => Math.abs(g.start + s.difficulty - target) <= S.nearMask);
  const able = open.filter((s) => inRange(s).length > 0);
  const fewest = Math.min(...able.map((s) => s.masks.length));
  const pool = able.filter((s) => s.masks.length === fewest);
  let sentence = pool[Math.floor(rng() * pool.length)];
  let gap: { id: string; start: number } | undefined;
  if (sentence) {
    const gaps = inRange(sentence);
    gap = gaps[Math.floor(rng() * gaps.length)]!;
  } else {
    for (const s of open) for (const g of free(s)) {
      const d = Math.abs(g.start + s.difficulty - target);
      if (d < far) [far, closest] = [d, { sentence: s, gap: g }];
    }
    if (closest!.mask) return { sentence: closest!.sentence, mask: closest!.mask, fresh: false };
    ({ sentence, gap } = closest!);
  }
  const start = gap!.start + sentence!.difficulty;
  // The start is a guess: the truth lies around it.
  const mask: SimMask = { id: gap!.id, rating: newMaskRating(start), truth: start + gauss(rng) * 150, plays: 0 };
  sentence!.masks.push(mask);
  return { sentence: sentence!, mask, fresh: true };
}

/** Players of these true levels, taking turns in one world. */
function play(levels: number[], w: World, rounds: number, seed: number): Player[] {
  const rng = mulberry(seed);
  const world = Array.from({ length: w.sentences }, (_, id): Sentence => ({
    id, difficulty: w.graded ? rng() * 1500 : S.ungraded,
    masks: id >= (w.known ?? 0) ? [] : [0, 1].map((k) => {
      const truth = -300 + rng() * 1800;
      return { id: `known-${k}`, rating: { r: truth + gauss(rng) * 60, rd: 80, vol: 0.06 }, truth, plays: 10 };
    }),
  }));
  const players = levels.map((level): Player => ({ level, rating: newLearnerRating(), outcomes: [], recent: [], log: [] }));
  const window = Math.min(S.recentWindow, w.sentences >> 1);
  for (let n = 0; n < rounds; n++) for (const p of players) {
    const { sentence, mask, fresh } = serve(world, p, rng);
    const score = rng() < 1 / (1 + 10 ** ((mask.truth - p.level) / 400)) ? 1 : 0;
    const round = playRound2(p.rating, mask.rating, score, p.outcomes);
    p.log.push({ score, before: p.rating.r, gain: round.learner.after.r - p.rating.r, fresh });
    p.rating = round.learner.after;
    mask.rating = round.mask.after;
    mask.plays++;
    p.outcomes = [...p.outcomes, score].slice(-S.successWindow);
    p.recent = [...p.recent.filter((x) => x !== sentence.id), sentence.id].slice(-window);
  }
  return players;
}

const WORLDS: [string, World, number[][]][] = [
  ["alone, no mask yet", { sentences: 600, graded: true }, LEVELS.map((l) => [l])],
  ["alone, 200 known masks", { sentences: 600, known: 100, graded: true }, LEVELS.map((l) => [l])],
  ["alone, 800 known masks", { sentences: 600, known: 400, graded: true }, LEVELS.map((l) => [l])],
  ["12 players, no mask yet", { sentences: 600, graded: true }, [[...LEVELS, ...LEVELS, ...LEVELS]]],
];

for (const [name, world, groups] of WORLDS) {
  test(`simulation: a settled win is worth 8 or more, and success stays near 76 % (${name})`, (t) => {
    const runs = groups.length === 1 ? Math.ceil(RUNS / 5) : RUNS;
    const wins: number[] = [];
    const players = groups.flatMap((g, k) => Array.from({ length: runs }, (_, i) => play(g, world, 300, 1000 * k + i)).flat());
    for (const level of LEVELS) {
      const settled = players.filter((p) => p.level === level).flatMap((p) => p.log.slice(100));
      const won = settled.filter((r) => r.score === 1).map((r) => r.gain);
      const success = won.length / settled.length;
      const error = Math.sqrt(mean(settled.map((r) => (r.before - level) ** 2)));
      wins.push(...won);
      t.diagnostic(
        `true level ${level}: success ${(success * 100).toFixed(1)} %, win +${mean(won).toFixed(1)}, ` +
        `loss ${mean(settled.filter((r) => r.score === 0).map((r) => r.gain)).toFixed(1)}, ` +
        `${Math.round((settled.filter((r) => r.fresh).length / settled.length) * 100)} % new masks, usual error ±${Math.round(error)}`,
      );
      assert.ok(Math.abs(success - targetSuccess()) < 0.06, `level ${level}: ${success}`);
    }
    t.diagnostic(`all levels: win +${mean(wins).toFixed(1)}`);
    assert.ok(mean(wins) >= 8, `${mean(wins)}`);
  });
}

test("one bad mask costs a settled player less than a known one, and leaves their range at once", (t) => {
  const learner: Rating = { r: 700, rd: GLICKO2.rdMinLearner, vol: 0.06 };
  const target = learner.r - S.targetOffset;
  const lose = (mask: Rating) => playRound2(learner, mask, 0, [1, 1, 1, 1]);
  const [bad, known] = [lose(newMaskRating(target)), lose({ r: target, rd: 60, vol: 0.06 })];
  const cost = (r: typeof bad) => learner.r - r.learner.after.r;
  t.diagnostic(`a new mask -${cost(bad).toFixed(1)}, a known one -${cost(known).toFixed(1)}; the new one goes from ${target} to ${Math.round(bad.mask.after.r)}`);
  assert.ok(cost(bad) < 0.8 * cost(known));
  assert.ok(bad.mask.after.r > target + 2 * S.nearMask);
});

test("simulation: a fluent player climbs at least as fast as before", (t) => {
  // `before`: the same worlds under v0.36.0 (algorithm 1.2.0 and its own choice of sentences), 120 players each.
  const worlds: [string, World, number[]][] = [
    ["no mask yet", { sentences: 600, graded: true }, [611, 838, 1555, 1948]],
    ["no mask yet, sentences not graded", { sentences: 600, graded: false }, [587, 694, 835, 933]],
    ["800 known masks", { sentences: 600, known: 400, graded: true }, [626, 783, 1197, 1548]],
  ];
  for (const [name, world, before] of worlds) {
    const logs = Array.from({ length: 2 * RUNS }, (_, i) => play([1800], world, 51, i)[0]!.log);
    const now = [7, 10, 20, 50].map((n) => Math.round(mean(logs.map((l) => l[n]!.before))));
    t.diagnostic(`${name}: ${now.join(", ")} after 7, 10, 20, 50 rounds; before ${before.join(", ")}`);
    // Past their true level, 1800, higher is not better.
    now.forEach((r, i) => assert.ok(r >= Math.min(1800, before[i]!), `${name}: ${now} against ${before}`));
  }
});
