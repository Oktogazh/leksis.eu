// The rounds kept ahead for offline play (src/lib/learn-client.ts).
import { test } from "node:test";
import assert from "node:assert/strict";

const TEXT = "Bremañ em eus c'hoant deskiñ.";
const round = (key: string, start: number, end: number) => ({
  item: { kind: "segment", key, language: "br", text: TEXT, origin: null, difficulty: null },
  hint: null, hintLanguage: null, key: `s:${key}`, masks: [], isNew: true, learner: { r: 300, rd: 90, vol: 0.06 }, receivedAt: Date.now(),
  mask: { id: `word-part:${start}-${end}`, kind: "word-part", start, end, answers: ["x"], rating: { r: 0, rd: 350, vol: 0.06 }, plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: "" },
});
const ch = TEXT.indexOf("c'h");
// The first hides the apostrophe of c'h alone, as v0.35.0 allowed.
const kept = JSON.stringify({ reserve: { br: [round("old", ch + 1, ch + 2), round("good", ch + 3, ch + 5)] } });
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => (k.startsWith("leksis.learn") ? kept : null), setItem: () => undefined, removeItem: () => undefined } });
Object.defineProperty(globalThis, "navigator", { value: { onLine: false, languages: ["en"] }, configurable: true });

test("a gap kept by an older version, which the server would refuse, is passed over", async () => {
  const { nextRound } = await import("../src/lib/learn-client");
  assert.equal((await nextRound({ language: "br" }, []))?.item.key, "good");
  assert.equal(await nextRound({ language: "br" }, []), null);
});
