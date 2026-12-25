// "Delete my Leksis data" (src/lib/delete-data.ts, ADR-0032): what goes, in which order, what is left here, and that a
// failure half-way can be tried again.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, LEARNER_SESSION_HEADER } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k),
    key: (i: number) => [...stored.keys()][i] ?? null, get length() { return stored.size; },
  },
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, languages: ["en"] }, configurable: true });
console.warn = console.error = () => undefined; // Failures are provoked here.

const ANA = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const BOB = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
let log: string[] = [];
let serverUp = true;
/** Collection → record keys on ANA's server. */
let repo: Map<string, string[]>;
let failAfter = Infinity;
/** Says yes and deletes nothing. */
let deaf = false;
let linked: string[] = [];
let sessions = 0;

globalThis.fetch = (async (address: string, init: RequestInit = {}) => {
  const url = new URL(address, "https://leksis.test");
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json" } });
  if (url.hostname !== "leksis.test") assert.fail(`the directory may name another server than the one logged in to: ${address}`);
  const path = url.pathname.replace(/^\/api/, "");
  const word = new Headers(init.headers).get("authorization");
  if (path === "/learn/me/data") {
    log.push(`${init.method} ${path} ${word}`);
    return serverUp ? json({}) : json({ error: "no" }, 503);
  }
  if (path === "/learn/me/account") linked.push(new Headers(init.headers).get(LEARNER_SESSION_HEADER)!);
  if (path === "/learn/me/progress") return json({ progress: null, me: { learner: "l", did: null, known: [], hidden: [], languages: {}, courses: {} } });
  if (path === "/learn/sessions") return json({ learner: "l", secret: `s${++sessions}` });
  return json({ learner: "l", did: null, known: [], hidden: [], languages: {}, courses: {}, secret: "s" });
}) as typeof fetch;

const agent = { com: { atproto: {
  server: { getServiceAuth: async ({ lxm }: { lxm: string }) => ({ data: { token: lxm } }) },
  repo: {
    describeRepo: async () => ({ data: { handle: "ana.test", collections: [...repo.keys()] } }),
    applyWrites: async ({ writes }: { writes: { collection: string; rkey: string }[] }) => {
      if (failAfter-- <= 0) throw new Error("no answer");
      log.push(`delete ${writes.length}`);
      if (deaf) return { data: {} };
      for (const w of writes) repo.set(w.collection, repo.get(w.collection)!.filter((k) => k !== w.rkey));
      return { data: {} };
    },
    putRecord: async () => assert.fail("nothing may be written again"),
    getRecord: async () => Promise.reject(Object.assign(new Error("none"), { error: "RecordNotFound" })),
    listRecords: async ({ collection, cursor }: { collection: string; cursor?: string }) => {
      const from = Number(cursor ?? 0);
      const keys = (repo.get(collection) ?? []).slice(from, from + 100);
      return { data: { records: keys.map((k) => ({ uri: `at://${ANA}/${collection}/${k}`, cid: k, value: {} })), ...(keys.length === 100 && { cursor: String(from + 100) }) } };
    },
  },
} } } as unknown as Agent;

const D = await import("../src/lib/delete-data");
const P = await import("../src/lib/practice");
const L = await import("../src/lib/learn-client");
const left = () => [...repo].filter(([, keys]) => keys.length).map(([c]) => c);

beforeEach(() => {
  log = [];
  serverUp = true;
  failAfter = Infinity;
  deaf = false;
  stored.clear();
  const many = (n: number) => Array.from({ length: n }, (_, i) => `k${i}`);
  repo = new Map([
    ["eu.leksis.progress", ["self"]], ["eu.leksis.practice", many(130)], ["eu.leksis.profile", ["self"]], ["eu.leksis.corpus.vote", many(3)],
    ["eu.leksis.entry", many(2)], ["app.bsky.feed.post", many(5)],
  ]);
});

test("the server first, then every record of Leksis and no other, then what this browser kept", async () => {
  L.connectLearner(ANA);
  await L.fetchMe();
  P.connectPractice(agent, ANA);
  await P.syncPractice();
  stored.set("leksis.practice.v1", JSON.stringify({ unsaved: { [ANA]: { "2026-12-24": { rounds: 1, lessons: [] } }, [BOB]: {} }, accounts: { [ANA]: { saved: {} }, [BOB]: { saved: {} } }, last: ANA }));
  const seen: { done: number; total: number }[] = [];
  await D.deleteLeksisData(agent, ANA, (p) => seen.push({ ...p }));
  const server = `DELETE /learn/me/data Bearer ${ACCOUNT_METHODS.deleteLearnerData}`;
  assert.deepEqual([log[0], log.at(-1), log.filter((x) => x === server).length], [server, server, 2], "again at the end, for what another tab brought back");
  assert.deepEqual(left(), ["app.bsky.feed.post"]);
  assert.deepEqual([seen.at(-1)!.done, seen.at(-1)!.total], [137, 137]);
  assert.deepEqual(JSON.parse(stored.get("leksis.practice.v1")!), { unsaved: { [BOB]: {} }, accounts: { [BOB]: { saved: {} } }, last: null }, "another account's stays");
  L.disconnectLearner();
  assert.ok(![...stored].some(([k, v]) => (k + v).includes(ANA)), [...stored].join("\n"));
  assert.equal(D.dataDeleted(), true);
});

test("without an answer from the server, no record is touched; a failure half-way is taken up again", async () => {
  serverUp = false;
  await assert.rejects(D.deleteLeksisData(agent, ANA, () => undefined));
  assert.equal(left().length, 6);
  serverUp = true;
  failAfter = 0;
  await assert.rejects(D.deleteLeksisData(agent, ANA, () => undefined));
  failAfter = Infinity;
  await D.deleteLeksisData(agent, ANA, () => undefined);
  assert.deepEqual(left(), ["app.bsky.feed.post"]);
});

test("after a failure, saving is off until they give up, then on again", async () => {
  P.connectPractice(agent, ANA);
  await P.syncPractice();
  serverUp = false;
  await assert.rejects(D.deleteLeksisData(agent, ANA, () => undefined));
  assert.equal(P.practiceView().place, "browser");
  D.resumeSaving();
  assert.equal(P.practiceView().place, "account");
  P.connectPractice(null, null);
  D.resumeSaving();
  assert.equal(P.practiceView().place, "browser", "once only, and never for somebody who left");
});

test("what was done logged out before coming back is linked to the account before it is deleted", async () => {
  linked = [];
  // The deletions before were not followed by a logout.
  L.connectLearner(ANA);
  L.disconnectLearner();
  L.connectLearner(ANA);
  await L.fetchMe();
  L.disconnectLearner();
  await L.fetchMe();
  L.connectLearner(ANA);
  const { secret, joining, joined } = L.localState();
  const others = [...joining, ...joined];
  assert.equal(others.length, 1);
  await D.deleteLeksisData(agent, ANA, () => undefined);
  assert.deepEqual(new Set(linked), new Set([secret, ...others]));
  L.disconnectLearner();
});

test("a collection longer than one listing, and a server that keeps what it was asked to delete", async () => {
  repo.set("eu.leksis.entry", Array.from({ length: 2100 }, (_, i) => `k${i}`));
  await D.deleteLeksisData(agent, ANA, () => undefined);
  assert.deepEqual(left(), ["app.bsky.feed.post"]);
  repo.set("eu.leksis.entry", ["k1"]);
  deaf = true;
  await assert.rejects(D.deleteLeksisData(agent, ANA, () => undefined), /keeps the records/);
});
