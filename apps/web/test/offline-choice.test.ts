// The server chooses the gap of a round (ADR-0047), that of a round kept ahead included: it is played offline and sent as it was given.
import { test } from "node:test";
import assert from "node:assert/strict";
import { learnerTarget, type AttemptRequest } from "@leksis/types";

const kept = new Map<string, string>();
const nav = { onLine: true, languages: ["en"] };
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } });
Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true });

const learner = { r: 700, rd: 90, vol: 0.06 };
const target = learnerTarget(learner.r);
/** As the server gives them: rated near the target, each with a new gap. */
const items = [target + 85, target - 40, target].map((difficulty, i) => ({
  kind: "segment", key: `s${i}`, language: "fr", text: "Les voisins regardent tranquillement la grande montagne.", origin: { corpus: "c", address: i }, difficulty,
}));
const gap = (i: number) => ({ id: `word-part:${5 + i}-${8 + i}`, kind: "word-part", start: 5 + i, end: 8 + i, answers: ["isi".slice(i) + "ns".slice(0, i)], rating: { r: target, rd: 350, vol: 0.06 }, stored: false });
const sent: AttemptRequest[] = [];
const asked: string[] = [];
let given = 0;
globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const path = String(url);
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
  if (path.endsWith("/learn/sessions")) return json({ secret: "s", learner: "l" });
  if (path.includes("/learn/next")) {
    asked.push(path);
    const i = given++ % items.length;
    return json({ item: items[i], gap: gap(i), hint: null, learner: { rating: learner, plays: 40 } });
  }
  if (path.endsWith("/learn/attempts")) {
    sent.push(JSON.parse(String(init?.body)) as AttemptRequest);
    return json({ attempt: "a", verdict: "correct", score: 1, solution: null, learner: { before: learner, after: learner }, stored: true });
  }
  throw new Error(path);
}) as typeof fetch;

test("rounds kept ahead and played offline reserve nothing, and their gap is sent as it was given", async () => {
  const { answer, fillReserve, localState, nextRound, synchronize } = await import("../src/lib/learn-client");
  await fillReserve({ language: "fr" }, []);
  assert.equal(localState().reserve.fr?.length, 3);
  assert.ok(asked.length >= 3 && asked.every((p) => p.includes("ahead=1")), "kept for later: nothing is reserved");
  nav.onLine = false;
  const played: { start: number; end: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const round = (await nextRound({ language: "fr" }, []))!;
    assert.ok(round.offline && round.isNew);
    assert.equal(round.item.difficulty, items[i]!.difficulty);
    assert.deepEqual([round.mask.start, round.mask.end], [5 + i, 8 + i]);
    await answer(round, round.mask.answers[0]!, false);
    played.push({ start: round.mask.start, end: round.mask.end });
  }
  assert.equal(await nextRound({ language: "fr" }, []), null);
  assert.equal(sent.length, 0);
  nav.onLine = true;
  await synchronize();
  assert.deepEqual(sent.map((a) => ({ key: a.item!.key, start: a.proposal!.start, end: a.proposal!.end })), played.map((p, i) => ({ key: `s${i}`, ...p })));
});
