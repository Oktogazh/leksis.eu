process.env.TZ = "Europe/Paris";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  addPractice,
  LEKSIS_PRACTICE_COLLECTION,
  MAX_PRACTICE_LESSONS,
  mergePracticeDays,
  parsePracticeRecord,
  practiceDate,
  practiceLevel,
  practiceStreak,
  practiceWeeks,
  shiftPracticeDate,
  subtractPractice,
  type PracticeDay,
} from "@leksis/types";

const rounds = (n: number): PracticeDay => ({ rounds: n, lessons: [] });
const lesson = (id: string, listened = false) => ({ plugin: "fluens", lesson: id, listened });

test("two parts of a day add their rounds and list a lesson once", () => {
  assert.deepEqual(addPractice({ rounds: 3, lessons: [lesson("1", true), lesson("2")] }, { rounds: 4, lessons: [lesson("1"), lesson("2", true), lesson("3")] }), {
    rounds: 7,
    lessons: [lesson("1", true), lesson("2", true), lesson("3")],
  });
  assert.deepEqual(mergePracticeDays({ a: rounds(1) }, undefined, { a: rounds(2), b: rounds(5) }), { a: rounds(3), b: rounds(5) });
});

test("adding never changes its inputs, and never passes what a record can hold", () => {
  const a: PracticeDay = { rounds: 0, lessons: [lesson("1")] };
  addPractice(a, { rounds: 0, lessons: [lesson("1", true)] });
  assert.deepEqual(a.lessons, [lesson("1")]);
  const many = (from: number, listened: boolean) => ({ rounds: 0, lessons: Array.from({ length: 80 }, (_, i) => lesson(String(from + i), listened)) });
  const full = addPractice(many(0, false), many(100, true));
  assert.equal(full.lessons.length, MAX_PRACTICE_LESSONS);
  assert.equal(full.lessons.filter((l) => l.listened).length, 80);
  assert.ok(parsePracticeRecord({ $type: LEKSIS_PRACTICE_COLLECTION, date: "2026-12-24", ...full, createdAt: "2026-12-24T10:00:00.000Z" }));
});

test("once a part is saved, only what came after it is left", () => {
  const sent = { rounds: 3, lessons: [lesson("1"), lesson("2", true)] };
  assert.equal(subtractPractice(sent, sent), null);
  assert.deepEqual(subtractPractice({ rounds: 5, lessons: [lesson("1", true), lesson("2", true), lesson("3")] }, sent), { rounds: 2, lessons: [lesson("1", true), lesson("3")] });
});

test("a square is light for some practice, full for a recording heard in full", () => {
  assert.equal(practiceLevel(undefined), 0);
  assert.equal(practiceLevel(rounds(0)), 0);
  assert.equal(practiceLevel(rounds(1)), 1);
  assert.equal(practiceLevel({ rounds: 0, lessons: [lesson("1")] }), 1);
  assert.equal(practiceLevel({ rounds: 0, lessons: [lesson("1", true)] }), 2);
});

test("a streak survives a day not over yet, and stops at a missed one", () => {
  const days = { "2026-12-19": rounds(1), "2026-12-21": rounds(1), "2026-12-22": rounds(1) };
  assert.deepEqual(practiceStreak(days, "2026-12-22"), { days: 2, today: true });
  assert.deepEqual(practiceStreak(days, "2026-12-23"), { days: 2, today: false });
  assert.deepEqual(practiceStreak(days, "2026-12-24"), { days: 0, today: false });
  assert.deepEqual(practiceStreak({}, "2026-12-24"), { days: 0, today: false });
});

test("days follow the learner's clock, through the new year and the changes of hour", () => {
  assert.equal(practiceDate(new Date("2026-12-23T22:59:59Z")), "2026-12-23");
  assert.equal(practiceDate(new Date("2026-12-23T23:00:00Z")), "2026-12-24");
  assert.equal(shiftPracticeDate("2026-12-31", 1), "2027-01-01");
  assert.equal(shiftPracticeDate("2027-03-28", 1), "2027-03-29");
  assert.equal(shiftPracticeDate("2026-10-26", -1), "2026-10-25");
  assert.equal(shiftPracticeDate("2028-03-01", -1), "2028-02-29");
});

test("the grid holds the last year, in weeks from Monday, each day once and none after today", () => {
  for (const today of ["2026-12-22", "2026-12-21", "2026-12-20", "2028-02-29"]) {
    const weeks = practiceWeeks(today);
    const all = weeks.flat();
    assert.ok(weeks.length === 53 || weeks.length === 54);
    assert.ok(weeks.every((w) => new Date(`${w[0]}T00:00:00Z`).getUTCDay() === 1));
    assert.ok(weeks.slice(0, -1).every((w) => w.length === 7));
    assert.equal(all[all.length - 1], today);
    assert.ok(all.includes(shiftPracticeDate(today, -364)));
    assert.equal(new Set(all).size, all.length);
  }
});
