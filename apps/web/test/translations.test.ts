// The outbox of translations (src/lib/translations.ts) against an in-memory PDS: no text may be lost
// or written twice, whatever happens to the connection or to the login.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { parseSegmentRecord, segmentRecord, voteRecord, type ContributionStatus, type LeksisSegmentRecord } from "@leksis/types";

const stored = new Map<string, string>();
const tab = new Map<string, string>();
const storage = (m: Map<string, string>) => ({ value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } });
let full = false;
const local = storage(stored).value;
Object.defineProperty(globalThis, "localStorage", { value: { ...local, setItem: (k: string, v: string) => {
  if (full) throw new Error("QuotaExceededError");
  local.setItem(k, v);
} } });
Object.defineProperty(globalThis, "sessionStorage", storage(tab));
Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"] }, configurable: true });
console.warn = () => undefined; // Failures are provoked here.
const T = await import("../src/lib/translations");

type Trouble = "down" | "lost" | "expired" | "refused" | undefined;
const pds = { records: new Map<string, LeksisSegmentRecord>(), puts: 0, trouble: undefined as Trouble };
const agent = {
  com: { atproto: { repo: { putRecord: async ({ repo, rkey, record }: { repo: string; rkey: string; record: LeksisSegmentRecord }) => {
    pds.puts++;
    const { trouble } = pds;
    if (trouble === "down") throw Object.assign(new Error("fetch failed"), { status: 1 });
    if (trouble === "expired") throw Object.assign(new Error("over"), { status: 400, error: "ExpiredToken" });
    if (trouble === "refused") throw Object.assign(new Error("Invalid record"), { status: 400, error: "InvalidRequest" });
    pds.records.set(`${repo}/${rkey}`, structuredClone(record));
    if (trouble === "lost") throw Object.assign(new Error("timeout"), { status: 1 });
  }, deleteRecord: async ({ repo, rkey }: { repo: string; rkey: string }) => void pds.records.delete(`${repo}/${rkey}`) } } },
} as unknown as Agent;

let statuses: (uri: string) => Partial<ContributionStatus> = () => ({ state: "unknown" });
const connect = (did: string | null) => T.connectTranslations(did ? agent : null, did, async (uris) => uris.map((uri) => ({ uri, state: "unknown", ...statuses(uri) })));
const say = (address: number, text: string, replaces?: string) =>
  T.saveTranslation(segmentRecord({ text, language: "gv", renders: { corpus: "inv", address, language: "en", text: `S${address}` }, replaces }), !replaces, "CC-BY-SA-4.0");
const written = () => [...pds.records.values()].map((r) => r.text);
const settle = async () => {
  await T.send();
  await T.send();
};
const ANA = "did:plc:ana", BOB = "did:plc:bob";

beforeEach(() => {
  stored.set("leksis.translations.v1", "{}"); // An empty storage would leave what the page holds in memory.
  tab.clear();
  Object.assign(pds, { records: new Map(), puts: 0, trouble: undefined });
  statuses = () => ({ state: "unknown" });
  connect(null);
});

test("a saved text shows at once, is written once, and in the order of the saves", async () => {
  connect(ANA);
  for (let i = 1; i <= 20; i++) say(i, `T${i}`);
  assert.equal(T.ownText("inv", "gv", 20)?.text, "T20", "before anything is written");
  await settle();
  assert.deepEqual(written(), Array.from({ length: 20 }, (_, i) => `T${i + 1}`));
  assert.equal(pds.puts, 20);
  assert.equal(T.ownText("inv", "gv", 20)?.state, "written");
  const keys = [...pds.records.keys()].map((k) => k.split("/")[1]!);
  assert.deepEqual([...keys].sort(), keys, "keys follow the time");
  assert.ok(keys.every((k) => /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/.test(k)), keys[0]);
  assert.ok([...pds.records.values()].every((r) => parseSegmentRecord(r)));
});

test("without a connection nothing is lost; an answer that never came does not double the text", async () => {
  connect(ANA);
  pds.trouble = "lost";
  say(1, "one");
  await settle();
  assert.equal(T.translations().obstacle, "offline");
  pds.trouble = "down";
  say(2, "two");
  await settle();
  assert.equal(T.translations().waiting.length, 2);
  pds.trouble = undefined;
  await settle();
  assert.deepEqual(written(), ["one", "two"]);
  assert.equal(T.translations().waiting.length, 0);
  assert.equal(T.translations().obstacle, null);
});

test("each text is one more version, before it left as after; the same one twice is one", async () => {
  connect(ANA);
  Object.defineProperty(globalThis, "navigator", { value: { onLine: false, languages: ["en"] }, configurable: true });
  say(1, "wun");
  say(1, "one", "wun");
  await settle();
  assert.equal(pds.puts, 0, "known to be offline: not even tried");
  Object.defineProperty(globalThis, "navigator", { value: { languages: ["en"] }, configurable: true });
  await settle();
  assert.deepEqual(written(), ["wun", "one"]);
  say(1, "One", "one");
  say(1, "One", "one");
  await settle();
  assert.deepEqual(written(), ["wun", "one", "One"]);
  assert.equal([...pds.records.values()][2]!.replaces, "one");
  assert.deepEqual(T.ownTexts("inv", "gv", 1).map((x) => x.text), ["wun", "one", "One"]);
});

