import { test } from "node:test";
import assert from "node:assert/strict";
import { listenedInFull, mergePlayed, MAX_PLAYED_RANGES, playedSeconds, type PlayedRange } from "@leksis/types";
import { nextProgress } from "./progress";

const at = "2026-12-22T20:00:00.000Z";
const later = "2026-12-23T20:00:00.000Z";
const req = (played: PlayedRange[], finished = false) => ({ played, finished });

test("stretches are sorted, joined, kept inside the recording, and merging again changes nothing", () => {
  const merged = mergePlayed([[50, 60], [0, 10], [10.3, 20], [55, 200], [30, 30], [40, 35], [-5, 2]], 100);
  assert.deepEqual(merged, [[0, 20], [50, 100]]);
  assert.deepEqual(mergePlayed(merged, 100), merged);
  assert.equal(playedSeconds(merged), 70);
});

test("the number of stretches kept is bounded", () => {
  const many = Array.from({ length: 500 }, (_, i): PlayedRange => [i * 10, i * 10 + (i % 2 ? 5 : 1)]);
  const merged = mergePlayed(many, 10_000);
  assert.equal(merged.length, MAX_PLAYED_RANGES);
  assert.ok(merged.every(([a, b]) => b - a === 5));
});

test("in full means 95 % of the seconds; hearing the same ones twice, or jumping to the end, does not count", () => {
  assert.equal(listenedInFull(mergePlayed([[0, 94.9]], 100), 100), false);
  assert.equal(listenedInFull(mergePlayed([[0, 95]], 100), 100), true);
  assert.equal(listenedInFull(mergePlayed([[0, 60], [0, 60]], 100), 100), false);
  assert.equal(listenedInFull(mergePlayed([[0, 5], [98, 100]], 100), 100), false);
});

test("several sittings add up to a lesson listened to, and its date then stays", () => {
  const first = nextProgress(undefined, req([[0, 50]]), 100, at);
  assert.deepEqual(first, { openedAt: at, listened: false, doneAt: null, played: [[0, 50]] });
  const second = nextProgress(first, req([[50, 97]]), 100, later);
  assert.deepEqual(second, { openedAt: at, listened: true, doneAt: later, played: [] });
  assert.deepEqual(nextProgress(second, req([[0, 3]]), 100, "2027-01-01T00:00:00.000Z"), second);
});

test("saying so ends a lesson without counting as listened, with or without a recording", () => {
  const read = nextProgress(undefined, req([[0, 10]], true), 100, at);
  assert.deepEqual([read.listened, read.doneAt, read.played], [false, at, [[0, 10]]]);
  // Listening to it afterwards still counts, and does not move the date.
  const heard = nextProgress(read, req([[10, 100]]), 100, later);
  assert.deepEqual([heard.listened, heard.doneAt], [true, at]);
  assert.deepEqual(nextProgress(undefined, req([[0, 10]], true), null, at), { openedAt: at, listened: false, doneAt: at, played: [] });
});
