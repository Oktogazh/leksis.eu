import { test } from "node:test";
import assert from "node:assert/strict";
import {
  period2, update2, playRound2, certainty, expected2, rdAfterAbsence2, newLearnerRating, newMaskRating, GLICKO2, GLICKO2_VERSION,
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
  assert.ok(lossU < lossC / 3, `uncertain ${lossU} vs certain ${lossC}`);
  assert.ok(uncertain.learner.weight < 0.2);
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

test("invalid score refused", () => {
  assert.throws(() => playRound2(newLearnerRating(), newMaskRating(1000), 0.3));
});

test("absence raises RD, capped", () => {
  const r = { r: 1000, rd: 60, vol: 0.06 };
  assert.equal(rdAfterAbsence2(r, 0), 60);
  assert.ok(rdAfterAbsence2(r, 30) > 60);
  assert.equal(rdAfterAbsence2(r, 1e7), GLICKO2.rdMax);
});
