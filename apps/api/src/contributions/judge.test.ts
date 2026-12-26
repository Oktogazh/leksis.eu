import assert from "node:assert/strict";
import { test } from "node:test";
import { Database } from "arangojs";
import type { AccountVerifier } from "../account/verify";
import { chooseToJudge, drawNeed, goFirst, MOST_RATED, needOf, rateSome, sentenceDifficulty, type Need, type ToJudge } from "./judge";
import { contributionRoutes } from "./routes";

const at = (address: number, difficulty: number | null): ToJudge => ({ corpus: "c", address, difficulty });
const many = Array.from({ length: 40 }, (_, i) => at(i + 1, i * 50));
/** How often each address is given, over `n` draws. */
function draws(list: ToJudge[], level: number | null, n = 4000): Map<number, number> {
  let seed = 7;
  const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const out = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    const { address } = chooseToJudge(list, level, "mixed", rng)!;
    out.set(address, (out.get(address) ?? 0) + 1);
  }
  return out;
}

test("the difficulty of a sentence: played gaps, then its voters, then its corpus", () => {
  assert.equal(sentenceDifficulty({ gaps: [300, 401], voters: 900, graded: 100 }), 351);
  assert.equal(sentenceDifficulty({ gaps: [], voters: 900, graded: 100 }), 900);
  assert.equal(sentenceDifficulty({ gaps: [], voters: null, graded: 100 }), 100);
  assert.equal(sentenceDifficulty({ gaps: [], voters: null, graded: null }), null);
});

test("near the person's level, and one in five from anywhere", () => {
  const got = draws(many, 1000);
  const near = [...got].filter(([a]) => Math.abs(many[a - 1]!.difficulty! - 1000) <= 200).reduce((s, [, n]) => s + n, 0) / 4000;
  // One in five is drawn from the 40, 9 of which are near.
  assert.ok(Math.abs(near - (0.8 + 0.2 * (9 / 40))) < 0.03, String(near));
  assert.equal(got.size, 40, "every sentence can come");
});

test("without a near one: of unknown difficulty first, else the nearest", () => {
  const far = [at(1, 2000), at(2, null), at(3, 1900)];
  assert.ok(draws(far, 100).get(2)! > 3200);
  assert.ok(draws([at(1, 2000), at(2, 1900)], 100).size === 2);
  assert.equal(chooseToJudge([], 100, "mixed"), null);
});

test("what a vote is worth: close versions come most, one that was checked still comes", () => {
  assert.deepEqual(
    [needOf({ state: "translated" }, 0), needOf({ state: "to-verify" }, 3), needOf({ state: "translated" }, 3.1), needOf({ state: "to-verify" }, undefined), needOf({ state: "translated" }, undefined)],
    ["close", "close", "several", "unchecked", "checked"],
  );
  const shares = (there: Need[]) => {
    const got = new Map<string, number>();
    for (let i = 0; i < 1500; i++) { const n = drawNeed(new Set(there), () => (i + 0.5) / 1500)!; got.set(n, (got.get(n) ?? 0) + 1); }
    return there.map((n) => got.get(n));
  };
  assert.deepEqual(shares(["close", "several", "unchecked", "checked"]), [800, 400, 200, 100]);
  assert.deepEqual(shares(["unchecked", "checked"]), [1000, 500], "only those there are");
  assert.equal(drawNeed(new Set()), null);
});

test("the corpora that go first, as long as they have something left", () => {
  const works = [{ corpus: "a", priority: 1 }, { corpus: "b", priority: 2 }, { corpus: "c", priority: null }, { corpus: "d", priority: null }];
  const from = (...corpora: string[]) => goFirst(corpora.map((corpus) => ({ corpus })), works).map((x) => x.corpus);
  assert.deepEqual(from("c", "b", "a", "d", "a"), ["a", "a"]);
  assert.deepEqual(from("c", "b", "d"), ["b"]);
  assert.deepEqual(from("c", "d"), ["c", "d"]);
  assert.deepEqual(from(), []);
});

test("of any difficulty, and in the order of the text", () => {
  assert.equal(draws(many, null).size, 40);
  assert.equal(chooseToJudge(many, null, "text")!.address, 1);
  assert.equal(chooseToJudge(many, 1000, "text")!.address, 17, "the first one near enough");
  assert.equal(chooseToJudge([at(4, 3000), at(5, 2900)], 100, "text")!.address, 4);
});

/** A large corpus, its true difficulties, and how many were read. */
function large(n: number, difficulty: (i: number) => number | null, graded: (i: number) => number | null = () => null) {
  const list = Array.from({ length: n }, (_, i) => ({ ...at(i + 1, null), graded: graded(i) }));
  let read = 0;
  const rate = async (some: typeof list) => {
    read += some.length;
    return some.map((x) => ({ ...x, difficulty: difficulty(x.address - 1) }));
  };
  return { list, rate, read: () => read };
}

test("a large corpus is never rated whole, and the choice stays near the level, with one in five from anywhere", async () => {
  // One in ten is within 200 points of 1000.
  const c = large(4_000, (i) => (i * 37) % 4000);
  let near = 0;
  const seen = new Set<number>();
  for (let i = 0; i < 1000; i++) {
    const { address } = chooseToJudge(await rateSome(c.list, 1000, "mixed", 10, c.rate), 1000, "mixed", Math.random, c.list)!;
    seen.add(address);
    if (Math.abs((((address - 1) * 37) % 4000) - 1000) <= 200) near++;
  }
  assert.ok(Math.abs(near / 1000 - (0.8 + 0.2 * 0.1)) < 0.05, String(near));
  assert.ok(c.read() / 1000 <= 400, `${c.read() / 1000} rated a call`);
  assert.ok(seen.size > 300, `${seen.size} different ones`);
});

test("few near ones in a large corpus are found by what their corpus says, and rating stops at the most", async () => {
  const rare = (i: number) => (i % 4000 === 7 ? 1000 : 3000);
  const c = large(20_000, rare, rare);
  const some = await rateSome(c.list, 1000, "mixed", 10, c.rate);
  assert.equal(some.filter((x) => x.difficulty === 1000).length, 5);
  assert.equal(c.read(), MOST_RATED);
  // Nothing says how hard they are: still a sentence, and still no more than that.
  const unknown = large(20_000, () => null);
  assert.ok(chooseToJudge(await rateSome(unknown.list, 1000, "mixed", 10, unknown.rate), 1000, "mixed", Math.random, unknown.list));
  assert.equal(unknown.read(), MOST_RATED);
});

test("in the order of the text, the next near one, further than the first batch", async () => {
  const c = large(20_000, (i) => (i < 700 ? 3000 : 1000));
  assert.equal(chooseToJudge(await rateSome(c.list, 1000, "text", 1, c.rate), 1000, "text")!.address, 701);
  assert.equal(c.read(), 900);
});

test("the open choices are limited by address, all three together", async () => {
  // Refused for its language before the database is asked anything.
  const app = contributionRoutes(new Database({ url: "http://127.0.0.1:9" }), {} as AccountVerifier);
  const ask = async (path: string, from: string) => (await app.request(`/${path}?language=!`, { headers: { "x-forwarded-for": `9.9.9.9, ${from}` } })).status;
  for (let i = 0; i < 3_000; i++) assert.equal(await ask(["work", "judge", "write"][i % 3]!, "1.1.1.1"), 400);
  for (const path of ["work", "judge", "write"]) assert.equal(await ask(path, "1.1.1.1"), 429, path);
  assert.equal(await ask("work", "2.2.2.2"), 400, "another address goes on");
});
