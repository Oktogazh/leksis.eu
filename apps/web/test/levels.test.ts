// The level shown never goes back to an older one (src/lib/learn-client.ts), whatever the order in
// which a slow network delivers the server's answers.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Rating } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});
const network = { onLine: true };
Object.defineProperty(globalThis, "navigator", { value: network, configurable: true });
const C = await import("../src/lib/learn-client");

/** A server with one learner of one language: a right answer is worth 100. `hold` keeps an answer back. */
let level = 200;
let plays = 0;
let sent: Record<string, unknown> = {};
let hold: { path: string; until: Promise<void> } | null = null;
const rating = (): Rating => ({ r: level, rd: 300, vol: 0.06 });
const item = { kind: "segment", key: "a", language: "fr", text: "Le chat dort", difficulty: null, origin: null };
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const path = url.replace(/^\/api/, "").replace(/\?.*/, "");
  let body: unknown;
  if (path === "/learn/sessions") body = { learner: "l", secret: "s" };
  else if (path === "/learn/next") body = { item, gap: { id: "word-part:3-5", kind: "word-part", start: 3, end: 5, answers: ["ch"], rating: { r: 60, rd: 350, vol: 0.06 }, stored: false }, hint: null, learner: { rating: rating(), plays } };
  else if (path === "/learn/me") body = { learner: "l", did: null, known: [], hidden: [], languages: { fr: { rating: rating(), plays, lastPlayedAt: null } } };
  else if (path === "/learn/attempts") {
    sent = JSON.parse(String(init.body));
    const before = rating();
    level += 100;
    plays++;
    body = { attempt: String(plays), exercise: "s:a", maskId: "m", stored: true, verdict: "correct", score: 1, solution: "x", learner: { before, after: rating(), weight: 1 }, mask: { before, after: before } };
  } else throw new Error(`${init.method} ${path}`);
  if (hold?.path === path) await hold.until;
  return new Response(JSON.stringify(body));
}) as typeof fetch;

/** The levels shown, one after the other: on the page and in the language bar. */
let shown: string[] = [];
C.onLocalChange(() => {
  const { ratings, me } = C.localState();
  const now = `${ratings.fr?.r ?? "-"}/${me?.languages.fr?.rating.r ?? "-"}`;
  if (shown[shown.length - 1] !== now) shown.push(now);
});
const play = async () => C.answer((await C.nextRound({ language: "fr" }, []))!, "x", false);
/** Start `call`, let its answer leave the server, run `meanwhile`, then let the answer arrive. */
async function crossed(path: string, call: () => Promise<unknown>, meanwhile: () => Promise<unknown>) {
  let release = () => {};
  hold = { path, until: new Promise((ok) => (release = ok)) };
  const late = call();
  await new Promise((ok) => setTimeout(ok, 5));
  await meanwhile();
  release();
  await late;
  hold = null;
}

beforeEach(async () => {
  level = 200;
  plays = 0;
  hold = null;
  network.onLine = true;
  await C.fetchMe();
  shown = [];
});

test("two quick rounds: the level only goes up", async () => {
  await play();
  await play();
  await C.nextRound({ language: "fr" }, []);
  assert.deepEqual(shown, ["200/200", "300/300", "400/400"]);
});

test("the browser counts no points: it sends the answer alone, and shows the level the server gives", async () => {
  const round = (await C.nextRound({ language: "fr" }, []))!;
  const res = await C.answer(round, "x", false);
  assert.ok(!/"(r|rd|rating|target|level|weight)":/.test(JSON.stringify(sent)), JSON.stringify(sent));
  assert.deepEqual([res.server?.learner.before.r, res.server?.learner.after.r], [200, 300]);
  assert.equal(C.localState().ratings.fr!.r, 300);
});

test("a view of the learner read before a round and received after it does not bring the old level back", async () => {
  const round = (await C.nextRound({ language: "fr" }, []))!;
  await crossed("/learn/me", () => C.fetchMe(), () => C.answer(round, "x", false));
  assert.deepEqual(shown, ["200/200", "300/300"]);
  await C.fetchMe();
  assert.equal(shown[shown.length - 1], "300/300");
});

test("nor does a round asked for before the answer of another was in (language switched and back)", async () => {
  const round = (await C.nextRound({ language: "fr" }, []))!;
  await crossed("/learn/next", () => C.nextRound({ language: "fr" }, []), () => C.answer(round, "x", false));
  assert.equal(shown[shown.length - 1], "300/300");
  assert.ok(shown.indexOf("200/200", shown.indexOf("300/300")) === -1, shown.join(" "));
});

test("answers given offline bring the level up to date once sent, everywhere", async () => {
  await C.fillReserve({ language: "fr" }, []);
  network.onLine = false;
  const round = (await C.nextRound({ language: "fr" }, []))!;
  await C.answer(round, "x", false);
  assert.equal(C.localState().ratings.fr!.r, 200);
  network.onLine = true;
  await C.synchronize();
  assert.equal(shown[shown.length - 1], "300/300");
});
