// The red dot on Learn (src/lib/notices.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import type { CourseView } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) } });
const { lessonWaits } = await import("../src/lib/notices");

const lessons = ["1", "2"].map((id) => ({ id }));
const course = (every: string | null) => ({ plugin: "c", course: { lessons, rhythm: every && { every } } as unknown as CourseView, error: undefined });
const done = (dates: Record<string, string>) =>
  stored.set("leksis.lessons.v1", JSON.stringify(Object.fromEntries(Object.entries(dates).map(([id, doneAt]) => [`c/${id}`, { played: [], listened: false, doneAt, position: 0 }]))));
const today = new Date(2026, 11, 25, 12);
const at = (day: number) => new Date(2026, 11, day, 9).toISOString();

test("a dot when a lesson is recommended for today, and only in a course with a rhythm", () => {
  const waits = (every: string | null) => lessonWaits([course(every)], today);
  assert.deepEqual([waits("day"), waits("free"), waits(null), lessonWaits([], today)], [true, false, false, false], "not started yet");
  done({ "1": at(25) });
  assert.equal(waits("day"), false, "today's is done");
  done({ "1": at(24) });
  assert.deepEqual([waits("day"), waits("week")], [true, false]);
  done({ "1": at(20), "2": at(21) });
  assert.equal(waits("day"), false, "all done");
  assert.equal(lessonWaits([{ plugin: "c", course: undefined, error: "offline" }], today), false);
});
