import { test } from "node:test";
import assert from "node:assert/strict";
import {
  period2, update2, playRound, playRound2, certainty, learnerWeight, seenRd, expected2, rdAfterAbsence2, newLearnerRating, newMaskRating, GLICKO2, GLICKO2_VERSION,
} from "../src/index.js";

const near = (a: number, b: number, tol: number, msg?: string) =>
  assert.ok(Math.abs(a - b) <= tol, `${msg ?? ""} expected ${b} ± ${tol}, got ${a}`);

test("Glickman's worked example (2013): 1500/200/0.06 against three opponents", () => {
  const p = period2({ r: 1500, rd: 200, vol: 0.06 }, [
    { opponent: { r: 1400, rd: 30, vol: 0.06 }, score: 1 },
    { opponent: { r: 1550, rd: 100, vol: 0.06 }, score: 0 },
    { opponent: { r: 1700, rd: 300, vol: 0.06 }, score: 0 },
  ]);
  near(p.r, 1464.06, 0.01, "r");
  near(p.rd, 151.52, 0.01, "rd");
  near(p.vol, 0.05999, 0.00001, "vol");
});

test("no games: only the RD grows", () => {
  const p = period2({ r: 1500, rd: 200, vol: 0.06 }, []);
  assert.equal(p.r, 1500);
  assert.ok(p.rd > 200);
});

test("certainty: min on a brand-new mask, 1 on a calibrated one, monotonic", () => {
  near(certainty(GLICKO2.rdMax), GLICKO2.certaintyMin, 1e-12);
  assert.equal(certainty(GLICKO2.rdCertain), 1);
  assert.equal(certainty(GLICKO2.rdMinMask), 1);
  assert.ok(certainty(300) < certainty(200));
});

test("weight 1 is plain Glicko-2", () => {
  const me = { r: 1200, rd: 150, vol: 0.06 };
  const opp = { r: 1100, rd: 60, vol: 0.06 };
  const plain = period2(me, [{ opponent: opp, score: 0 }]);
  const u = update2(me, opp, 0, { weight: 1, rdMin: 0 });
  near(u.after.r, plain.r, 1e-9);
  near(u.after.rd, plain.rd, 1e-9);
  near(u.after.vol, plain.vol, 1e-12);
});

test("a miss on an uncertain mask costs the learner less than on a certain one", () => {
  const learner = { r: 1200, rd: 100, vol: 0.06 };
  const uncertain = playRound2(learner, { r: 1000, rd: 340, vol: 0.06 }, 0);
  const certain = playRound2(learner, { r: 1000, rd: 60, vol: 0.06 }, 0);
  const lossU = learner.r - uncertain.learner.after.r;
  const lossC = learner.r - certain.learner.after.r;
  assert.ok(lossU > 0 && lossC > 0);
  assert.ok(lossU < 0.8 * lossC, `uncertain ${lossU} vs certain ${lossC}`);
  assert.ok(uncertain.learner.weight < 0.85);
  assert.equal(certain.learner.weight, 1);
});

test("the mask's update is not weighted", () => {
  const learner = { r: 1200, rd: 100, vol: 0.06 };
  const mask = { r: 1000, rd: 340, vol: 0.06 };
  const round = playRound2(learner, mask, 0);
  assert.equal(round.mask.weight, 1);
  const plain = period2(mask, [{ opponent: learner, score: 1 }]);
  near(round.mask.after.r, plain.r, 1e-9);
  assert.ok(round.mask.after.r > mask.r, "a mask the learner missed gets harder");
  assert.equal(round.version, GLICKO2_VERSION);
});

test("a learner's rating never drops below 0", () => {
  let learner = { r: 20, rd: 300, vol: 0.06 };
  for (let i = 0; i < 20; i++) learner = playRound2(learner, { r: 30, rd: 50, vol: 0.06 }, 0).learner.after;
  assert.equal(learner.r, 0);
});

test("RD stays within [rdMin, rdMax]", () => {
  let learner = newLearnerRating();
  const mask = { r: 1000, rd: 40, vol: 0.06 };
  for (let i = 0; i < 500; i++) learner = playRound2(learner, mask, i % 2 ? 1 : 0).learner.after;
  assert.ok(learner.rd >= GLICKO2.rdMinLearner && learner.rd <= GLICKO2.rdMax);
});

test("a win raises the learner, a half point against an equal changes little", () => {
  const l = { r: 1000, rd: 100, vol: 0.06 };
  const m = { r: 1000, rd: 60, vol: 0.06 };
  assert.ok(playRound2(l, m, 1).learner.after.r > 1000);
  near(playRound2(l, m, 0.5).learner.after.r, 1000, 1e-6);
  near(expected2(1000, 1000, 60), 0.5, 1e-12);
});

const wins = (n: number) => Array<number>(n).fill(1);

