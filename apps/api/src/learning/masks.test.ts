import { test } from "node:test";
import assert from "node:assert/strict";
import { maskStart, randomGap, wordRuns, type Mask } from "@leksis/types";
import { checkProposal, maskId, nextState, reseedUnplayed, scoreAnswer, summarize } from "./masks";

const text = "Мама мила раму.";

test("word runs are cut by spaces and punctuation, and know whether the script spaces its words", () => {
  assert.deepEqual(wordRuns(text, "uk"), [{ start: 0, end: 4, spaced: true }, { start: 5, end: 9, spaced: true }, { start: 10, end: 14, spaced: true }]);
  assert.deepEqual(wordRuns("l'auteur, peut-être", "fr").map((r) => [r.start, r.end]), [[0, 1], [2, 8], [10, 14], [15, 19]]);
  const ja = wordRuns("私は学生です。", "ja");
  assert.equal(ja.length, 1);
  assert.equal(ja[0]!.spaced, false);
  assert.equal(wordRuns("แมวกินปลา", "th")[0]!.spaced, false);
  assert.equal(wordRuns("학교에 갑니다", "ko")[0]!.spaced, true);
});

test("grapheme clusters count as one: combining accent", () => {
  const t = "cafe\u0301 noir";
  assert.deepEqual(checkProposal(t, "fr", { kind: "letter", start: 3, end: 4 }), { ok: true, answers: ["e\u0301"] });
});

test("a gap may sit anywhere in its word but leaves one letter visible", () => {
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-minus-first", start: 6, end: 9 }), { ok: true, answers: ["ила", "мила"] });
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-part", start: 11, end: 13 }), { ok: true, answers: ["ам"] });
  // At a word's edge is allowed again: the frame drawn round the word shows where it starts and ends.
  assert.equal(checkProposal("Вона мала слабшу армію.", "uk", { kind: "word-part", start: 0, end: 2 }).ok, true);
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 10, end: 14 }).ok, false, "the whole word");
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 3, end: 6 }).ok, false, "across a space");
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 6, end: 9 }).ok, false, "kind must match the shape");
});

test("a script without spaces hides exactly one character", () => {
  assert.equal(checkProposal("私は学生です。", "ja", { kind: "letter", start: 2, end: 3 }).ok, true);
  assert.equal(checkProposal("私は学生です。", "ja", { kind: "word-part", start: 2, end: 4 }).ok, false);
  for (let i = 0; i < 200; i++) {
    const g = randomGap("月曜日にスタンフォード大学医学部の科学者たちは発表した。", "ja");
    assert.ok(g && g.end - g.start === 1 && g.kind === "letter");
  }
});

test("random gaps always pass the server's check", () => {
  for (const [t, l] of [[text, "uk"], ["cette civilisation est proche de la littérature grecque", "fr"], ["Сьогодні дуже холодно.", "uk"]] as const) {
    for (let i = 0; i < 300; i++) {
      const g = randomGap(t, l)!;
      assert.ok(checkProposal(t, l, g).ok, JSON.stringify(g));
    }
  }
  assert.equal(randomGap("12 3", "fr"), null);
});

test("letter hides one grapheme; out-of-range and punctuation refused", () => {
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 2, end: 3 }).ok, true);
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 14, end: 15 }).ok, false);
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 40, end: 41 }).ok, false);
  assert.equal(checkProposal(text, "uk", { kind: "bogus" as never, start: 2, end: 3 }).ok, false);
});

test("mask id is deterministic", () => {
  assert.equal(maskId({ kind: "letter", start: 2, end: 3 }), "letter:2-3");
});

test("mask start: by kind, or offset from the item's difficulty", () => {
  assert.equal(maskStart("letter", undefined), 0);
  assert.equal(maskStart("word-part", null), 200);
  assert.equal(maskStart("word-minus-first", undefined), 300);
  assert.equal(maskStart("word-minus-first", 1000), 1100);
});

const m = (over: Partial<Mask> = {}): Mask => ({
  kind: "word-minus-first", start: 6, end: 9, id: "word-minus-first:6-9", answers: ["ила", "мила"],
  rating: { r: 1000, rd: 350, vol: 0.06 }, plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: "", ...over,
});

test("a new difficulty moves the masks nobody has played, once, and no other", () => {
  const masks = [m({ rating: { r: 1600, rd: 350, vol: 0.06 } }), m({ id: "played", plays: 1, rating: { r: 1590, rd: 340, vol: 0.06 } }), m({ id: "failed", state: "failed" })];
  const moved = reseedUnplayed(masks, 700)!;
  assert.deepEqual(moved[0]!.rating, { r: 800, rd: 350, vol: 0.06 });
  assert.deepEqual(moved.slice(1), masks.slice(1));
  assert.equal(reseedUnplayed(moved, 700), null);
});

test("scoring: right, second try, draw with hint, almost, wrong", () => {
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 1, false), { verdict: "correct", score: 1, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "Мила", "uk", 1, false), { verdict: "correct", score: 1, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 2, false), { verdict: "correct", score: 0.5, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 1, true), { verdict: "correct", score: null, relevance: -1 });
  assert.deepEqual(scoreAnswer(m(), "мило", "uk", 1, false), { verdict: "almost", score: null, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "мило", "uk", 2, false), { verdict: "wrong", score: 0, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "xyz", "uk", 1, true), { verdict: "wrong", score: 0, relevance: 1 });
  const letter = m({ kind: "letter", answers: ["м"] });
  assert.equal(scoreAnswer(letter, "М", "uk", 1, false).verdict, "correct");
});

test("life cycle: trial → proven; guessed masks fail and never come back", () => {
  assert.equal(nextState(m({ plays: 5, rating: { r: 1000, rd: 150, vol: 0.06 } })), "proven");
  assert.equal(nextState(m({ plays: 5, rating: { r: 1000, rd: 250, vol: 0.06 } })), "trial");
  assert.equal(nextState(m({ plays: 2, draws: 4, relevance: -4 })), "failed");
  assert.equal(nextState(m({ state: "failed", plays: 50, rating: { r: 1000, rd: 50, vol: 0.06 } })), "failed");
});

test("summary ignores failed masks", () => {
  assert.deepEqual(summarize([m(), m({ state: "failed", rating: { r: 2000, rd: 40, vol: 0.06 } })]), { rating: 1000, rd: 350 });
  assert.deepEqual(summarize([]), { rating: null, rd: null });
});
