// Logging out leaves nothing of the account's learning on the pages, and loses nothing
// (src/lib/learner-owner.ts, src/lib/learn-client.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEARNER_SESSION_HEADER } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, languages: ["en"] }, configurable: true });

const DID = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const me = (learner: string) => ({ learner, did: null, known: [], hidden: [], languages: {}, courses: {} });
const calls: { method: string; path: string; secret: string | null; body: unknown }[] = [];
let made = 0;
globalThis.fetch = (async (url: string | URL | Request, init: RequestInit = {}) => {
  const path = String(url).replace(/^.*\/api/, "");
  const secret = new Headers(init.headers).get(LEARNER_SESSION_HEADER);
  calls.push({ method: init.method ?? "GET", path, secret, body: init.body ? JSON.parse(String(init.body)) : undefined });
  const n = ++made;
  const answer = path === "/learn/sessions" ? { learner: `l${n}`, secret: `s${n}` } : path === "/learn/me/progress" ? { me: me("x"), progress: { of: secret } } : me("x");
  return new Response(JSON.stringify(answer), { status: 200, headers: { "content-type": "application/json" } });
}) as typeof fetch;

const L = await import("../src/lib/learn-client");
const settle = () => new Promise((r) => setTimeout(r, 20));

test("logged out, the pages hold nobody's levels; logging in again brings them back, with what was done meanwhile", async () => {
  L.connectLearner(DID);
  await L.fetchMe().catch(() => undefined);
  await L.http("GET", "/learn/me");
  const account = L.localState().secret;
  assert.ok(account);

  assert.equal(L.disconnectLearner(), true);
  assert.deepEqual([L.localState().secret, L.localState().me], [null, null]);
  assert.equal(L.disconnectLearner(), false, "nobody left to log out");

  await L.http("GET", "/learn/me");
  const visitor = L.localState().secret;
  assert.ok(visitor && visitor !== account, "a session of their own");

  calls.length = 0;
  L.connectLearner(DID);
  assert.equal(L.localState().secret, account);
  await settle();
  const joined = calls.filter((c) => c.path === "/learn/me/progress");
  assert.deepEqual(joined.map((c) => [c.secret, c.body]), [[visitor, { progress: null }], [account, { progress: { of: visitor } }]]);
  assert.deepEqual(L.localState().joining, []);
});
