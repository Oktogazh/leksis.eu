// What readers see of a course: the published state only. `courseDrafts` is never read here.

import { aql, type Database } from "arangojs";
import type { CourseView, LessonDoc, LessonSummary, LessonView } from "@leksis/types";

interface Published {
  course: Omit<CourseView, "lessons">;
  lessons: LessonSummary[];
  /** The `lessons` key of each, in the same order. */
  keys: string[];
  private: boolean;
}

async function published(db: Database, plugin: string): Promise<Published | null> {
  const cursor = await db.query(aql`
    LET c = DOCUMENT("courses", ${plugin}) FILTER c != null
    LET p = DOCUMENT("plugins", ${plugin}) FILTER p != null
    LET found = (
      FOR ref IN c.lessons
        LET l = DOCUMENT("lessons", ref.key) FILTER l != null
        RETURN { key: l._key, id: l.lesson, title: l.title, duration: l.media.duration, sentences: LENGTH(l.practice.addresses || []) })
    RETURN {
      course: { plugin: p._key, title: c.title, pluginTitle: p.title, description: c.description, teaches: c.teaches,
        textLanguages: c.textLanguages, rhythm: c.rhythm, version: c.version, revision: c.revision },
      lessons: (FOR l IN found RETURN UNSET(l, "key")),
      keys: found[*].key,
      private: p.visibility == "private"
    }`);
  return ((await cursor.next()) as Published | undefined) ?? null;
}

export async function getCourse(db: Database, plugin: string): Promise<CourseView | null> {
  const p = await published(db, plugin);
  return p && { ...p.course, lessons: p.lessons };
}

/** A published lesson; `private` when its plugin keeps its lessons to itself (ADR-0022 §9). */
export async function getLesson(db: Database, plugin: string, lesson: string): Promise<LessonView | "private" | null> {
  const p = await published(db, plugin);
  const i = p ? p.lessons.findIndex((l) => l.id === lesson) : -1;
  if (!p || i < 0) return null;
  if (p.private) return "private";
  const doc = (await db.collection("lessons").document(p.keys[i]!)) as LessonDoc;
  const { title, pluginTitle, teaches, textLanguages, rhythm } = p.course;
  return {
    id: doc.lesson,
    title: doc.title,
    text: doc.text,
    media: doc.media,
    practice: doc.practice,
    position: i + 1,
    previous: p.lessons[i - 1] ?? null,
    next: p.lessons[i + 1] ?? null,
    course: { plugin, title, pluginTitle, teaches, textLanguages, rhythm, lessons: p.lessons.length },
  };
}
