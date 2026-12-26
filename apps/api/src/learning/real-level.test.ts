// Points come from the learner's real level; the lowered one only chooses the gap (ADR-0022,
// amendment of 2026-12-23, "level rules"). A round through the service, on a database of three documents.

import { test } from "node:test";
import assert from "node:assert/strict";
import type { Database } from "arangojs";
import { newMaskRating, playRound2 } from "@leksis/glicko";
import { learnerTarget, type Mask } from "@leksis/types";
import { LearningService } from "./service";

const rating = { r: 700, rd: 90, vol: 0.06 };

/** The points of one round, on a gap at the difficulty a learner of this level is given. */
async function points(right: boolean, maskRating: Mask["rating"]) {
  const mask: Mask = {
    id: "letter:3-4", kind: "letter", start: 3, end: 4, answers: ["c"], rating: maskRating,
    plays: 0, correct: 0, draws: 0, state: "trial", createdAt: "",
  };
  const documents: Record<string, object> = {
    exercises: { _key: "s:a", item: { kind: "segment", key: "a" }, language: "fr", text: "Le chat dort", masks: [mask], plays: 0 },
    learners: { _key: "l", languages: { fr: { rating, plays: 300, lastPlayedAt: new Date().toISOString(), recent: [], outcomes: [1, 1, 0, 1] } }, known: [] },
  };
  const db = {
    query: async () => ({}),
    collection: (name: string) => ({ document: async () => documents[name], update: async () => ({}), save: async () => ({ _key: "1" }) }),
    beginTransaction: async () => ({ step: (f: () => unknown) => f(), commit: async () => {}, abort: async () => {} }),
  } as unknown as Database;
  const service = new LearningService(db);
  const res = await service.attempt(documents.learners as never, { exercise: "s:a", mask: mask.id, answer: right ? "c" : "z", try: 1, hintShown: false } as never);
  assert.equal(res.score, right ? 1 : 0);
  return res.learner;
}

test("the points of a round are counted from the real level, not from the lowered one that chose the gap", async () => {
  const target = learnerTarget(rating.r);
  for (const gap of [newMaskRating(target), { r: target, rd: 80, vol: 0.06 }]) for (const right of [true, false]) {
    const { before, after } = await points(right, gap);
    const from = (r: number) => playRound2({ ...rating, r }, gap, right ? 1 : 0, [1, 1, 0, 1]).learner.after.r - r;
    assert.equal(before.r, rating.r);
    assert.ok(Math.abs(after.r - before.r - from(rating.r)) < 0.01, `${after.r - before.r}`);
    // Counted from the lowered level, the gap would be an even match: a win would be worth far more, a miss would cost less.
    assert.ok(Math.abs(after.r - before.r - from(target)) > 3, `${from(target)}`);
  }
});
