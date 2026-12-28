// The first word of the welcome (src/lib/welcome-learner.ts, ADR-0052): nothing is sent, and only the word found, or skipped twice, goes on.
import { test } from "node:test";
import assert from "node:assert/strict";
import { firstGap } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v), removeItem: (k: string) => void stored.delete(k) },
});
Object.defineProperty(globalThis, "navigator", { value: { onLine: true }, configurable: true });
globalThis.fetch = () => assert.fail("nothing is asked of the server");
const { localState } = await import("../src/lib/learn-client");
const { welcomeLearner } = await import("../src/lib/welcome-learner");
type Round = Parameters<typeof welcomeLearner>[0];

const text = "Demat, penaos emañ kont ganit?";
const gap = firstGap(text, "br")!;
const round = {
  item: { kind: "segment", key: "k", language: "br", text, difficulty: 20 },
  hint: { language: "en", text: "Hello, how are you?" },
  key: "s:k",
  mask: { ...gap, id: "word-part:3-5", answers: [text.slice(gap.start, gap.end)], rating: { r: -80, rd: 350, vol: 0.06 } },
  isNew: true, learner: { r: 300, rd: 350, vol: 0.06 }, receivedAt: 0, hintLanguage: "en",
} as unknown as Round;

function visit() {
  const seen: string[] = [];
  return { seen, learner: welcomeLearner(round, { over: () => seen.push("over"), next: () => seen.push("next") }) };
}

test("the letters missing are the last of the first word", () => {
  assert.deepEqual([gap.start, gap.end], [3, 5]);
  const hidden = (t: string, l: string) => {
    const g = firstGap(t, l)!;
    return `${t.slice(0, g.start)}[${t.slice(g.start, g.end)}]`;
  };
  assert.equal(hidden("Mat ar jeu?", "br"), "Ma[t]", "a short word keeps all its letters but one");
  assert.equal(hidden("¡Hola! ¿Cómo estás?", "es"), "¡Hol[a]");
  assert.equal(hidden("Привіт, як справи?", "uk"), "Прив[іт]");
  assert.equal(hidden("مرحبا، كيف حالك؟", "ar"), "مرح[با]");
  assert.equal(firstGap("?!", "br"), null);
});

test("a wrong answer is tried again, as often as it takes, and the round stays the same", async () => {
  const { seen, learner } = visit();
  for (const helped of [false, true, true]) assert.equal((await learner.answer(round, "az", helped)).verdict, "retry");
  assert.equal(await learner.nextRound({ language: "br" }, []), round);
  assert.deepEqual(seen, []);
  assert.deepEqual(await learner.answer(round, "AT", true), { verdict: "correct", solution: "at", server: null });
  void learner.nextRound({ language: "br" }, []);
  assert.deepEqual(seen, ["over", "next"]);
});

test("skipped twice, the letters are shown and one goes on", async () => {
  const { seen, learner } = visit();
  assert.equal((await learner.answer(round, "?", false)).verdict, "retry");
  assert.deepEqual(await learner.answer(round, "?", true), { verdict: "wrong", solution: "at", server: null });
  assert.deepEqual(seen, ["over"]);
});

test("the language on screen is not the one chosen for good; the keyboard is", () => {
  const { learner } = visit();
  assert.equal(learner.localState().study, "br");
  learner.setPreference({ study: "fr", hint: "en" });
  assert.equal(learner.localState().study, "br");
  assert.equal(localState().study, null);
  assert.equal(localState().hint, "en");
});
