import assert from "node:assert/strict";
import { test } from "node:test";
import { CONSENSUS, expected, replay, type Outcome, type Sentence, type Submission, type Vote } from "./consensus";

const EN = { language: "en", text: "Hello" };
let n = 0;
const says = (did: string, text: string, at: number, more: Partial<Submission> = {}): Submission =>
  ({ kind: "segment", uri: `at://${did}/s/${++n}`, did, at, text, base: EN, replaces: null, ...more });
const prefers = (did: string, preferred: string, over: string | null, at: number, more: Partial<Vote> = {}): Vote =>
  ({ kind: "vote", uri: `at://${did}/v/${++n}`, did, at, preferred, over, base: EN, ...more });
const sentence = (records: Sentence["records"], more: Partial<Sentence> = {}): Sentence =>
  ({ key: "c.gv.1", owner: "owner", closed: () => false, refuse: () => null, filed: [], records, rulings: [], ...more });
const one = (s: Sentence): Outcome => replay([s]).outcomes.get(s.key)!;
const shown = (s: Sentence) => one(s).current?.text ?? null;
const file = (text: string, at: number, state: "translated" | "to-verify" = "translated") => ({ text, at, state, base: EN });
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 0.05, `${a} is not ${b}`);

test("the formulas: 400 points are ten to one, an equal's vote moves two versions about 32 points closer", () => {
  near(expected(1000, 1000), 0.5);
  near(expected(1400, 1000), 10 / 11);
  const o = one(sentence([says("a", "A", 1), says("b", "B", 2), prefers("v", "A", "B", 3)]));
  const [a, b] = ["A", "B"].map((t) => o.versions.find((v) => v.text === t)!.rating) as [number, number];
  near(a - 1000, 32 * 0.5);
  near(976 - b, 32 * expected(1000, 976));
  assert.ok(CONSENSUS.handicap < CONSENSUS.k);
});

test("a first translation is shown at once, to verify; one other person who agrees is enough", () => {
  const first = says("a", "A", 1);
  let o = one(sentence([first]));
  assert.deepEqual([o.current!.text, o.verified, o.disputed], ["A", false, false]);
  o = one(sentence([first, prefers("v", "A", null, 2)]));
  assert.equal(o.verified, true);
  const own = prefers("a", "A", null, 2);
  o = one(sentence([first, own]));
  assert.deepEqual([o.verified, o.refused.get(own.uri)], [false, "own-version"]);
});

test("one's own text is replaced at once, until somebody else has voted on it", () => {
  assert.equal(shown(sentence([says("a", "A", 1), says("a", "A2", 2)])), "A2");
  const o = one(sentence([says("a", "A", 1), prefers("v", "A", null, 2), says("a", "A2", 3)]));
  assert.deepEqual([o.current!.text, o.disputed], ["A", true]);
});

test("another's version waits 24 points under, and one agreement between equals shows it", () => {
  const records = [says("a", "A", 1), says("b", "B", 2)];
  let o = one(sentence(records));
  assert.deepEqual([o.current!.text, o.disputed, o.versions[1]!.rating], ["A", true, 1000 - 24]);
  o = one(sentence([...records, prefers("b", "B", "A", 3)]));
  assert.equal(o.current!.text, "A", "not one's own vote");
  o = one(sentence([...records, prefers("v", "B", "A", 3)]));
  assert.deepEqual([o.current!.text, o.disputed, o.verified, o.history.map((h) => h.why)], ["B", false, true, ["first", "agreed"]]);
  o = one(sentence([...records, prefers("v", "A", "B", 3)]));
  assert.deepEqual([o.current!.text, o.disputed, o.verified], ["A", false, true], "and one agreement with the current one closes it");
});

test("the same text written by a second person is an agreement, and survives the first one's withdrawal", () => {
  const [a, b, b2] = [says("a", "A", 1), says("b", "B", 2), says("c", "B", 3)];
  assert.equal(shown(sentence([a, b, b2])), "B");
  assert.equal(shown(sentence([a, b])), "A");
  const o = one(sentence([a, says("c", "A", 3)]));
  assert.deepEqual([o.verified, o.current!.authors], [true, ["a", "c"]]);
  assert.equal(shown(sentence([says("c", "A", 3)])), "A");
});

test("a new proposal by the same person takes the place of their former one", () => {
  const o = one(sentence([says("a", "A", 1), says("b", "B", 2), says("b", "B2", 3)]));
  assert.deepEqual(o.versions.map((v) => [v.text, v.status]), [["A", "current"], ["B2", "waiting"], ["B", "superseded"]]);
});

test("a vote counts less the further its author stands below", () => {
  // `low` lost several disputes: replayed on other sentences of the same language.
  const lost = Array.from({ length: 30 }, (_, i) => sentence([says("low", "bad", i * 10 + 1), says("x", "good", i * 10 + 2), prefers("y", "good", "bad", i * 10 + 3)], { key: `c.gv.${i + 2}` }));
  const s = sentence([says("a", "A", 1000), says("b", "B", 1001), prefers("low", "B", "A", 1002)]);
  const { outcomes, standings } = replay([...lost, s]);
  assert.ok(standings.get("low")! < 700, String(standings.get("low")));
  assert.ok(standings.get("low")! >= CONSENSUS.floor);
  assert.ok(standings.get("x")! > 1000);
  assert.ok(standings.get("y")! > 1000);
  assert.equal(outcomes.get("c.gv.1")!.current!.text, "A");
  assert.equal(shown(s), "B", "the same vote, from an equal");
});

