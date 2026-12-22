// Contract for the eu.leksis.practice lexicon (lexicons/eu.leksis.practice.json): one record per
// day of practice, on the learner's own PDS (ADR-0023). Like the profile it is client-only: the
// browser writes it and reads it back, and the AppView never indexes it.

import { COURSE_ID_RE, LESSON_ID_RE } from "./course.js";

export const LEKSIS_PRACTICE_COLLECTION = "eu.leksis.practice";

/** Most lessons one day's record can list, as in the lexicon. */
export const MAX_PRACTICE_LESSONS = 100;

export interface PracticeLesson {
  plugin: string;
  lesson: string;
  /** The recording was listened to in full that day. */
  listened: boolean;
}

export interface LeksisPracticeRecord {
  $type: typeof LEKSIS_PRACTICE_COLLECTION;
  /** The learner's own calendar day, `2026-12-24`. Also the record key. */
  date: string;
  /** Exercises answered. */
  rounds: number;
  /** Lessons opened, each once. */
  lessons: PracticeLesson[];
  createdAt: string;
}

/** True for a real calendar day written `YYYY-MM-DD`. */
export function isPracticeDate(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

/** The record key of a moment: its calendar day in the learner's time zone. */
export function practiceDate(at: Date): string {
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  return `${p(at.getFullYear(), 4)}-${p(at.getMonth() + 1)}-${p(at.getDate())}`;
}

/** Read a record from a PDS, where anything may be stored; null when it is not one. */
export function parsePracticeRecord(v: unknown): LeksisPracticeRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  if (r.$type !== LEKSIS_PRACTICE_COLLECTION || !isPracticeDate(r.date) || typeof r.createdAt !== "string") return null;
  if (typeof r.rounds !== "number" || !Number.isInteger(r.rounds) || r.rounds < 0) return null;
  if (!Array.isArray(r.lessons) || r.lessons.length > MAX_PRACTICE_LESSONS) return null;
  const lessons: PracticeLesson[] = [];
  for (const l of r.lessons as unknown[]) {
    if (typeof l !== "object" || l === null) return null;
    const { plugin, lesson, listened } = l as Record<string, unknown>;
    if (typeof plugin !== "string" || !COURSE_ID_RE.test(plugin)) return null;
    if (typeof lesson !== "string" || !LESSON_ID_RE.test(lesson) || typeof listened !== "boolean") return null;
    lessons.push({ plugin, lesson, listened });
  }
  return { $type: LEKSIS_PRACTICE_COLLECTION, date: r.date, rounds: r.rounds, lessons, createdAt: r.createdAt };
}

// ---- the grid and the streak --------------------------------------------------------------------

/** What one day holds. */
export type PracticeDay = Pick<LeksisPracticeRecord, "rounds" | "lessons">;
/** Calendar day → what was done. */
export type PracticeDays = Readonly<Record<string, PracticeDay>>;

/**
 * Two parts of one day put together: rounds add up, a lesson is listed once and stays listened to.
 * Adding the same part twice doubles its rounds: whoever calls this must know the parts are distinct.
 */
export function addPractice(a: PracticeDay | undefined, b: PracticeDay | undefined): PracticeDay {
  const lessons: PracticeLesson[] = [];
  for (const l of [...(a?.lessons ?? []), ...(b?.lessons ?? [])]) {
    const known = lessons.find((k) => k.plugin === l.plugin && k.lesson === l.lesson);
    if (known) known.listened ||= l.listened;
    else lessons.push({ ...l });
  }
  // Beyond what a record can hold, the lessons listened to are kept first.
  if (lessons.length > MAX_PRACTICE_LESSONS) lessons.sort((x, y) => Number(y.listened) - Number(x.listened)).length = MAX_PRACTICE_LESSONS;
  return { rounds: (a?.rounds ?? 0) + (b?.rounds ?? 0), lessons };
}

/** What is left of `day` once `sent` is saved elsewhere; null when nothing is. */
export function subtractPractice(day: PracticeDay, sent: PracticeDay): PracticeDay | null {
  const rounds = Math.max(0, day.rounds - sent.rounds);
  const lessons = day.lessons.filter((l) => !sent.lessons.some((s) => s.plugin === l.plugin && s.lesson === l.lesson && (s.listened || !l.listened)));
  return rounds || lessons.length ? { rounds, lessons } : null;
}

/** `addPractice`, day by day. */
export function mergePracticeDays(...parts: (PracticeDays | undefined)[]): Record<string, PracticeDay> {
  const out: Record<string, PracticeDay> = {};
  for (const part of parts) for (const [date, day] of Object.entries(part ?? {})) out[date] = addPractice(out[date], day);
  return out;
}

/** 0: nothing. 1: some practice. 2: a recording listened to in full. */
export function practiceLevel(day: PracticeDay | undefined): 0 | 1 | 2 {
  if (!day) return 0;
  if (day.lessons.some((l) => l.listened)) return 2;
  return day.rounds > 0 || day.lessons.length > 0 ? 1 : 0;
}

/** The calendar day `n` days after `date`, whatever the time zone or the clock changes. */
export function shiftPracticeDate(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/**
 * Days in a row up to today. A day not practised yet does not break it: it only ends when the day
 * is over, so until then `today` is false and the count is yesterday's.
 */
export function practiceStreak(days: PracticeDays, today: string): { days: number; today: boolean } {
  const done = practiceLevel(days[today]) > 0;
  let count = 0;
  for (let d = done ? today : shiftPracticeDate(today, -1); practiceLevel(days[d]) > 0; d = shiftPracticeDate(d, -1)) count++;
  return { days: count, today: done };
}

/** The last year up to today, as weeks from Monday; the last week stops at today. */
export function practiceWeeks(today: string): string[][] {
  let day = shiftPracticeDate(today, -364);
  day = shiftPracticeDate(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
  const weeks: string[][] = [];
  for (; day <= today; day = shiftPracticeDate(day, 1)) {
    if (!weeks.length || weeks[weeks.length - 1]!.length === 7) weeks.push([]);
    weeks[weeks.length - 1]!.push(day);
  }
  return weeks;
}