test("right answers in a row carry an uncertain learner far, even on masks nobody has played", () => {
  let learner = newLearnerRating();
  const levels = Array.from({ length: 10 }, (_, i) => (learner = playRound2(learner, newMaskRating(100), 1, wins(i)).learner.after).r);
  assert.ok(levels[0]! < GLICKO2.learnerRating + 50, `one lucky win: ${levels[0]}`);
  assert.ok(levels[6]! > GLICKO2.learnerRating + 300, `seven: ${levels[6]}`);
  assert.ok(learner.rd > 250, "the level stays uncertain as long as nothing shows where it stops");
  // Alan, 2026-12-23: 7 wins under 1.1.0, then this version.
  const alan = playRound2({ r: 270, rd: 320, vol: 0.06 }, newMaskRating(100), 1, wins(7)).learner.after;
  assert.ok(alan.r > 350, `${alan.r}`);
});

test("one miss on an unknown mask costs little, several of the last five cost much", () => {
  const cost = (recent: number[]) => 400 - playRound2({ r: 400, rd: 300, vol: 0.06 }, newMaskRating(200), 0, recent).learner.after.r;
  assert.ok(cost([]) < 40 && cost([1, 1, 1, 1]) < 40, `${cost([])}`);
  assert.ok(cost([0, 1]) > 3 * cost([1, 1]) && cost([0, 1, 0]) > cost([0, 1]));
});

test("a settled learner's rounds weigh the mask's certainty alone, whatever the last answers", () => {
  const settled = { r: 600, rd: 90, vol: 0.06 };
  for (const rd of [350, 200, 60]) for (const [score, recent] of [[1, wins(9)], [0, [0, 0, 0]]] as const) {
    assert.deepEqual(learnerWeight(settled, { r: 400, rd, vol: 0.06 }, score, recent), { weight: certainty(Math.min(rd, GLICKO2.rdMaskSeen)), run: 0 });
  }
});

test("a new mask counts for little against an uncertain learner, for more against a settled one", () => {
  assert.equal(seenRd(300, 350), 350);
  assert.equal(seenRd(100, 350), GLICKO2.rdMaskSeen);
  assert.equal(seenRd(100, 60), 60, "a known mask is read as it is");
  assert.ok(seenRd(200, 350) > seenRd(150, 350));
});

test("what a round is worth to a settled learner, on a known gap and on a new one", () => {
  const points = (mask: { r: number; rd: number; vol: number }, score: number) =>
    playRound2({ r: 700, rd: GLICKO2.rdMinLearner, vol: 0.06 }, mask, score).learner.after.r - 700;
  // What Alan was shown: about +8.6 and -27 on a known gap. More would make levels waver more.
  const known = { r: 500, rd: 80, vol: 0.06 };
  near(points(known, 1), 8.6, 0.1);
  near(points(known, 0), -26.4, 0.1);
  near(points(newMaskRating(500), 1), 6.9, 0.1);
  near(points(newMaskRating(500), 0), -19.6, 0.1);
});

test("wins on masks far below prove nothing: the level stops", () => {
  let learner = newLearnerRating();
  for (let i = 0; i < 3000; i++) learner = playRound2(learner, { r: 300, rd: 40, vol: 0.06 }, 1, wins(Math.min(i, 20))).learner.after;
  assert.ok(learner.r <= 300 + GLICKO2.farBelow[1], `${learner.r}`);
  assert.ok(playRound2(learner, { r: 300, rd: 40, vol: 0.06 }, 0).learner.after.r < learner.r, "a miss there still counts");
});

test("half a win moves both ratings half as far as a win, and never the wrong way", () => {
  // Expected to be found, and not: as a score, a half would take points away in the first case.
  for (const difficulty of [300, 700, 1100]) {
    const learner = { r: 700, rd: GLICKO2.rdMinLearner, vol: 0.06 };
    const mask = { r: difficulty, rd: 80, vol: 0.06 };
    const win = playRound(learner, mask, 1);
    const half = playRound(learner, mask, 0.5);
    near(half.learner.after.r - learner.r, (win.learner.after.r - learner.r) / 2, 1e-9);
    near(half.mask.after.r - mask.r, (win.mask.after.r - mask.r) / 2, 1e-9);
    assert.ok(half.learner.after.r >= learner.r && half.mask.after.r <= mask.r, `${difficulty}`);
    assert.equal(half.learner.after.rd, win.learner.after.rd);
  }
  assert.ok(playRound2({ r: 700, rd: GLICKO2.rdMinLearner, vol: 0.06 }, { r: 300, rd: 80, vol: 0.06 }, 0.5).learner.after.r < 700);
});

test("invalid score refused", () => {
  assert.throws(() => playRound2(newLearnerRating(), newMaskRating(1000), 0.3));
});

test("absence raises RD, capped", () => {
  const r = { r: 1000, rd: 60, vol: 0.06 };
  assert.equal(rdAfterAbsence2(r, 0), 60);
  assert.ok(rdAfterAbsence2(r, 30) > 60);
  assert.equal(rdAfterAbsence2(r, 1e7), GLICKO2.rdMax);
});
