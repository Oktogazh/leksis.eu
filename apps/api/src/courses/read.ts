// What readers see of a course: the published state only. `courseDrafts` is never read here.

import { aql, type Database } from "arangojs";
import type { CourseView, LessonContent, LessonDoc, LessonPractice, LessonSummary, LessonView } from "@leksis/types";

interface Published {
  course: Omit<CourseView, "lessons">;
  lessons: LessonSummary[];
  /** The `lessons` key of each, in the same order. */
  keys: string[];
  private: boolean;
  owner: string;
}

async function published(db: Database, plugin: string): Promise<Published | null> {
  const cursor = await db.query(aql`
    LET c = DOCUMENT("courses", ${plugin}) FILTER c != null
    LET p = DOCUMENT("plugins", ${plugin}) FILTER p != null
    LET found = (
      FOR ref IN c.lessons
        LET l = DOCUMENT("lessons", ref.key) FILTER l != null
        RETURN { key: l._key, id: l.lesson, title: l.title, duration: l.media.duration, sentences: LENGTH(l.practice.addresses || []) + LENGTH(l.sentences || []) })
    RETURN {
      course: { plugin: p._key, title: c.title, pluginTitle: p.title, description: c.description, teaches: c.teaches,
        textLanguages: c.textLanguages, rhythm: c.rhythm, chapters: c.chapters, version: c.version, revision: c.revision },
      lessons: (FOR l IN found RETURN UNSET(l, "key")),
      keys: found[*].key,
      private: p.visibility == "private",
      owner: p.ownerDID
    }`);
  return ((await cursor.next()) as Published | undefined) ?? null;
}

export async function getCourse(db: Database, plugin: string): Promise<CourseView | null> {
  const p = await published(db, plugin);
  return p && { ...p.course, lessons: p.lessons };
}

/** Whether a course exists, and whether its plugin keeps its lessons to itself. */
export async function courseAccess(db: Database, plugin: string): Promise<"open" | "private" | null> {
  const p = await published(db, plugin);
  return p && (p.private ? "private" : "open");
}

/**
 * A published lesson; `private` when its plugin keeps its lessons to itself (ADR-0022 §9) and
 * `account`, asked only then, does not give the DID of its owner.
 */
export async function getLesson(db: Database, plugin: string, lesson: string, account: () => Promise<string | null> = async () => null): Promise<LessonView | "private" | null> {
  const p = await published(db, plugin);
  const i = p ? p.lessons.findIndex((l) => l.id === lesson) : -1;
  if (!p || i < 0) return null;
  if (p.private && (await account()) !== p.owner) return "private";
  const doc = (await db.collection("lessons").document(p.keys[i]!)) as LessonDoc;
  return lessonView({ ...p.course, lessons: p.lessons }, i, doc);
}

/** The lesson at place `i` of a course, with what its page shows around it. */
export function lessonView(course: CourseView, i: number, l: Pick<LessonContent, "title" | "text"> & { media?: LessonView["media"]; practice?: LessonView["practice"]; sentences?: LessonContent["sentences"] }): LessonView {
  const { plugin, title, pluginTitle, teaches, textLanguages, rhythm, lessons } = course;
  return {
    id: lessons[i]!.id,
    title: l.title,
    text: l.text,
    media: l.media ?? null,
    practice: l.practice ?? null,
    sentences: (l.practice?.addresses.length ?? 0) + (l.sentences?.length ?? 0),
    position: i + 1,
    previous: lessons[i - 1] ?? null,
    next: lessons[i + 1] ?? null,
    course: { plugin, title, pluginTitle, teaches, textLanguages, rhythm, lessons: lessons.length },
  };
}

/** The sentences the lessons done introduce, as published now (`practiceSegments`). */
export async function practicePool(db: Database, plugin: string, done: readonly string[], corpora: readonly string[]): Promise<{ teaches: string; segments: string[] } | null> {
  const cursor = await db.query(aql`
    LET c = DOCUMENT("courses", ${plugin}) FILTER c != null
    RETURN { teaches: c.teaches, practices: (
      FOR ref IN c.lessons
        FILTER ref.id IN ${done}
        LET l = DOCUMENT("lessons", ref.key)
        FOR p IN [l.practice, l.recorded]
          FILTER p != null
          RETURN p) }`);
  const course = (await cursor.next()) as { teaches: string; practices: LessonPractice[] } | undefined;
  return course ? { teaches: course.teaches, segments: await practiceSegments(db, course.practices, course.teaches, corpora) } : null;
}

/**
 * The sentences of `practices` that can be played: current, certified, in the language taught, and not
 * taken out of play by contests: one whose gaps were all rejected can be given a new one.
 */
export async function practiceSegments(db: Database, practices: readonly LessonPractice[], teaches: string, corpora: readonly string[]): Promise<string[]> {
  const cursor = await db.query(aql`
    RETURN UNIQUE(FLATTEN(
      FOR p IN ${practices}
        FILTER p.corpus IN ${corpora}
        RETURN (FOR s IN segments
          FILTER s.origin.corpus == p.corpus AND s.origin.address IN p.addresses
          FILTER s.language == ${teaches} AND s.current == true
          LET e = DOCUMENT("exercises", CONCAT("s:", s._key))
          FILTER e == null OR e.excluded != true
          RETURN s._key)))`);
  return (await cursor.next()) as string[];
}
