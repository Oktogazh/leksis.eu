// Votes on their way (src/lib/translations.ts), what a choice amounts to (src/lib/choosing.ts), and the
// difference shown between two versions (src/lib/text-diff.ts).
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { parseVoteRecord, voteKey, type ContributionStatus, type LeksisVoteRecord, type SentenceResponse, type SentenceVersion } from "@leksis/types";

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
  corpus: "inv", language: "gv", neighbours: [], versions, history: [], others: [], sourceLanguage: "en", licence: null, owner: null, closed: false, votes: [], effects: [], ...over,
});
const two = sentence([version("A", ANA, "current"), version("B", BOB, "waiting")]);
const own = () => T.ownVotes("inv", "gv", 1);
const held = () => [...pds.records.values()].map((r) => [r.record.text, r.record.vote]);

beforeEach(() => {
  stored.set("leksis.translations.v1", "{}");
  Object.assign(pds, { records: new Map(), calls: 0, down: false, hold: null });
  known = () => ({ state: "unknown" });
  connect(CAT);
});

test("a choice shows at once, is written once, and two quick ones leave the last", async () => {
  C.choose(two, own(), "B");
  assert.equal(C.presentChoice(two, own()), "B", "before anything is written");
  C.choose(two, own(), "A");
  await settle();
  assert.deepEqual(held(), [["A", "for"]], "the first one was withdrawn");
  assert.ok([...pds.records.values()].every((r) => parseVoteRecord(r.record)));
  assert.match([...pds.records.keys()][0]!, /^did:plc:cat\/inv\.gv\.1\.[a-z0-9]+$/);
  C.choose(two, own(), "A");
  await settle();
  assert.equal(pds.records.size, 1);
});

test("changed while it is being sent: the last word is written after the first", async () => {
  let go = () => undefined as void;
  pds.hold = new Promise((r) => (go = r));
  C.choose(two, own(), "B");
  await new Promise((r) => setTimeout(r, 5));
  C.withdraw(two, own());
  assert.equal(C.presentChoice(two, own()), null);
  go();
  await settle();
  assert.deepEqual(held(), []);
});

test("without a connection a choice waits, and can be taken back before it left", async () => {
  pds.down = true;
  C.choose(two, own(), "B");
  await settle();
  assert.deepEqual([T.translations().obstacle, T.translations().votes.waiting.length, T.translations().waiting.length], ["offline", 1, 0]);
  C.withdraw(two, own());
  pds.down = false;
  await settle();
  assert.deepEqual(held(), []);
});

test("logged out, a choice waits for a login; under another account it is only proposed", async () => {
  connect(null);
  C.choose(two, own(), "B");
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
  C.choose(two, own(), "B");
  await settle();
  await new Promise((r) => setTimeout(r, 1_700));
  assert.equal(own().length, 1, "still on its way");
  assert.notEqual(T.onItsWay("inv", "gv", 1), "");
  known = () => ({ state: "indexed", cid: "cid1" });
  await new Promise((r) => setTimeout(r, 2_200));
  assert.deepEqual([own().length, T.onItsWay("inv", "gv", 1)], [0, ""]);
  connect(null);
});

test("what is offered: every open version, or the only one if it is someone else's and to verify", () => {
  const texts = (d: SentenceResponse, did: string | null, choice: string | null = null) => C.versionsToChoose(d, did, choice).map((v) => v.text);
  assert.deepEqual(texts(two, CAT), ["A", "B"]);
  const one = sentence([version("A", ANA, "current"), version("Z", BOB, "set-aside")]);
  assert.deepEqual([texts(one, CAT), texts(one, null), texts(one, ANA)], [["A"], ["A"], []]);
  const verified = { ...one, state: "translated" as const };
  assert.deepEqual([texts(verified, CAT), texts(verified, CAT, "A")], [[], ["A"]], "a choice made can be taken back");
  assert.equal(C.ASK_WHICH_IS_BETTER, false, "switched off");
  assert.deepEqual([C.worthAsking(two, CAT, []), C.worthAsking(two, ANA, []), C.worthAsking(one, CAT, []), C.worthAsking({ ...two, closed: true }, CAT, [])], [true, false, false, false]);
  assert.equal(C.worthAsking({ ...two, votes: [{ uri: "at://x/eu.leksis.vote/k", text: "A", vote: "for", source: "Dog." }] }, CAT, []), false, "answered already");
});

test("a new choice takes the place of the former one, whatever the key of its record", async () => {
  // Written before v0.41.0, when a vote named two versions.
  const votes = [{ uri: "at://did:plc:cat/eu.leksis.vote/inv.gv.1.pair", text: "B", vote: "for" as const, source: "Dog." }];
  const d = sentence([version("B", BOB, "current"), version("A", ANA, "waiting")], { votes });
  assert.equal(C.presentChoice(d, []), "B");
  C.choose(d, [], "A");
  const key = voteKey({ language: "gv", renders: { corpus: "inv", address: 1, language: "en", text: "Dog." }, text: "A" });
  assert.deepEqual(own().map((x) => [x.key, x.record.text, x.remove === true]), [["inv.gv.1.pair", "B", true], [key, "A", false]]);
  assert.equal(C.presentChoice(d, own()), "A");
  C.withdraw(d, own());
  assert.equal(C.presentChoice(d, own()), null);
  await settle();
  assert.deepEqual(held(), []);
});

test("votes against, and votes on versions set aside, are left alone by a choice", () => {
  const vote = (text: string, side: "for" | "against", key: string) => ({ uri: `at://did:plc:cat/eu.leksis.vote/${key}`, text, vote: side, source: "Dog." });
  const d = sentence([version("A", ANA, "current"), version("B", BOB, "waiting"), version("Z", BOB, "set-aside")], { votes: [vote("A", "against", "k1"), vote("Z", "for", "k2")] });
  assert.equal(C.presentChoice(d, []), null);
  C.choose(d, [], "B");
  assert.deepEqual(own().map((x) => [x.record.text, x.record.vote, x.remove === true]), [["B", "for", false]]);
});

test("a vote kept in the browser in its former shape is sent as a vote for the text it preferred", async () => {
  const record = { $type: "eu.leksis.vote", language: "gv", renders: { corpus: "inv", address: 1, language: "en", text: "Dog." }, preferred: "B", over: "A", createdAt: "2026-12-23T00:00:00.000Z" };
  stored.set("leksis.translations.v1", JSON.stringify({ votes: [{ id: "x", did: CAT, key: "inv.gv.1.pair", record, state: "waiting", at: 1 }] }));
  assert.equal(C.presentChoice(two, own()), "B");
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
