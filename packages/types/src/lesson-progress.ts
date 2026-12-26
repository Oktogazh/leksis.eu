// A learner's progress in a lesson (plugin plan §4), judged the same way by the page and the
// server. A lesson is over when its recording was listened to in full, or when the learner says so.
// Also which lesson is due, from the course's rhythm: a recommendation, never a lock.

import type { CourseRhythm, CourseRhythmUnit } from "./course.js";

/** A stretch of a recording that was really played: `[from, to]`, in seconds. */
export type PlayedRange = [number, number];

/** "In full": this share of the seconds was played, over any number of sittings. */
export const LISTENED_SHARE = 0.95;

/** Stretches closer than this are one: two sittings never meet to the millisecond. */
const JOIN_GAP = 0.5;
/** Stretches kept per lesson; the shortest are forgotten first. */
export const MAX_PLAYED_RANGES = 200;

/** Any stretches → sorted, joined and inside the recording. Merging twice changes nothing. */
export function mergePlayed(ranges: readonly PlayedRange[], duration: number): PlayedRange[] {
  const out: PlayedRange[] = [];
  const round = (s: number) => Math.round(Math.min(Math.max(s, 0), duration) * 10) / 10;
  const sorted = ranges.map(([from, to]): PlayedRange => [round(from), round(to)]).filter(([from, to]) => to > from);
  for (const [from, to] of sorted.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from - last[1] <= JOIN_GAP) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  if (out.length <= MAX_PLAYED_RANGES) return out;
  return out
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, MAX_PLAYED_RANGES)
    .sort((a, b) => a[0] - b[0]);
}

/** Seconds covered by merged stretches. */
export const playedSeconds = (merged: readonly PlayedRange[]): number => merged.reduce((sum, [from, to]) => sum + to - from, 0);

export const listenedInFull = (merged: readonly PlayedRange[], duration: number): boolean =>
  duration > 0 && playedSeconds(merged) >= duration * LISTENED_SHARE;

/** What is kept of a lesson, on the learner's document. */
export interface LessonProgress {
  openedAt: string;
  /** The recording was listened to in full. */
  listened: boolean;
  /** When the lesson was over: listened to in full, or "I have finished". Null until then. */
  doneAt: string | null;
  /** What was played so far; emptied once `listened`. */
  played: PlayedRange[];
}

/** A learner's place in one course. Opening a lesson creates it: it does not mean the course was added. */
export interface CourseProgress {
  /** When the learner added the course; null or absent when it is not added. Removing it keeps the rest. */
  addedAt?: string | null;
  /** When the learner last added or removed it. Absent for a change made before 2026-12-23. */
  changedAt?: string;
  /** The learner's own day (`practiceDate`) for which they put the home banner away. No longer set by the app, which has none since 2026-12-23. */
  dismissedOn?: string | null;
  lastLesson: string | null;
  lastOpenedAt: string | null;
  lessons: Record<string, LessonProgress>;
}

/** PUT /learn/me/courses/:plugin/lessons/:lesson. Sending the same thing twice changes nothing. */
export interface LessonProgressRequest {
  /** The learner has just opened the lesson: it becomes the last one opened. */
  opened?: boolean;
  /** Added to what the server already holds. */
  played?: PlayedRange[];
  /** "I have finished". */
  finished?: boolean;
}

/** A learner's place in a course as the server gives it back (GET /learn/me). */
export interface LearnerCourse extends Required<Omit<CourseProgress, "lessons" | "changedAt">> {
  lessons: Record<string, Omit<LessonProgress, "played">>;
}

/** PUT /learn/me/courses/:plugin → the `LearnerView`. A field left out is unchanged. */
export interface LearnerCourseRequest {
  /** Add the course, or remove it. Removing it keeps the learner's progress. */
  added?: boolean;
  /** Put the home banner away for this day, `2026-12-24`, in the learner's time zone. */
  dismissedOn?: string;
}

/** `record[key]`, ignoring inherited names: "constructor" is a valid plugin or lesson id. */
export const ownEntry = <T>(record: Readonly<Record<string, T>> | null | undefined, key: string): T | undefined =>
  record && Object.hasOwn(record, key) ? record[key] : undefined;

/** The day it is there, `2026-12-24`, and the hour. Without a time zone: where this runs. */
export function localTime(at: Date, timeZone?: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, calendar: "gregory", numberingSystem: "latn", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(at);
  const of = (type: string) => parts.find((p) => p.type === type)!.value;
  return { day: `${of("year").padStart(4, "0")}-${of("month")}-${of("day")}`, hour: Number(of("hour")) };
}

/** Days from today, in the learner's time zone, to the next recommended lesson; 0 when it is due. */
export function daysToNextLesson(doneAt: string, every: CourseRhythmUnit, today = new Date(), timeZone?: string): number {
  if (every === "free") return 0;
  const days = (at: Date) => Date.parse(localTime(at, timeZone).day) / 86_400_000;
  return Math.max(0, days(new Date(doneAt)) + (every === "day" ? 1 : 7) - days(today));
}

/** Lesson id → when it was over. */
export type LessonsDone = Readonly<Record<string, string>>;

/**
 * The lesson to take next: the first one not done after the last one finished, so a learner who
 * starts at lesson 5 goes on to 6. Then those skipped before it. Null when all are done.
 */
export function nextLesson<L extends { id: string }>(lessons: readonly L[], done: LessonsDone): L | null {
  const last = lastFinished(lessons, done);
  const after = last === null ? 0 : lessons.indexOf(last) + 1;
  const left = (l: L) => ownEntry(done, l.id) === undefined;
  return lessons.slice(after).find(left) ?? lessons.find(left) ?? null;
}

function lastFinished<L extends { id: string }>(lessons: readonly L[], done: LessonsDone): L | null {
  let last: L | null = null;
  for (const l of lessons) {
    const at = ownEntry(done, l.id);
    // On equal dates the later lesson of the course wins.
    if (at !== undefined && (last === null || Date.parse(at) >= Date.parse(done[last.id]!))) last = l;
  }
  return last;
}

/** `nextLesson` when the rhythm recommends it today; null when it is for another day, or all are done. */
export function dueLesson<L extends { id: string }>(
  lessons: readonly L[],
  rhythm: CourseRhythm | null,
  done: LessonsDone,
  today = new Date(),
  timeZone?: string,
): L | null {
  const last = lastFinished(lessons, done);
  if (last && daysToNextLesson(done[last.id]!, rhythm?.every ?? "free", today, timeZone) > 0) return null;
  return nextLesson(lessons, done);
}
