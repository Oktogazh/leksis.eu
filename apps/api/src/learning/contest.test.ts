import { test } from "node:test";
import assert from "node:assert/strict";
import { CONTEST_REASONS, type Mask } from "@leksis/types";
import { contestOutcome, contestReason } from "./contest";

const rating = (r: number, rd = 200) => ({ r, rd, vol: 0.06 });
const mask = (id: string, r: number, state: Mask["state"] = "trial"): Mask => ({
  id, kind: "word-part", start: 0, end: 1, answers: ["x"], rating: rating(r, 100),
  plays: 1, correct: 0, draws: 0, state, createdAt: "2026-12-22T00:00:00.000Z",
});
const exercise = { masks: [mask("a", 100), mask("b", 300)] };
/** A lost round on gap "a" that took the learner from 260 to 200. */
const lost = { mask: "a", score: 0 as const, learnerBefore: rating(260), learnerAfter: rating(200, 180) };
const state = { rating: rating(240, 150), outcomes: [1, 0, 1] };

test("a contest removes its gap and gives back what the round took, keeping later rounds", () => {
  for (const reason of ["alternative", "sentence", "guess", "misplaced", "unfit"] as const) {
    const o = contestOutcome(lost, exercise, state, reason, false, true);
    assert.equal(o.scope, "mask");
    assert.deepEqual(o.rating, rating(300, 150));
    assert.deepEqual(o.outcomes, [1, 1]);
    assert.deepEqual(o.exercise.masks.map((m) => [m.id, m.state, m.contested]), [["a", "failed", 1], ["b", "trial", undefined]]);
    assert.equal(o.exercise.masks[0]!.irrelevant, reason === "guess" ? true : undefined, "kept for the site alone");
    // The other gap is still played, and alone sets the exercise's rating.
    assert.equal(o.exercise.rating, 300);
    assert.equal(o.exercise.excluded, undefined);
  }
  assert.deepEqual(state.outcomes, [1, 0, 1], "the stored state is not modified in place");
  assert.equal(exercise.masks[0]!.state, "trial");
});

test("a second gap contested, by another learner, removes the sentence; an alternative answer never does", () => {
  for (const reason of ["sentence", "guess", "misplaced", "unfit"] as const) {
    const second = contestOutcome(lost, exercise, state, reason, true, true);
    assert.equal(second.scope, "item");
    assert.deepEqual([second.exercise.excluded, second.exercise.rating, second.exercise.rd], [true, null, null]);
  }

  const alternative = contestOutcome(lost, exercise, state, "alternative", true, true);
  assert.equal(alternative.scope, "mask");
  assert.equal(alternative.exercise.excluded, undefined);
});

test("a sentence already removed never returns to the draw", () => {
  for (const reason of ["alternative", "sentence", "guess", "misplaced", "unfit"] as const) {
    const o = contestOutcome(lost, { ...exercise, excluded: true }, state, reason, false, true);
    assert.deepEqual([o.exercise.excluded, o.exercise.rating, o.exercise.rd], [true, null, null]);
  }
});

test("the last gap gone leaves the exercise without a rating, and the sentence in play", () => {
  const o = contestOutcome(lost, { masks: [mask("a", 100), mask("b", 300, "failed")] }, state, "unfit", false, true);
  assert.equal(o.scope, "mask");
  assert.equal(o.exercise.rating, null);
  assert.equal(o.exercise.excluded, undefined);
});

test("the rating given back never goes below 0, and a learner without recent scores stays without", () => {
  const won = { ...lost, learnerBefore: rating(0), learnerAfter: rating(50) };
  const o = contestOutcome(won, exercise, { rating: rating(20) }, "unfit", false, true);
  assert.equal(o.rating.r, 0);
  assert.equal(o.outcomes, undefined);
});

test("a round that stands rejects its gap and moves no rating", () => {
  const o = contestOutcome(lost, exercise, state, "guess", false, false);
  assert.deepEqual([o.rating, o.outcomes], [state.rating, state.outcomes]);
  assert.equal(o.exercise.masks[0]!.state, "failed");
});

test("every reason of the page is read as sent; an unknown one is refused", () => {
  for (const reason of CONTEST_REASONS) assert.equal(contestReason({ reason }), reason);
  assert.equal(contestReason({ reason: "ugly" }), null);
});

test("requests of a page loaded before 22 December 2026 are read as unfit", () => {
  assert.equal(contestReason({ reason: "alternative" }), "alternative");
  assert.equal(contestReason({ reason: "unfit" }), "unfit");
  assert.equal(contestReason({ scope: "mask", reason: "irrelevant" }), "unfit");
  assert.equal(contestReason({ scope: "item" }), "unfit");
  for (const bad of [null, undefined, {}, { reason: "other" }, "unfit"]) assert.equal(contestReason(bad), null);
});
