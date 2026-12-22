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
