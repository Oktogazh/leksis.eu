import { test } from "node:test";
import assert from "node:assert/strict";
import type { Mask } from "@leksis/types";
import { checkProposal, maskId, maskStart, nextState, scoreAnswer, summarize, wordRanges } from "./masks";

const text = "Мама мила раму.";

test("word ranges are grapheme ranges of word-like runs", () => {
  assert.deepEqual(wordRanges(text, "uk"), [[0, 4], [5, 9], [10, 14]]);
});

test("word ranges segment Japanese without spaces", () => {
  const r = wordRanges("私は学生です", "ja");
  assert.ok(r.length >= 2, JSON.stringify(r));
});

test("grapheme clusters count as one: combining accent and emoji", () => {
  const t = "cafe\u0301 noir";
  assert.deepEqual(wordRanges(t, "fr"), [[0, 4], [5, 9]]);
  const ok = checkProposal(t, "fr", { kind: "letter", start: 3, end: 4 });
  assert.deepEqual(ok, { ok: true, answers: ["e\u0301"] });
});

test("word-minus-first hides the word after its first grapheme and accepts the whole word", () => {
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-minus-first", start: 6, end: 9 }), { ok: true, answers: ["ила", "мила"] });
  assert.equal(checkProposal(text, "uk", { kind: "word-minus-first", start: 5, end: 9 }).ok, false);
});

test("word-part stays inside one word and leaves two graphemes", () => {
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-part", start: 11, end: 13 }), { ok: true, answers: ["ам"] });
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 11, end: 14 }).ok, false);
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 3, end: 6 }).ok, false, "across a space");
  // Never at a word's edge: the learner must know the hidden run neither starts nor ends it.
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 10, end: 12 }).ok, false, "at the word's start");
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 12, end: 14 }).ok, false, "at the word's end");
  // The FLORES uk 398 case from the first field report: "Во|на" is no longer a valid word-part.
  assert.equal(checkProposal("Вона мала слабшу армію.", "uk", { kind: "word-part", start: 0, end: 2 }).ok, false);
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
  assert.equal(maskStart("letter", undefined), 800);
  assert.equal(maskStart("word-minus-first", 1000), 1100);
});

const m = (over: Partial<Mask> = {}): Mask => ({
  kind: "word-minus-first", start: 6, end: 9, id: "word-minus-first:6-9", answers: ["ила", "мила"],
  rating: { r: 1000, rd: 350, vol: 0.06 }, plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: "", ...over,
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
