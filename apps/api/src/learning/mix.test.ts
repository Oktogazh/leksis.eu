// What a round is worth, and how much levels waver, once most masks are new (ADR-0022, amendments of 2026-12-23, "level rules" and
// "choosing the sentence", and ADR-0028). The figures of the docs come from:
//   cd apps/api && SIM_RUNS=60 node --import tsx --test src/learning/mix.test.ts

import { test } from "node:test";
import assert from "node:assert/strict";
import { GLICKO2, newMaskRating, playRound2 } from "@leksis/glicko";
import { LEARNING_SETTINGS as S, type Rating } from "@leksis/types";
import { above, FOUND, freshSentence, knownSentence, mean, mulberry, newPlayer, play as playRounds, votedDifficulty, type Player, type Round } from "./simulation";

const RUNS = Number(process.env.SIM_RUNS ?? 20);
const LEVELS = [200, 500, 900, 1300];

interface World {
  sentences: number;
  /** Sentences that already hold two well-known masks, of true difficulty -300 to 1500. */
  known?: number;
  /** Sentence difficulties from 0 to 1500, given by the corpus; otherwise none is graded. */
  graded: boolean;
  /** Rated by voters instead, less exactly. */
  voted?: boolean;
  /** The share of the misses found with the translation; 0 without translations. */
  found?: number;
}

/** Players of these true levels, taking turns in one world. */
async function play(levels: number[], w: World, rounds: number, seed: number): Promise<Player[]> {
  const rng = mulberry(seed);
  const world = Array.from({ length: w.sentences }, (_, i) => {
    const difficulty = w.graded ? rng() * 1500 : null;
    if (w.voted) return freshSentence(i, votedDifficulty(difficulty!, rng), difficulty!);
    return i < (w.known ?? 0) ? knownSentence(i, difficulty, rng) : freshSentence(i, difficulty);
  });
  const players = levels.map((level) => newPlayer(level));
  await playRounds(players, world, rounds, rng, { found: w.found });
  return players;
}

const WORLDS: [string, World, number[][]][] = [
  ["alone, no mask yet", { sentences: 600, graded: true }, LEVELS.map((l) => [l])],
  ["alone, 200 known masks", { sentences: 600, known: 100, graded: true }, LEVELS.map((l) => [l])],
  ["alone, 800 known masks", { sentences: 600, known: 400, graded: true }, LEVELS.map((l) => [l])],
  ["12 players, no mask yet", { sentences: 600, graded: true }, [[...LEVELS, ...LEVELS, ...LEVELS]]],
  ["alone, rated by voters", { sentences: 600, graded: true, voted: true }, LEVELS.map((l) => [l])],
  ["alone, no translation", { sentences: 600, graded: true, found: 0 }, LEVELS.map((l) => [l])],
  ["alone, rated by voters, no translation", { sentences: 600, graded: true, voted: true, found: 0 }, LEVELS.map((l) => [l])],
];

/** A gap whose difficulty is well measured. */
const isKnown = (r: Round) => r.ratedRd <= 100;
/** The average win and loss of these rounds. */
const worth = (rounds: Round[]) => [1, 0].map((s) => {
  const gains = rounds.filter((r) => r.score === s).map((r) => r.gain);
  return gains.length ? `${s ? "win +" : "loss "}${mean(gains).toFixed(1)}` : "none";
}).join(", ");

for (const [name, world, groups] of WORLDS) {
  test(`simulation: the first try succeeds 60 to 87 % of the time once settled (${name})`, async (t) => {
    const runs = groups.length === 1 ? Math.ceil(RUNS / 5) : RUNS;
    const all: Round[] = [];
    const errors: number[] = [];
    const players: Player[] = [];
    for (const [k, g] of groups.entries()) for (let i = 0; i < runs; i++) players.push(...(await play(g, world, 300, 1000 * k + i)));
    for (const level of LEVELS) {
      const settled = players.filter((p) => p.level === level).flatMap((p) => p.log.slice(100));
      const success = mean(settled.map((r) => Number(r.right)));
      const error = Math.sqrt(mean(settled.map((r) => (r.before - level - above(world.found ?? FOUND)) ** 2)));
      all.push(...settled);
      errors.push(error);
      t.diagnostic(
        `true level ${level}: success ${(success * 100).toFixed(1)} %, ${worth(settled)}, ` +
        `${Math.round((settled.filter((r) => r.fresh).length / settled.length) * 100)} % new masks, usual error ±${Math.round(error)}`,
      );
      assert.ok(success >= 0.6 && success <= 0.87, `level ${level}: ${success}`);
    }
    const known = all.filter(isKnown);
    t.diagnostic(`all levels: ${worth(all)}; on a known gap ${worth(known)}; on a new one ${worth(all.filter((r) => r.fresh))}; usual error ±${Math.round(mean(errors))}`);
    // A world that starts without masks has none well known yet. Easier gaps are worth less: 8 or more before ADR-0028.
    if (world.known) assert.ok(mean(known.filter((r) => r.score === 1).map((r) => r.gain)) >= 4, worth(known));
    // Voters rate the easy sentences too high, and the levels follow.
    assert.ok(mean(errors) < (world.voted ? 140 : 70), `${mean(errors)}`);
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

test("simulation: a fluent player climbs about as fast as before", async (t) => {
  // `before`: the same worlds under v0.36.0 (algorithm 1.2.0 and its own choice of sentences), 120 players each.
  const worlds: [string, World, number[]][] = [
    ["no mask yet", { sentences: 600, graded: true }, [611, 838, 1555, 1948]],
    ["no mask yet, sentences not graded", { sentences: 600, graded: false }, [587, 694, 835, 933]],
    ["800 known masks", { sentences: 600, known: 400, graded: true }, [626, 783, 1197, 1548]],
  ];
  for (const [name, world, before] of worlds) {
    const logs: Player["log"][] = [];
    for (let i = 0; i < 2 * RUNS; i++) logs.push((await play([1800], world, 51, i))[0]!.log);
    const now = [7, 10, 20, 50].map((n) => Math.round(mean(logs.map((l) => l[n]!.before))));
    t.diagnostic(`${name}: ${now.join(", ")} after 7, 10, 20, 50 rounds; before ${before.join(", ")}`);
    // Past their true level, 1800, higher is not better. Gaps no longer all start at the target since ADR-0047: a little slower midway.
    now.forEach((r, i) => assert.ok(r >= 0.8 * Math.min(1800, before[i]!), `${name}: ${now} against ${before}`));
  }
});
