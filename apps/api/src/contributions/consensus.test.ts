import assert from "node:assert/strict";
import { test } from "node:test";
import { voteWeight } from "@leksis/types";
import { tally, votersDifficulty, type Outcome, type Sentence, type Submission, type Vote } from "./consensus";

const EN = { language: "en", text: "Hello" };
let n = 0;
const says = (did: string, text: string, at: number, more: Partial<Submission> = {}): Submission =>
  ({ kind: "segment", uri: `at://${did}/s/${++n}`, did, at, level: null, text, base: EN, replaces: null, ...more });
const votes = (did: string, side: 1 | -1, text: string, at: number, more: Partial<Vote> = {}): Vote =>
  ({ kind: "vote", uri: `at://${did}/v/${++n}`, did, at, level: null, text, side, base: EN, ...more });
const yes = (did: string, text: string, at: number, level: number | null = null) => votes(did, 1, text, at, { level });
const no = (did: string, text: string, at: number, level: number | null = null) => votes(did, -1, text, at, { level });
const sentence = (records: Sentence["records"], more: Partial<Sentence> = {}): Sentence =>
  ({ key: "c.gv.1", owner: "owner", closed: () => false, refuse: () => null, filed: [], records, ...more });
const shown = (s: Sentence) => tally(s).current?.text ?? null;
const scores = (o: Outcome) => o.versions.map((v) => [v.text, v.score, v.status]);
const file = (text: string, at: number, state: "translated" | "to-verify" = "translated") => ({ text, at, state, base: EN });

test("the weight of a vote, by level; 1 as long as exercises have not settled it", () => {
  const rounded = (level: number | null) => Math.round(voteWeight(level) * 10) / 10;
  assert.deepEqual([null, 0, 120, 300, 412, 500, 800, 1000].map(rounded), [1, 0, 1, 4.6, 9.7, 16.8, 99, 315.2]);
});

test("the score is what is for less what is against, the author's text counting as their vote", () => {
  const records = [says("a", "A", 1, { level: 412 }), yes("b", "A", 2, 500), no("c", "A", 3, 300), says("d", "D", 4), yes("e", "D", 5)];
  const o = tally(sentence(records));
  assert.deepEqual(scores(o), [["A", 21.9, "current"], ["D", 2, "waiting"]]);
  assert.deepEqual([o.disputed, o.verified], [true, true]);
});

test("a first translation is shown at once, to verify; one other person who agrees is enough", () => {
  const first = says("a", "A", 1);
  let o = tally(sentence([first]));
  assert.deepEqual([o.current!.text, o.current!.score, o.verified, o.disputed], ["A", 1, false, false]);
  o = tally(sentence([first, yes("v", "A", 2)]));
  assert.deepEqual([o.verified, o.current!.score], [true, 2]);
  o = tally(sentence([first, yes("a", "A", 2)]));
  assert.deepEqual([o.verified, o.current!.score], [false, 1], "one's own vote is already counted");
});

test("one account has one voice on each version, and as many versions as it likes", () => {
  const base = [says("a", "A", 1), says("b", "B", 2)];
  assert.deepEqual(scores(tally(sentence([...base, yes("v", "A", 3), yes("v", "A", 4), yes("v", "B", 5)]))), [["A", 2, "current"], ["B", 2, "waiting"]]);
  assert.deepEqual(scores(tally(sentence([...base, yes("v", "A", 3), no("v", "A", 4)]))), [["B", 1, "current"], ["A", 0, "waiting"]], "the last word counts");
  assert.deepEqual(scores(tally(sentence([...base, no("a", "A", 3)]))), [["B", 1, "current"], ["A", -1, "waiting"]], "against one's own too");
});

test("below 0, a version is still an option: last, still shown when it is alone, and never verified", () => {
  const records = [says("a", "A", 1), no("v", "A", 2, 300)];
  let o = tally(sentence(records));
  assert.deepEqual([scores(o), o.disputed, o.verified], [[["A", -3.6, "current"]], false, false]);
  o = tally(sentence([...records, says("b", "B", 3)]));
  assert.deepEqual([scores(o), o.disputed], [[["B", 1, "current"], ["A", -3.6, "waiting"]], true]);
  o = tally(sentence([...records, yes("w", "A", 3, 300)]));
  assert.deepEqual([o.current!.text, o.current!.score, o.verified], ["A", 1, true]);
});

test("another's version waits at the same score, and one agreement shows it", () => {
  const records = [says("a", "A", 1), says("b", "B", 2)];
  assert.deepEqual(scores(tally(sentence(records))), [["A", 1, "current"], ["B", 1, "waiting"]]);
  const o = tally(sentence([...records, yes("v", "B", 3)]));
  assert.deepEqual([o.current!.text, o.verified, o.history.map((h) => h.why)], ["B", true, ["first", "agreed"]]);
  assert.equal(shown(sentence([says("a", "A", 1), says("b", "B", 2, { level: 300 })])), "B", "at once, from somebody whose level weighs more");
});

test("several versions by one person are as many options: the last one is not the best for being the last", () => {
  let o = tally(sentence([says("a", "A", 1), says("a", "A2", 2), says("a", "A3", 3)]));
  assert.deepEqual([scores(o), o.disputed], [[["A", 1, "current"], ["A2", 1, "waiting"], ["A3", 1, "waiting"]], true]);
  o = tally(sentence([says("a", "A", 1), says("a", "A2", 2), yes("v", "A2", 3)]));
  assert.deepEqual([scores(o), o.history.map((h) => h.why)], [[["A2", 2, "current"], ["A", 1, "waiting"]], ["first", "agreed"]]);
  // It leaves with its record, and only then.
  assert.deepEqual(scores(tally(sentence([says("a", "A2", 2)]))), [["A2", 1, "current"]]);
});

