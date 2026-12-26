// Votes on their way (src/lib/translations.ts), what is judged and voted (src/lib/choosing.ts), and the
// difference shown between two versions (src/lib/text-diff.ts).
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { parseVoteRecord, type ContributionStatus, type LeksisVoteRecord, type SentenceResponse, type SentenceVersion } from "@leksis/types";

const stored = new Map<string, string>();
const storage = (m: Map<string, string>) => ({ value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
Object.defineProperty(globalThis, "localStorage", storage(stored));
Object.defineProperty(globalThis, "sessionStorage", storage(new Map()));
Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"] }, configurable: true });
console.warn = () => undefined; // Failures are provoked here.
const T = await import("../src/lib/translations");
const C = await import("../src/lib/choosing");
const { difference } = await import("../src/lib/text-diff");

const pds = { records: new Map<string, { cid: string; record: LeksisVoteRecord }>(), calls: 0, down: false, hold: null as Promise<void> | null };
const reach = async () => {
  pds.calls++;
  if (pds.hold) await pds.hold;
  if (pds.down) throw Object.assign(new Error("fetch failed"), { status: 1 });
};
const agent = {
  com: { atproto: { repo: {
    putRecord: async ({ repo, rkey, record }: { repo: string; rkey: string; record: LeksisVoteRecord }) => {
      await reach();
      const cid = `cid${pds.calls}`;
      pds.records.set(`${repo}/${rkey}`, { cid, record: structuredClone(record) });
      return { data: { cid } };
    },
    deleteRecord: async ({ repo, rkey }: { repo: string; rkey: string }) => {
      await reach();
      pds.records.delete(`${repo}/${rkey}`);
    },
  } } },
} as unknown as Agent;
const ANA = "did:plc:ana", BOB = "did:plc:bob", CAT = "did:plc:cat";

let known: (uri: string) => Partial<ContributionStatus> = () => ({ state: "unknown" });
const connect = (did: string | null) => T.connectTranslations(did ? agent : null, did, async (uris) => uris.map((uri) => ({ uri, state: "unknown", ...known(uri) })));
const settle = async () => {
  await T.send();
  await T.send();
};
const version = (text: string, author: string, status: SentenceVersion["status"]): SentenceVersion =>
  ({ text, authors: [author], uri: null, createdAt: "2026-12-23T00:00:00Z", status, score: 1, agreements: 0, from: "en", outdated: false });
const sentence = (versions: SentenceVersion[], over: Partial<SentenceResponse> = {}): SentenceResponse => ({
  address: 1, label: null, source: { language: "en", text: "Dog." }, text: versions[0]!.text, state: "to-verify", outdated: false, disputed: versions.length > 1,
  corpus: "inv", language: "gv", neighbours: [], versions, history: [], others: [], sourceLanguage: "en", licence: null, owner: null, closed: false, votes: [], weight: 1, effects: [], ...over,
});
const two = sentence([version("A", ANA, "current"), version("B", BOB, "waiting")]);
const own = () => T.ownVotes("inv", "gv", 1);
/** What Judge shows: each version with its score and one's vote. `mine`: one's own texts on their way. */
const judged = (d: SentenceResponse, mine: string | string[] = [], did: string | null = CAT) =>
  C.versionsToJudge(d, own(), [mine].flat().map((text) => ({ text, id: text, state: "waiting" as const })), did);
const seen = (...x: Parameters<typeof judged>) => judged(...x).map((v) => [v.text, v.score, v.side]);
const press = (d: SentenceResponse, text: string, side: "for" | "against", ...x: [(string | string[])?, (string | null)?]) => C.castVote(d, own(), judged(d, ...x).find((v) => v.text === text)!, side);
const held = () => [...pds.records.values()].map((r) => [r.record.text, r.record.vote]);

beforeEach(() => {
  stored.set("leksis.translations.v1", "{}");
  Object.assign(pds, { records: new Map(), calls: 0, down: false, hold: null });
  known = () => ({ state: "unknown" });
  connect(CAT);
});

test("a vote shows at once with the score it makes, is written once, and changing it writes over it", async () => {
  const d = { ...two, weight: 9.7 };
  press(d, "B", "for");
  assert.deepEqual(seen(d), [["A", 1, null], ["B", 10.7, "for"]], "before anything is written, and A keeps its score");
  press(d, "B", "against");
  assert.deepEqual(seen(d), [["A", 1, null], ["B", -8.7, "against"]]);
  press(d, "A", "for");
  await settle();
  assert.deepEqual(held(), [["B", "against"], ["A", "for"]], "one record for each version");
  assert.ok([...pds.records.values()].every((r) => parseVoteRecord(r.record)));
  assert.match([...pds.records.keys()][0]!, /^did:plc:cat\/inv\.gv\.1\.[a-z0-9]+$/);
  press(d, "B", "against");
  press(d, "A", "for");
  await settle();
  assert.deepEqual([held(), seen(d)], [[], [["A", 1, null], ["B", 1, null]]], "the same vote again takes it back");
});

test("changed while it is being sent: the last word is written after the first", async () => {
  let go = () => undefined as void;
  pds.hold = new Promise((r) => (go = r));
  press(two, "B", "for");
  await new Promise((r) => setTimeout(r, 5));
  press(two, "B", "for");
  assert.deepEqual(seen(two), [["A", 1, null], ["B", 1, null]]);
  go();
  await settle();
  assert.deepEqual(held(), []);
});

test("without a connection a vote waits, and can be taken back before it left", async () => {
  pds.down = true;
  press(two, "B", "against");
  await settle();
  assert.deepEqual([T.translations().obstacle, T.translations().votes.waiting.length, T.translations().waiting.length], ["offline", 1, 0]);
  press(two, "B", "against");
  pds.down = false;
  await settle();
  assert.deepEqual(held(), []);
});

test("logged out, a vote waits for a login; under another account it is only proposed", async () => {
  connect(null);
  press(two, "B", "for", undefined, null);
  await settle();
  assert.equal(pds.calls, 0);
  connect(BOB);
  assert.equal(T.translations().votes.unclaimed.length, 1);
  T.claimTranslations();
  await settle();
  assert.deepEqual([...pds.records.keys()].map((k) => k.split("/")[0]), [BOB]);
});

test("the API still knowing the former vote is not an answer about the new one", async () => {
  known = () => ({ state: "indexed", cid: "old" });
  press(two, "B", "for");
  await settle();
  await new Promise((r) => setTimeout(r, 1_700));
  assert.equal(own().length, 1, "still on its way");
  assert.notEqual(T.onItsWay("inv", "gv", 1), "");
  known = () => ({ state: "indexed", cid: "cid1" });
  await new Promise((r) => setTimeout(r, 2_200));
  assert.deepEqual([own().length, T.onItsWay("inv", "gv", 1)], [0, ""]);
  connect(null);
});

const said = (text: string, side: "for" | "against", key: string, weight: number, written = false) => ({ uri: `at://did:plc:cat/eu.leksis.vote/${key}`, text, vote: side, weight, ...(written && { written: true as const }) });

test("a vote counts for what it weighed when it arrived, and a new one for what it weighs now", () => {
  const d = sentence([{ ...version("A", ANA, "current"), score: 5.6 }], { weight: 9.7, votes: [said("A", "for", "former-key", 4.6)] });
  assert.deepEqual(seen(d), [["A", 5.6, "for"]]);
  press(d, "A", "against");
  assert.deepEqual(seen(d), [["A", -8.7, "against"]]);
  // Written before v0.41.0 under another key: that record goes.
  assert.deepEqual(own().map((x) => [x.key === "former-key", x.record.vote, x.remove === true]), [[true, "for", true], [false, "against", false]]);
});

test("without the weights, which only the account is told, a vote still shows, as a newcomer's", () => {
  const { weight: _, ...d } = { ...two, votes: [{ uri: `at://${CAT}/eu.leksis.vote/k`, text: "A", vote: "for" as const }] };
  assert.deepEqual(seen(d), [["A", 1, "for"], ["B", 1, null]]);
  press(d, "B", "for");
  assert.deepEqual(seen(d), [["A", 1, "for"], ["B", 2, "for"]]);
  press(d, "A", "against");
  assert.deepEqual(seen(d), [["A", -1, "against"], ["B", 2, "for"]]);
});

test("one's own version: writing it is a vote for it, which only a vote against changes", async () => {
  const d = sentence([version("A", CAT, "current")], { votes: [said("A", "for", "k", 1, true)] });
  assert.equal(press(d, "A", "for"), false, "nothing to take back");
  assert.deepEqual([own().length, judged(d)[0]!.yours, seen(d)], [0, true, [["A", 1, "for"]]]);
  press(d, "A", "against");
  assert.deepEqual(seen(d), [["A", -1, "against"]]);
  press(d, "A", "against");
  assert.deepEqual(seen(d), [["A", 1, "for"]]);
  await settle();
  assert.deepEqual(held(), []);
});

test("one's own text shows among the others before the API has it", () => {
  const d = sentence([{ ...version("A", ANA, "current"), score: 31.4 }, { ...version("B", BOB, "waiting"), score: 2 }], { weight: 9.7 });
  assert.deepEqual(judged(d, "Mine").map((v) => [v.text, v.score, v.side, v.yours, v.going]), [["A", 31.4, null, false, null], ["Mine", 9.7, "for", true, "waiting"], ["B", 2, null, false, null]]);
  assert.deepEqual(seen(d, "B"), [["A", 31.4, null], ["B", 11.7, "for"]], "the same text as somebody else's");
  // Beside one's former text, and any number of them.
  const mine = version("Old", CAT, "current");
  const votes = [said("Old", "for", "k", 1, true)];
  assert.deepEqual(seen(sentence([mine], { votes }), "New"), [["Old", 1, "for"], ["New", 1, "for"]]);
  assert.deepEqual(judged(sentence([mine], { votes }), ["New", "Newer", "New"]).map((v) => [v.text, v.yours, v.going]), [["Old", true, null], ["New", true, "waiting"], ["Newer", true, "waiting"]]);
  assert.deepEqual(seen(sentence([{ ...mine, agreements: 1, score: 2 }], { votes }), "New"), [["Old", 2, "for"], ["New", 1, "for"]]);
});

test("taking one's own version out: it goes at once with one's votes on it, and its records are deleted", async () => {
  const text = (key: string, t: string) => ({ ...said(t, "for", key, 1, true), uri: `at://${CAT}/eu.leksis.segment/${key}` });
  pds.records.set(`${CAT}/t1`, { cid: "x", record: {} as LeksisVoteRecord });
  const d = sentence([{ ...version("A", CAT, "current"), score: -1 }, version("B", CAT, "waiting")], { votes: [text("t1", "A"), text("t2", "A"), text("t3", "B"), said("A", "against", "v1", 1)] });
  C.withdrawVersion(d, own(), "A", CAT);
  assert.deepEqual(seen(d), [["B", 1, "for"]]);
  assert.deepEqual(own().map((x) => [x.key, x.written ?? false, x.remove]), [["v1", false, true], ["t1", true, true], ["t2", true, true]].sort());
  await settle();
  assert.equal(pds.records.size, 0);
  // Somebody else holds the same text: it stays, as theirs, less one's own vote for it.
  stored.set("leksis.translations.v1", "{}");
  const shared = sentence([{ ...version("A", CAT, "current"), authors: [CAT, BOB], score: 2 }], { votes: [text("t1", "A")] });
  C.withdrawVersion(shared, own(), "A", CAT);
  assert.deepEqual(judged(shared).map((v) => [v.text, v.score, v.side, v.yours]), [["A", 1, null, false]]);
});

test("which versions, in which order: those below 0 last, not those of another text of the files; none moves once shown", () => {
  const d = sentence([{ ...version("A", ANA, "current"), score: 3 }, version("B", BOB, "waiting"), { ...version("Z", BOB, "waiting"), score: -2.3 }, version("Code", BOB, "set-aside"), version("Old", BOB, "superseded")]);
  assert.deepEqual(judged(d).map((v) => v.text), ["A", "B", "Z"]);
  const v = (text: string, score: number) => ({ text, score, side: null, yours: false, going: null });
  assert.deepEqual(C.inOrder(["A", "B"], [v("B", 9), v("A", 3), v("C", 4), v("D", -1)]).map((x) => x.text), ["C", "A", "B", "D"]);
});

test("asking after an exercise: only when several versions wait for an answer", () => {
  assert.equal(C.ASK_WHICH_IS_BETTER, false, "switched off");
  const one = sentence([version("A", ANA, "current"), version("Z", BOB, "set-aside")]);
  assert.deepEqual([C.worthAsking(two, CAT, []), C.worthAsking(two, ANA, []), C.worthAsking(one, CAT, []), C.worthAsking({ ...two, closed: true }, CAT, [])], [true, false, false, false]);
  assert.equal(C.worthAsking({ ...two, votes: [said("A", "against", "k", 1)] }, CAT, []), false, "answered already");
});

test("a vote kept in the browser in its former shape is sent as a vote for the text it preferred", async () => {
  const record = { $type: "eu.leksis.vote", language: "gv", renders: { corpus: "inv", address: 1, language: "en", text: "Dog." }, preferred: "B", over: "A", createdAt: "2026-12-23T00:00:00.000Z" };
  stored.set("leksis.translations.v1", JSON.stringify({ votes: [{ id: "x", did: CAT, key: "inv.gv.1.pair", record, state: "waiting", at: 1 }] }));
  assert.deepEqual(seen(two), [["A", 1, null], ["B", 2, "for"]]);
  await settle();
  assert.deepEqual(held(), [["B", "for"]]);
});

test("the difference between two versions, by words", () => {
  const show = (a: string, b: string, l = "br") => difference(a, b, l).map((side) => side.map((p) => (p.own ? `[${p.text}]` : p.text)).join(""));
  assert.deepEqual(show("Ur c'hi bras.", "Ur gazh bras."), ["Ur [c'hi] bras.", "Ur [gazh] bras."]);
  assert.deepEqual(show("Same.", "Same."), ["Same.", "Same."]);
  assert.deepEqual(show("One big old dog", "One dog", "en"), ["One [big old ]dog", "One dog"]);
  for (const [a, b] of [["", "x"], ["猫が好き", "犬が好き"], ["a b c", "c b a"]] as const) {
    const [x, y] = difference(a, b, "ja");
    assert.deepEqual([x.map((p) => p.text).join(""), y.map((p) => p.text).join("")], [a, b], "nothing lost");
  }
});
