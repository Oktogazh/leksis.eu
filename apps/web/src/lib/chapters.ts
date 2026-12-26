// The chapters of a course: headings between its lessons. A chapter is stored with the lesson it begins at;
// here they are the rows of one list, which is how a teacher moves them and a learner reads them.

import type { CourseChapter, Localized } from "@leksis/types";

export type CourseRow = { kind: "chapter"; title: Localized } | { kind: "lesson"; id: string };
export interface CourseOrder {
  lessons: string[];
  chapters: CourseChapter[];
}

export function toRows(lessons: readonly string[], chapters: readonly CourseChapter[]): CourseRow[] {
  const begins = new Map(chapters.map((c) => [c.before, c.title]));
  return lessons.flatMap((id): CourseRow[] => {
    const title = begins.get(id);
    return [...(title ? [{ kind: "chapter" as const, title }] : []), { kind: "lesson", id }];
  });
}

/** A chapter left without a lesson is gone. */
export function fromRows(rows: readonly CourseRow[]): CourseOrder {
  const chapters: CourseChapter[] = [];
  rows.forEach((r, i) => {
    const next = rows[i + 1];
    if (r.kind === "chapter" && next?.kind === "lesson") chapters.push({ before: next.id, title: r.title });
  });
  return { lessons: rows.flatMap((r) => (r.kind === "lesson" ? [r.id] : [])), chapters };
}

const emptied = (rows: readonly CourseRow[]) => rows.some((r, i) => r.kind === "chapter" && rows[i + 1]?.kind !== "lesson");

function swapped(rows: readonly CourseRow[], a: number, b: number): CourseRow[] | null {
  if (!rows[a] || !rows[b]) return null;
  const next = [...rows];
  [next[a], next[b]] = [next[b]!, next[a]!];
  return next;
}

/**
 * The row at `i` one place up or down, null when it cannot go further. A lesson steps into the next chapter before
 * it passes the lessons there; the only lesson of a chapter takes its chapter along. No chapter is ever left empty.
 */
export function step(rows: readonly CourseRow[], i: number, by: -1 | 1): CourseRow[] | null {
  const next = swapped(rows, i, i + by);
  if (!next || !emptied(next)) return next;
  if (rows[i]!.kind === "chapter") return null;
  // The chapter and its one lesson, past the whole neighbour lesson.
  const from = rows[i - 1]?.kind === "chapter" ? i - 1 : i;
  const block = rows.slice(from, i + 1);
  const rest = [...rows.slice(0, from), ...rows.slice(i + 1)];
  let to = by === 1 ? from + (rest[from]?.kind === "chapter" ? 2 : 1) : from - 1;
  if (by === -1 && rest[to - 1]?.kind === "chapter") to--;
  if (to < 0 || to > rest.length) return null;
  const moved = [...rest.slice(0, to), ...block, ...rest.slice(to)];
  return emptied(moved) ? null : moved;
}

/** A lesson dragged over another takes its place; the chapters stay where they are, unless it was the only lesson of one. */
export function dragOver(rows: readonly CourseRow[], lesson: string, over: string): CourseRow[] {
  const at = (all: readonly CourseRow[], id: string) => all.findIndex((r) => r.kind === "lesson" && r.id === id);
  const [i, j] = [at(rows, lesson), at(rows, over)];
  if (i < 0 || j < 0 || i === j) return [...rows];
  const alone = rows[i - 1]?.kind === "chapter" && rows[i + 1]?.kind !== "lesson";
  const block = rows.slice(alone ? i - 1 : i, i + 1);
  const rest = rows.filter((r) => !block.includes(r));
  let to = at(rest, over) + (i < j ? 1 : 0);
  // Its chapter goes before the one it is dragged onto, never between that one and its first lesson.
  if (alone && i > j && rest[to - 1]?.kind === "chapter") to--;
  return [...rest.slice(0, to), ...block, ...rest.slice(to)];
}

export interface LessonGroup<L> {
  /** Null for the lessons before the first chapter. */
  title: Localized | null;
  /** The place of its first lesson in the course, from 1. */
  from: number;
  lessons: L[];
}

/** The lessons under their chapters; one group without a title when there are none. */
export function lessonGroups<L extends { id: string }>(lessons: readonly L[], chapters: readonly CourseChapter[] | null | undefined): LessonGroup<L>[] {
  const begins = new Map((chapters ?? []).map((c) => [c.before, c.title]));
  const groups: LessonGroup<L>[] = [];
  lessons.forEach((l, i) => {
    const title = begins.get(l.id);
    if (title || !groups.length) groups.push({ title: title ?? null, from: i + 1, lessons: [] });
    groups.at(-1)!.lessons.push(l);
  });
  return groups;
}
