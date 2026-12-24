import assert from "node:assert/strict";
import { test } from "node:test";
import { chooseToJudge, sentenceDifficulty, type ToJudge } from "./judge";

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

test("of any difficulty, and in the order of the text", () => {
  assert.equal(draws(many, null).size, 40);
  assert.equal(chooseToJudge(many, null, "text")!.address, 1);
  assert.equal(chooseToJudge(many, 1000, "text")!.address, 17, "the first one near enough");
  assert.equal(chooseToJudge([at(4, 3000), at(5, 2900)], 100, "text")!.address, 4);
});
