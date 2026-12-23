// Where a learner is in the courses they added: what the menu, Learn and "My library" show.

import { daysToNextLesson, dueLesson, nextLesson, ownEntry, type CourseView, type LearnerView, type LessonsDone, type LessonSummary } from "@leksis/types";

/** The plugins with lessons this person added, the one last opened first. */
export function addedCourses(me: LearnerView | null): string[] {
  return Object.entries(me?.courses ?? {})
    .filter(([, c]) => c.addedAt)
    .sort(([, a], [, b]) => (b.lastOpenedAt ?? "").localeCompare(a.lastOpenedAt ?? "") || (b.addedAt ?? "").localeCompare(a.addedAt ?? ""))
    .map(([plugin]) => plugin);
}

/**
 * The course Learn shows, among those `added` (the one last opened first): the one asked for, or one
 * that teaches the language asked for, or the one last opened. Null when there is none.
 */
export function chooseCourse(added: readonly string[], asked: { course: string | null; language: string | null }, teaches: (plugin: string) => string | undefined): string | null {
  if (asked.course && added.includes(asked.course)) return asked.course;
  if (asked.language) return added.find((plugin) => teaches(plugin) === asked.language) ?? null;
  return added[0] ?? null;
}

export interface CoursePlace {
  /** How many lessons are finished. */
  finished: number;
  /** The lesson to take next, its number, and the days left before the day recommended for it. */
  next: { lesson: LessonSummary; n: number; days: number } | null;
}

export function coursePlace(course: Pick<CourseView, "lessons" | "rhythm">, done: LessonsDone, today = new Date()): CoursePlace {
  const { lessons, rhythm } = course;
  const dates = lessons.flatMap((l) => ownEntry(done, l.id) ?? []).sort((a, b) => Date.parse(a) - Date.parse(b));
  const lesson = nextLesson(lessons, done);
  const days = dueLesson(lessons, rhythm, done, today) || !dates.length ? 0 : daysToNextLesson(dates.at(-1)!, rhythm?.every ?? "free", today);
  return { finished: dates.length, next: lesson && { lesson, n: lessons.indexOf(lesson) + 1, days } };
}