test("a text taken out: before it left nothing is written, after it left its record is deleted", async () => {
  const about = (text: string) => voteRecord({ language: "gv", renders: { corpus: "inv", address: 1, language: "en", text: "S1" }, text, vote: "for" });
  connect(ANA);
  pds.trouble = "lost";
  say(1, "sent");
  await settle();
  say(1, "never sent");
  T.withdrawText(about("never sent"), []);
  T.withdrawText(about("sent"), []);
  assert.deepEqual(T.ownTexts("inv", "gv", 1), []);
  assert.notEqual(T.onItsWay("inv", "gv", 1), "");
  pds.trouble = undefined;
  await settle();
  assert.deepEqual(written(), []);
});

test("logged out, texts wait: they go with the login asked for here, and are only proposed to another", async () => {
  say(1, "one");
  await settle();
  assert.equal(pds.puts, 0);
  connect(BOB);
  await settle();
  assert.equal(pds.puts, 0, "Bob logged in from somewhere else");
  assert.equal(T.translations().unclaimed.length, 1);
  connect(null);
  T.loginAsked();
  connect(ANA);
  await settle();
  assert.deepEqual([...pds.records.keys()].map((k) => k.split("/")[0]), [ANA]);
});

test("a login asked for here and given up no longer takes the texts", async () => {
  for (const giveUp of [T.loginDropped, () => connect(null)]) {
    say(1, "one");
    T.loginAsked();
    giveUp();
    connect(BOB);
    await settle();
    assert.equal(pds.puts, 0);
    assert.equal(T.translations().unclaimed.length, 1);
    connect(null);
  }
});

test("a full storage loses no text", async () => {
  connect(ANA);
  say(1, "one");
  full = true;
  try {
    say(2, "two");
    assert.equal(T.ownText("inv", "gv", 2)?.text, "two");
    await settle();
    assert.deepEqual(written(), ["one", "two"]);
  } finally {
    full = false;
  }
  say(3, "three");
  await settle();
  assert.match(stored.get("leksis.translations.v1")!, /three/);
  assert.deepEqual(written(), ["one", "two", "three"], "none sent twice");
});

test("a login that is over keeps the texts for the same account", async () => {
  connect(ANA);
  pds.trouble = "expired";
  say(1, "one");
  await settle();
  assert.equal(T.translations().obstacle, "expired");
  pds.trouble = undefined;
  connect(BOB);
  await settle();
  assert.equal(pds.records.size, 0, "not under Bob's name");
  assert.equal(T.ownText("inv", "gv", 1), null, "nor shown as his");
  connect(ANA);
  await settle();
  assert.deepEqual(written(), ["one"]);
});

test("a text the PDS refuses does not hold the others back, and can be corrected", async () => {
  connect(ANA);
  pds.trouble = "refused";
  say(1, "one");
  await settle();
  const [sent] = T.translations().problems;
  assert.equal(sent?.reason, "Invalid record");
  pds.trouble = undefined;
  say(2, "two");
  await settle();
  assert.deepEqual(written(), ["two"]);
  T.dismiss(sent!.id, true);
  assert.equal(T.draft(T.placeOf("inv", "gv", 1)), "one", "back in the field");
  assert.equal(T.translations().problems.length, 0);
});

test("once Leksis has it, the text leaves the outbox and still shows; a refusal says why", async () => {
  connect(ANA);
  statuses = (uri) => (uri.endsWith(first) ? { state: "indexed", version: "waiting" } : { state: "refused", reason: "closed" });
  let first = "";
  say(1, "one", "former");
  say(2, "two");
  first = T.translations().outbox[0]!.id;
  await settle();
  await new Promise((r) => setTimeout(r, 1_700));
  assert.deepEqual({ ...T.ownText("inv", "gv", 1), id: "" }, { text: "one", id: "", state: "indexed", version: "waiting" });
  assert.equal(T.ownText("inv", "gv", 2), null);
  assert.deepEqual(T.translations().outbox.map((x) => [x.state, x.reason]), [["refused", "closed"]]);
  connect(null);
});

test("drafts, the place and the choices are kept", () => {
  const place = T.placeOf("inv", "gv", 3);
  T.keepDraft(place, "half a sen");
  T.stopAt("inv", "gv", 3);
  T.chooseReadLanguage("fr");
  assert.equal(T.wasTold("CC-BY-SA-4.0"), false);
  assert.equal(T.draft(place), "half a sen");
  say(3, "whole");
  assert.equal(T.draft(place), null);
  assert.deepEqual([T.stoppedAt("inv", "gv"), T.readLanguage(), T.translatedLanguages(), T.wasTold("CC-BY-SA-4.0"), T.wasTold(null)], [3, "fr", ["gv"], true, false]);
});
