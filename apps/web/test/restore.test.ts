// Staying logged in: only a refusal, or logging out, ends a login (src/auth/restore.ts).
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});

const { forgetAccount, isRefusal, rememberAccount, rememberedAccount, restoreAccount } = await import("../src/auth/restore");
const DID = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const LIBRARY_KEY = "@@atproto/oauth-client-browser(sub)";

const offline = () => new Error("Load failed", { cause: new TypeError("Load failed") });
const refused = () => new Error("Session was revoked", { cause: Object.assign(new Error("invalid_grant"), { error: "invalid_grant", status: 400 }) });
const missing = () => new Error("The session was deleted by another process");
/** Once `seen` holds `n` steps (a slow machine takes its time), and a little after, for one too many. */
const settle = async (seen: string[] = [], n = 0) => {
  for (let i = 0; i < 400 && seen.length < n; i++) await new Promise((r) => setTimeout(r, 5));
  await new Promise((r) => setTimeout(r, 15));
};

/** Tries in order; the library drops its own note each time one fails. */
function run(answers: (() => Error | string)[], delay = () => 1) {
  const seen: string[] = [];
  let chance = () => {};
  const stop = restoreAccount<string>({
    open: async () => {
      seen.push("try");
      const answer = answers.shift()!();
      if (typeof answer === "string") return answer;
      stored.delete(LIBRARY_KEY);
      throw answer;
    },
    opened: (s) => seen.push(`opened ${s}`),
    waiting: () => seen.push("waiting"),
    over: () => seen.push("over"),
    onChance: (retry) => {
      chance = retry;
      return () => (chance = () => {});
    },
    delay,
  });
  return { seen, stop, chance: () => chance() };
}

const warn = console.warn;
beforeEach(() => {
  stored.clear();
  console.warn = () => {};
  return () => (console.warn = warn);
});

test("without a network the login is kept, and opens once it is back", async () => {
  stored.set(LIBRARY_KEY, DID); // Logged in before this version.
  const { seen } = run([offline, offline, () => "s"]);
  await settle(seen, 6);
  assert.deepEqual(seen, ["try", "waiting", "try", "waiting", "try", "opened s"]);
  assert.equal(rememberedAccount(), DID);
});

test("a tab opened after a failure still knows the account", async () => {
  stored.set(LIBRARY_KEY, DID);
  run([offline], () => 1e6).stop();
  await settle();
  assert.equal(stored.has(LIBRARY_KEY), false);
  assert.equal(rememberedAccount(), DID);
});

test("the network coming back does not wait for the delay", async () => {
  rememberAccount(DID);
  const { seen, chance, stop } = run([offline, () => "s"], () => 1e6);
  await settle(seen, 2);
  assert.deepEqual(seen, ["try", "waiting"]);
  chance();
  await settle(seen, 4);
  assert.deepEqual(seen.slice(2), ["try", "opened s"]);
  stop();
});

test("a refusal ends the login at once", async () => {
  rememberAccount(DID);
  const { seen } = run([refused]);
  await settle(seen, 2);
  assert.deepEqual(seen, ["try", "over"]);
  assert.equal(rememberedAccount(), null);
  assert.equal(isRefusal(offline()), false);
});

test("a session that is not found is looked for again, then given up", async () => {
  rememberAccount(DID);
  const { seen } = run([missing, missing, missing]);
  await settle(seen, 6);
  assert.deepEqual(seen, ["try", "waiting", "try", "waiting", "try", "over"]);
  assert.equal(rememberedAccount(), null);
});

test("nobody logged in: nothing is tried; logged out in another tab: the tries end", async () => {
  const none = run([]);
  await settle(none.seen, 1);
  assert.deepEqual(none.seen, ["over"]);
  rememberAccount(DID);
  const other = run([offline], () => 5);
  await new Promise((r) => setTimeout(r, 2));
  forgetAccount(DID);
  await settle(other.seen, 3);
  assert.deepEqual(other.seen, ["try", "waiting", "over"]);
});

test("a refusal does not forget an account logged in to meanwhile in another tab", async () => {
  rememberAccount(DID);
  const { seen } = run([() => { rememberAccount("did:plc:other"); return refused(); }]);
  await settle(seen, 2);
  assert.deepEqual(seen, ["try", "over"]);
  assert.equal(rememberedAccount(), "did:plc:other");
});

test("logged out in another tab while the session was opening: it is not shown, and its note does not come back", async () => {
  rememberAccount(DID);
  const { seen } = run([() => { forgetAccount(DID); stored.set(LIBRARY_KEY, DID); return "s"; }]);
  await settle(seen, 2);
  assert.deepEqual(seen, ["try", "over"]);
  assert.equal(rememberedAccount(), null);
});

test("another account logged in to while the session was opening: that one is opened", async () => {
  rememberAccount(DID);
  const { seen } = run([() => { rememberAccount("did:plc:other"); stored.set(LIBRARY_KEY, DID); return "first"; }, () => "other"]);
  await settle(seen, 3);
  assert.deepEqual(seen, ["try", "try", "opened other"]);
  assert.equal(rememberedAccount(), "did:plc:other");
});

test("logging out of one account leaves the other remembered", () => {
  rememberAccount("did:plc:other");
  stored.set(LIBRARY_KEY, "did:plc:other");
  forgetAccount(DID);
  assert.equal(rememberedAccount(), "did:plc:other");
});

test("a browser that keeps nothing still opens the session once", async () => {
  stored.set(LIBRARY_KEY, DID);
  const set = localStorage.setItem;
  localStorage.setItem = () => { throw new Error("refused"); };
  try {
    const { seen } = run([() => "s"]);
    await settle();
    assert.deepEqual(seen, ["try", "opened s"]);
  } finally {
    localStorage.setItem = set;
  }
});
