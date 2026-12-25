// What is asked of the API as the account itself (src/lib/account.ts, src/lib/corpus-client.ts): whose this
// browser's session is, and what one's own votes weigh.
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
  const me = { learner: "l", did: call.method === "PUT" ? ANA : null, known: [], hidden: [], languages: {}, courses: {} };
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

test("the server is told whose session it is, once; a failure is not an error, and is tried again", async () => {
  await L.fetchMe();
  calls = [];
  asAna = () => 503;
  await A.linkAccount(agent, ANA);
  assert.equal(L.localState().me!.did, null);
  asAna = () => 200;
  await A.linkAccount(agent, ANA);
  assert.deepEqual(calls.at(-1), { method: "PUT", path: "/learn/me/account", authorization: `Bearer ${ACCOUNT_METHODS.linkLearner}`, session: "s" });
  assert.equal(L.localState().me!.did, ANA);
  const before = calls.length;
  await A.linkAccount(agent, ANA);
  assert.equal(calls.length, before, "once");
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
