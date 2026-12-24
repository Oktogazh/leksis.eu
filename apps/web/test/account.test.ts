// What is asked of the API as the account itself (src/lib/account.ts, src/lib/corpus-client.ts): leaving it on
// every device, and what one's own votes weigh.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, LEARNER_SESSION_HEADER } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, languages: ["en"] }, configurable: true });
console.warn = () => undefined; // Failures are provoked here.

const ANA = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
let calls: { method: string; path: string; authorization: string | null; session: string | null }[] = [];
/** The API's answer to a request that carries the account's word. */
let asAna: (path: string) => number = () => 200;
globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  const call = { method: init.method ?? "GET", path: url.replace(/^.*\/api/, ""), authorization: headers.get("authorization"), session: headers.get(LEARNER_SESSION_HEADER) };
  calls.push(call);
  const status = call.authorization ? asAna(call.path) : 200;
  const me = { learner: "l", did: call.method === "PUT" ? ANA : null, named: call.method === "PUT" && call.path === "/learn/me/name" ? ANA : null, known: [], hidden: [], languages: {}, courses: {} };
  const body = call.path === "/learn/sessions" ? { learner: "l", secret: "s" } : call.path.startsWith("/learn/") ? me : { of: call.authorization };
  return new Response(JSON.stringify(status === 200 ? body : { error: "no" }), { status });
}) as typeof fetch;
let vouches: () => Promise<void> = async () => undefined;
const agent = { com: { atproto: { server: { getServiceAuth: async ({ lxm }: { lxm: string }) => {
  await vouches();
  return { data: { token: lxm } };
} } } } } as unknown as Agent;

const A = await import("../src/lib/account");
const L = await import("../src/lib/learn-client");
const { fetchSentence } = await import("../src/lib/corpus-client");
beforeEach(() => {
  calls = [];
  asAna = () => 200;
  vouches = async () => undefined;
});

test("leaving the account asks for all its sessions, even from a browser whose own is not attached", async () => {
  await L.fetchMe();
  assert.equal(L.localState().me!.did, null);
  calls = [];
  await A.unlinkAccount(agent);
  assert.deepEqual(calls, [{ method: "DELETE", path: "/learn/me/account", authorization: `Bearer ${ACCOUNT_METHODS.unlinkLearner}`, session: null }]);
  assert.equal(await A.linkAccount(agent, ANA, false), "done");
  assert.equal(L.localState().me!.did, ANA);
  await A.unlinkAccount(agent);
  assert.equal(L.localState().me!.did, null);
  asAna = () => 503;
  await assert.rejects(A.unlinkAccount(agent), "a failure is told: it is tried again");
});

test("votes weigh 1 again: asked with its own word; taken back elsewhere, never given back by itself", async () => {
  await L.fetchMe();
  calls = [];
  assert.equal(await A.linkAccount(agent, ANA, true), "gone");
  assert.deepEqual(calls, []);
  assert.equal(await A.linkAccount(agent, ANA, false), "done");
  assert.equal(await A.showName(agent, ANA, false), "done");
  await A.linkAccount(agent, ANA, true);
  assert.equal(calls.length, 2, "once");
  await A.stopWeighing(agent);
  assert.deepEqual(calls.at(-1), { method: "DELETE", path: "/learn/me/weight", authorization: `Bearer ${ACCOUNT_METHODS.stopWeighing}`, session: null });
  assert.deepEqual([L.localState().me!.did, L.localState().me!.named], [null, ANA], "the name is another agreement");
  asAna = () => 503;
  assert.equal(await A.linkAccount(agent, ANA, false), null);
  await assert.rejects(A.stopWeighing(agent), "tried again later");
});

test("the name shown to the owners of courses: asked with its own word and this session, never given back by itself", async () => {
  await L.fetchMe();
  calls = [];
  assert.equal(await A.showName(agent, ANA, true), "gone");
  assert.deepEqual(calls, []);
  assert.equal(await A.showName(agent, ANA, false), "done");
  assert.deepEqual(calls, [{ method: "PUT", path: "/learn/me/name", authorization: `Bearer ${ACCOUNT_METHODS.showLearnerName}`, session: "s" }]);
  assert.equal(await A.showName(agent, ANA, true), "done");
  assert.equal(calls.length, 1, "once");
  await A.hideName(agent);
  assert.deepEqual([calls.at(-1)!.method, calls.at(-1)!.path, calls.at(-1)!.authorization], ["DELETE", "/learn/me/name", `Bearer ${ACCOUNT_METHODS.hideLearnerName}`]);
  assert.equal(L.localState().me!.named, null);
  asAna = () => 503;
  assert.equal(await A.showName(agent, ANA, false), null);
  await assert.rejects(A.hideName(agent), "tried again later");
});

test("what one's votes weigh is asked for by the account; without it, the sentence still shows", async () => {
  const read = (self: Agent | null) => fetchSentence("inv", "gv", 1, null, [], ANA, 0, self) as Promise<unknown>;
  const said = () => calls.map((c) => c.authorization);
  assert.deepEqual([await read(agent), said()], [{ of: `Bearer ${ACCOUNT_METHODS.getOwnVotes}` }, [`Bearer ${ACCOUNT_METHODS.getOwnVotes}`]]);
  calls = [];
  await read(null);
  assert.deepEqual(said(), [null]);
  for (const trouble of [401, 429, 503]) {
    calls = [];
    asAna = () => trouble;
    assert.deepEqual(await read(agent), { of: null }, String(trouble));
  }
  asAna = () => 200;
  // Its login is over, or its server does not answer.
  for (const status of [400, 1]) {
    calls = [];
    vouches = async () => Promise.reject(Object.assign(new Error("no"), { status }));
    assert.deepEqual([await read(agent), said()], [{ of: null }, [null]]);
  }
  vouches = async () => undefined;
  calls = [];
  asAna = () => 404;
  await assert.rejects(read(agent));
  assert.equal(calls.length, 1, "no such sentence: not asked twice");
});