test("publishing, and replacing one's own, move no standing; neither does the owner", () => {
  assert.equal(replay([sentence([says("a", "A", 1), says("a", "A2", 2)])]).standings.size, 0);
  const s = sentence([says("a", "A", 1), says("b", "B", 2)], { rulings: [{ text: "B", at: 3, base: EN }] });
  const { outcomes, standings } = replay([s]);
  assert.deepEqual([outcomes.get(s.key)!.current!.text, outcomes.get(s.key)!.disputed, standings.size], ["B", false, 0]);
  assert.equal(outcomes.get(s.key)!.verified, true);
});

test("one account weighs once: repeated votes, and votes against many versions, raise a version once", () => {
  const base = [says("a", "A", 1), says("b", "B", 2), says("c", "C", 3)];
  const rating = (records: Vote[]) => one(sentence([...base, ...records])).versions.find((v) => v.text === "A")!.rating;
  const once = rating([prefers("v", "A", "B", 4)]);
  assert.equal(rating([prefers("v", "A", "B", 4), prefers("v", "A", "B", 5), prefers("v", "A", null, 6), prefers("v", "A", "C", 7)]), once);
  // The latest one counts.
  assert.equal(shown(sentence([...base, prefers("v", "B", "A", 4)])), "B");
  assert.equal(shown(sentence([...base, prefers("v", "B", "A", 4), prefers("v", "A", "B", 5)])), "A");
});

test("a vote follows the text, not its author: changing a record after the vote keeps nothing", () => {
  const vote = prefers("v", "B", "A", 3);
  const o = one(sentence([says("a", "A", 1), says("b", "something else", 4), vote]));
  assert.deepEqual([o.current!.text, o.refused.get(vote.uri)], ["A", "unknown-version"]);
});

test("the files' text never replaces a person's, and the files' own new text takes over", () => {
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 9)] })), "A");
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 1)] })), "F");
  assert.equal(shown(sentence([says("a", "A", 5)], { filed: [file("F", 1), file("F2", 9)] })), "F2");
  const voted = [says("a", "A", 5), prefers("v", "A", "F", 6)];
  assert.equal(shown(sentence(voted, { filed: [file("F", 1)] })), "A");
  const o = one(sentence(voted, { filed: [file("F", 1), file("F2", 9)] }));
  assert.deepEqual([o.current!.text, o.disputed], ["A", true]);
  assert.equal(shown(sentence(voted, { filed: [file("F", 1), file("A", 9)] })), "A", "the files took the person's text");
});

test("built again after losing the database, the files' first text is older than what quotes it", () => {
  assert.equal(shown(sentence([says("a", "A", 5, { replaces: "F" })], { filed: [file("F", 1_000)] })), "F");
  assert.equal(shown(sentence([says("a", "A", 5, { replaces: "F" }), prefers("v", "A", "F", 6)], { filed: [file("F", 1_000)] })), "A");
});

test("a closed corpus: only its owner changes it, at once; what was sent meanwhile stays refused", () => {
  const closed = (at: number) => at >= 10 && at < 20;
  const late = says("b", "B", 12);
  const vote = prefers("v", "A", null, 13);
  const o = one(sentence([says("a", "A", 1), late, vote, says("c", "C", 25)], { closed }));
  assert.deepEqual([o.refused.get(late.uri), o.refused.get(vote.uri), o.current!.text, o.disputed], ["closed", "closed", "A", true]);
  assert.equal(shown(sentence([says("a", "A", 1), says("owner", "O", 12)], { closed })), "O");
});

test("the result does not depend on the order in which records are received", () => {
  const records = [
    says("a", "A", 1), says("b", "B", 2), prefers("v", "B", "A", 3), says("c", "C", 4), prefers("w", "C", "B", 5),
    prefers("v", "C", "B", 6), says("d", "B", 7), prefers("a", "A", "C", 8), prefers("x", "A", "C", 8),
  ];
  const view = (list: Sentence["records"]) => {
    const { outcomes, standings } = replay([sentence(list)]);
    const o = outcomes.get("c.gv.1")!;
    return JSON.stringify([o.versions.map((v) => [v.text, v.rating, v.status, [...v.agreed].sort()]), o.history, [...standings].sort()]);
  };
  const want = view(records);
  for (let i = 0; i < 200; i++) {
    const shuffled = records.map((r) => [Math.random(), r] as const).sort((a, b) => a[0] - b[0]).map(([, r]) => r);
    assert.equal(view(shuffled), want);
  }
});

test("a correction in the sentence's own language keeps what it was translated from", () => {
  const o = one(sentence([says("a", "A", 1), says("a", "A2", 2, { base: null, replaces: "A" })]));
  assert.deepEqual(o.current!.base, EN);
});
