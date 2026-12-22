import { test } from "node:test";
import assert from "node:assert/strict";
import type { Mask } from "@leksis/types";
import { contestOutcome, contestReason } from "./contest";

const rating = (r: number, rd = 200) => ({ r, rd, vol: 0.06 });
const mask = (id: string, r: number, state: Mask["state"] = "trial"): Mask => ({
  id, kind: "word-part", start: 0, end: 1, answers: ["x"], rating: rating(r, 100),
  plays: 1, correct: 0, draws: 0, relevance: 0, state, createdAt: "2026-12-22T00:00:00.000Z",
});
const exercise = { masks: [mask("a", 100), mask("b", 300)] };
/** A lost round on gap "a" that took the learner from 260 to 200. */
const lost = { mask: "a", score: 0 as const, learnerBefore: rating(260), learnerAfter: rating(200, 180) };
const state = { rating: rating(240, 150), outcomes: [1, 0, 1] };

test("a contest removes its gap and gives back what the round took, keeping later rounds", () => {
  for (const reason of ["alternative", "unfit"] as const) {
    const o = contestOutcome(lost, exercise, state, reason, false);
    assert.equal(o.scope, "mask");
    assert.deepEqual(o.rating, rating(300, 150));
    assert.deepEqual(o.outcomes, [1, 1]);
    assert.deepEqual(o.exercise.masks.map((m) => [m.id, m.state, m.contested]), [["a", "failed", 1], ["b", "trial", undefined]]);
    // The other gap is still played, and alone sets the exercise's rating.
    assert.equal(o.exercise.rating, 300);
    assert.equal(o.exercise.excluded, undefined);
  }
  assert.deepEqual(state.outcomes, [1, 0, 1], "the stored state is not modified in place");
  assert.equal(exercise.masks[0]!.state, "trial");
});

test("a second unfit gap removes the sentence; an alternative answer never does", () => {
  const second = contestOutcome(lost, exercise, state, "unfit", true);
  assert.equal(second.scope, "item");
  assert.deepEqual([second.exercise.excluded, second.exercise.rating, second.exercise.rd], [true, null, null]);

  const alternative = contestOutcome(lost, exercise, state, "alternative", true);
  assert.equal(alternative.scope, "mask");
  assert.equal(alternative.exercise.excluded, undefined);
});

test("a sentence already removed never returns to the draw", () => {
  for (const reason of ["alternative", "unfit"] as const) {
    const o = contestOutcome(lost, { ...exercise, excluded: true }, state, reason, false);
    assert.deepEqual([o.exercise.excluded, o.exercise.rating, o.exercise.rd], [true, null, null]);
  }
});

test("the last gap gone leaves the exercise without a rating, so out of the draw", () => {
  const o = contestOutcome(lost, { masks: [mask("a", 100), mask("b", 300, "failed")] }, state, "unfit", false);
  assert.equal(o.scope, "mask");
  assert.equal(o.exercise.rating, null);
});

test("the rating given back never goes below 0, and a learner without recent scores stays without", () => {
  const won = { ...lost, learnerBefore: rating(0), learnerAfter: rating(50) };
  const o = contestOutcome(won, exercise, { rating: rating(20) }, "unfit", false);
  assert.equal(o.rating.r, 0);
  assert.equal(o.outcomes, undefined);
});

test("requests of a page loaded before 22 December 2026 are read as unfit", () => {
  assert.equal(contestReason({ reason: "alternative" }), "alternative");
  assert.equal(contestReason({ reason: "unfit" }), "unfit");
  assert.equal(contestReason({ scope: "mask", reason: "irrelevant" }), "unfit");
  assert.equal(contestReason({ scope: "item" }), "unfit");
  for (const bad of [null, undefined, {}, { reason: "other" }, "unfit"]) assert.equal(contestReason(bad), null);
});