test("the same text written by a second person is their vote, and survives the first one's withdrawal", () => {
  const [a, b, c] = [says("a", "A", 1), says("b", "B", 2), says("c", "B", 3)];
  assert.equal(shown(sentence([a, b, c])), "B");
  const o = tally(sentence([a, says("c", "A", 3)]));
  assert.deepEqual([o.verified, o.current!.authors, o.current!.score], [true, ["a", "c"], 2]);
  assert.equal(shown(sentence([says("c", "A", 3)])), "A");
});

test("a vote follows the text, not its author: changing a record after the vote keeps nothing", () => {
  const vote = yes("v", "B", 3);
  const o = tally(sentence([says("a", "A", 1), says("b", "something else", 4), vote]));
  assert.deepEqual([o.current!.text, o.refused.get(vote.uri)], ["A", "unknown-version"]);
});

test("the files weigh as somebody without a settled level, on their latest text only", () => {
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 9)] })), "A");
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 1)] })), "F");
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 1), file("F2", 9)] })), "F2");
  const voted = [says("a", "A", 5), yes("v", "A", 6)];
  assert.equal(shown(sentence(voted, { filed: [file("F", 1)] })), "A");
  const o = tally(sentence(voted, { filed: [file("F", 1), file("F2", 9)] }));
  assert.deepEqual(scores(o), [["A", 2, "current"], ["F2", 1, "waiting"], ["F", 0, "superseded"]], "a text only the files had leaves with it");
  assert.deepEqual(scores(tally(sentence([says("a", "A", 5), yes("v", "F", 6)], { filed: [file("F", 1), file("F2", 9)] }))).map((x) => [x[0], x[2]]), [["F", "current"], ["F2", "waiting"], ["A", "waiting"]], "but not when somebody is for it");
  assert.deepEqual(scores(tally(sentence(voted, { filed: [file("F", 1), file("A", 9)] }))), [["A", 3, "current"], ["F", 0, "superseded"]], "the files took the person's text");
});

test("the app's code: its new text says something else, and what people made of the former one is set aside", () => {
  const voted = [says("a", "A", 5), yes("v", "A", 6)];
  assert.equal(shown(sentence(voted, { filed: [file("F", 1)], code: true })), "A");
  assert.equal(shown(sentence(voted, { filed: [file("F", 1), file("F2", 9)], code: true })), "F2");
  assert.equal(shown(sentence([...voted, says("b", "B", 10, { level: 300 })], { filed: [file("F", 1), file("F2", 9)], code: true })), "B");
});

test("built again after losing the database, the files' first text is older than what quotes it", () => {
  assert.equal(shown(sentence([says("a", "A", 5, { replaces: "F" })], { filed: [file("F", 1_000)] })), "F");
  assert.equal(shown(sentence([says("a", "A", 5, { replaces: "F" }), yes("v", "A", 6)], { filed: [file("F", 1_000)] })), "A");
});

test("a closed corpus: only its owner writes and votes; what was sent meanwhile stays refused", () => {
  const closed = (at: number) => at >= 10 && at < 20;
  const late = says("b", "B", 12);
  const vote = yes("v", "A", 13);
  const o = tally(sentence([says("a", "A", 1), late, vote, says("c", "C", 25)], { closed }));
  assert.deepEqual([o.refused.get(late.uri), o.refused.get(vote.uri), o.current!.text, o.disputed], ["closed", "closed", "A", true]);
  assert.deepEqual(scores(tally(sentence([says("a", "A", 1), says("owner", "O", 12), no("owner", "A", 13)], { closed }))), [["O", 1, "current"], ["A", 0, "waiting"]]);
});

test("the difficulty: the mean level of the lowest quarter of those who judged the text shown", () => {
  assert.deepEqual([[], [500], [900, 300, 500, 700], [900, 300, 500, 700, 200]].map(votersDifficulty), [null, 500, 300, 250]);
  const o = tally(sentence([says("a", "A", 1, { level: 800 }), yes("b", "A", 2, 300), no("c", "A", 3, 200), yes("d", "A", 4), says("e", "E", 5, { level: 100 })]));
  assert.deepEqual([o.current!.text, o.difficulty], ["A", 200]);
  assert.equal(tally(sentence([says("a", "A", 1)])).difficulty, null, "nobody's level was settled");
});

test("a replay gives the same scores, in whatever order the records are read", () => {
  const records = [
    says("a", "A", 1, { level: 437 }), says("b", "B", 2, { level: 611 }), yes("v", "B", 3, 333), says("c", "C", 4), no("w", "B", 5, 702), yes("w", "C", 5, 702),
    no("v", "C", 6, 351), says("d", "B", 7, { level: 128 }), yes("a", "B", 8, 440), yes("x", "A", 8, 291), says("a", "A2", 9, { level: 441 }), no("y", "nowhere", 9),
  ];
  const view = (list: Sentence["records"]) => {
    const o = tally(sentence(list, { filed: [file("F", 3)] }));
    return JSON.stringify([scores(o), o.versions.map((v) => [v.authors, v.agreements]), o.history, o.difficulty, o.verified, [...o.refused]]);
  };
  const want = view(records);
  assert.equal(view(records), want);
  for (let i = 0; i < 500; i++) {
    const shuffled = records.map((r) => [Math.random(), r] as const).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
    assert.equal(view(shuffled), want);
  }
});

test("a correction in the sentence's own language keeps what it was translated from", () => {
  const o = tally(sentence([says("a", "A", 1), says("a", "A2", 2, { base: null, replaces: "A" })]));
  assert.deepEqual(o.current!.base, EN);
});
