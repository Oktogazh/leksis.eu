process.env.TZ = "Europe/Paris";
import { test } from "node:test";
import assert from "node:assert/strict";
import { daysToNextLesson, dueLesson, listenedInFull, mergePlayed, nextLesson, ownEntry, MAX_PLAYED_RANGES, playedSeconds, type PlayedRange } from "@leksis/types";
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

const lessons = ["1", "2", "3", "4"].map((id) => ({ id }));
const due = (done: Record<string, string>, today: string, every: "day" | "week" | "free" = "day") =>
  dueLesson(lessons, { every }, done, new Date(today))?.id ?? null;

test("the first lesson is due at once, the next one the day after the last finished, in the learner's time zone", () => {
  assert.equal(due({}, "2026-12-22T12:00:00Z"), "1");
  // 23:30 in Paris on the 22nd; half an hour later is already the day after.
  const done = { "1": "2026-12-22T22:30:00.000Z" };
  assert.equal(due(done, "2026-12-22T22:59:00Z"), null);
  assert.equal(due(done, "2026-12-22T23:01:00Z"), "2");
  // Days missed do not add up: still one lesson.
  assert.equal(due(done, "2027-01-20T12:00:00Z"), "2");
  assert.equal(due(done, "2026-12-28T12:00:00Z", "week"), null);
  assert.equal(due(done, "2026-12-29T12:00:00Z", "week"), "2");
  assert.equal(due(done, "2026-12-22T22:31:00Z", "free"), "2");
});

test("the day after holds across a change of clocks", () => {
  assert.equal(daysToNextLesson("2026-10-24T20:00:00Z", "day", new Date("2026-10-25T20:00:00Z")), 0);
  assert.equal(daysToNextLesson("2026-10-25T00:30:00Z", "day", new Date("2026-10-25T22:30:00Z")), 1);
});

test("the next lesson follows the last one finished; skipped ones come at the end, then nothing", () => {
  assert.equal(nextLesson(lessons, { "3": at })?.id, "4");
  assert.equal(nextLesson(lessons, { "3": at, "1": later })?.id, "2");
  assert.equal(nextLesson(lessons, { "3": at, "4": later })?.id, "1");
  assert.equal(nextLesson(lessons, { "1": at, "2": at, "3": at, "4": at }), null);
  // A lesson since withdrawn from the course does not count.
  assert.equal(nextLesson(lessons, { "9": later })?.id, "1");
});

test("a course may be called constructor", () => {
  assert.equal(ownEntry({}, "constructor"), undefined);
  assert.equal(ownEntry(undefined, "x"), undefined);
});
