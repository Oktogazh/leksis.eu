import { test } from "node:test";
import assert from "node:assert/strict";
import type { RatingPoint } from "@leksis/types";
import { thinHistory } from "./history";

const at = (minutes: number, r: number): RatingPoint => ({ at: new Date(Date.UTC(2026, 11, 1) + minutes * 60_000).toISOString(), r, rd: 100 });

test("a short history is kept whole", () => {
  const points = [at(0, 200), at(1, 260), at(5000, 300)];
  assert.deepEqual(thinHistory(points, 3), points);
});

test("a long history keeps the first round, the last round of each span of time, and the latest round", () => {
  // Two sessions of 500 rounds, ten days apart.
  const points = Array.from({ length: 1000 }, (_, i) => at(i < 500 ? i : 14_400 + i, i));
  const thin = thinHistory(points, 300);
  assert.ok(thin.length <= 300 && thin.length > 2, `${thin.length} points`);
  assert.equal(thin[0], points[0]);
  assert.equal(thin.at(-1), points.at(-1));
  assert.ok(thin.includes(points[499]!), "the end of the first session is kept");
  assert.deepEqual([...thin].sort((a, b) => a.at.localeCompare(b.at)), thin);
});

test("rounds received at the same instant do not break the thinning", () => {
  const points = Array.from({ length: 10 }, (_, i) => at(0, i));
  assert.deepEqual(thinHistory(points, 5), [points[0], points[9]]);
});
