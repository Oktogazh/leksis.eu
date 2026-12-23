// The working copy of a course: what is published, with the drafts over it. Pure: the database is
// read and written in editor.ts.

import { createHash } from "node:crypto";
import {
  canonical,
  courseIssue,
  courseShapeIssues,
  type ContentTag,
  type CourseContent,
  type CourseDoc,
  type CourseDraftDoc,
  type CourseFields,
  type CourseIssue,
  type CourseView,
  type LessonContent,
  type LessonDoc,
  type Localized,
} from "@leksis/types";
import { titleFor } from "./publish";

export interface CourseState {
  course: CourseDoc;
  /** The published lessons. */
  lessons: LessonDoc[];
  drafts: CourseDraftDoc[];
  /** Ids of every lesson ever published here: `lessons` never loses one. */
  used: string[];
}

export const contentTag = (content: unknown): ContentTag => createHash("sha256").update(canonical(content)).digest("hex").slice(0, 32);

export const publishedFields = (c: CourseDoc): CourseFields => ({
  teaches: c.teaches,
  textLanguages: c.textLanguages,
  ...(c.title ? { title: c.title } : {}),
  ...(c.description ? { description: c.description } : {}),
  ...(c.rhythm ? { rhythm: c.rhythm } : {}),
  lessons: c.lessons.map((l) => l.id),
});

/** A published lesson; a new, empty one when it was never published. */
export function publishedLesson(s: Pick<CourseState, "lessons">, id: string): LessonContent {
  const l = s.lessons.find((x) => x.lesson === id);
  if (!l) return { id, title: {}, text: {} };
  return { id, title: l.title, text: l.text, ...(l.media ? { media: l.media } : {}), ...(l.practice ? { practice: l.practice } : {}) };
}

export function currentFields(s: Pick<CourseState, "course" | "drafts">): CourseFields {
  const d = s.drafts.find((x) => x.kind === "course");
  return d?.kind === "course" ? ({ ...d.course, lessons: d.lessons } as CourseFields) : publishedFields(s.course);
}

export function currentLesson(s: Pick<CourseState, "lessons" | "drafts">, id: string): LessonContent {
  const d = s.drafts.find((x) => x.kind === "lesson" && x.lesson.id === id);
  return d?.kind === "lesson" ? (d.lesson as LessonContent) : publishedLesson(s, id);
}

const written = (texts: Localized | undefined): Localized =>
  Object.fromEntries(Object.entries(texts ?? {}).filter(([, text]) => text.trim() !== ""));

/**
 * Lessons deleted by an earlier publication. Links, and learners who finished them, still name them:
 * their ids go to no other lesson.
 */
export function retiredLessons(s: Pick<CourseState, "course" | "used">): string[] {
  const published = new Set(s.course.lessons.map((l) => l.id));
  return s.used.filter((id) => !published.has(id));
}

/** Lessons taken out of the working copy only: they come back as they were. */
export function removedLessons(s: Pick<CourseState, "course" | "drafts" | "used">): string[] {
  const now = new Set([...currentFields(s).lessons, ...retiredLessons(s)]);
  const known = [...s.course.lessons.map((l) => l.id), ...s.drafts.flatMap((d) => (d.kind === "lesson" ? [d.lesson.id] : []))];
  return [...new Set(known)].filter((id) => !now.has(id));
}

/** A field left empty in the editor is a field left out. */
export function assembleCourse(s: CourseState): CourseContent {
  const { title, description, lessons, ...fields } = currentFields(s);
  const [major, minor, patch] = s.course.version.split(".");
  return {
    plugin: s.course.plugin,
    version: hasChanges(s) ? `${major}.${minor}.${Number(patch) + 1}` : s.course.version,
    ...fields,
    ...(Object.keys(written(title)).length ? { title: written(title) } : {}),
    ...(Object.keys(written(description)).length ? { description: written(description) } : {}),
    lessons: lessons.map((id) => {
      const l = currentLesson(s, id);
      return { ...l, title: written(l.title), text: written(l.text) };
    }),
  };
}

/** The working copy as its course page would show it, once published. */
export function previewCourse(c: CourseContent, revision: number, pluginTitle: string): CourseView {
  return {
    plugin: c.plugin,
    title: c.title ?? null,
    pluginTitle: titleFor(c) ?? pluginTitle,
    description: c.description ?? null,
    teaches: c.teaches,
    textLanguages: c.textLanguages,
    rhythm: c.rhythm ?? null,
    version: c.version,
    revision,
    lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, duration: l.media?.duration ?? null, sentences: l.practice?.addresses.length ?? 0 })),
  };
}

/** A draft of a lesson that was taken out before it was ever published changes nothing. */
export const hasChanges = (s: CourseState): boolean => {
  const { lessons } = currentFields(s);
  return s.drafts.some((d) => d.kind === "course" || lessons.includes(d.lesson.id));
};

// ---- What may be saved --------------------------------------------------------------------

/** The validator's own rules, on content that may still be empty. */
const judge = (course: Omit<CourseContent, "plugin" | "version">): CourseIssue[] =>
  courseShapeIssues({ plugin: "draft", version: "1.0.0", ...course });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Empty texts are allowed in a draft: each is judged as if it had one letter. */
const filled = (v: unknown): unknown =>
  isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" && x.trim() === "" ? "x" : x])) : v;

export function draftLessonIssues(id: string, lesson: unknown): CourseIssue[] {
  if (!isObj(lesson) || lesson.id !== id) return [courseIssue("error", "shape", "lesson", "thisLesson", { lesson: id })];
  const languages = [...new Set([...Object.keys(isObj(lesson.title) ? lesson.title : {}), ...Object.keys(isObj(lesson.text) ? lesson.text : {})])];
  const sample = Object.fromEntries((languages.length ? languages : ["en"]).map((l) => [l, "x"]));
  const candidate = {
    ...lesson,
    title: isObj(lesson.title) ? { ...sample, ...(filled(lesson.title) as Localized) } : lesson.title,
    text: isObj(lesson.text) ? { ...sample, ...(filled(lesson.text) as Localized) } : lesson.text,
  } as unknown as LessonContent;
  return judge({ teaches: "en", textLanguages: Object.keys(sample), lessons: [candidate] });
}

export function draftFieldsIssues(fields: unknown): CourseIssue[] {
  if (!isObj(fields) || !Array.isArray(fields.lessons)) return [courseIssue("error", "shape", "fields", "courseFields")];
  const { lessons, ...rest } = fields;
  const language = Array.isArray(rest.textLanguages) && typeof rest.textLanguages[0] === "string" ? rest.textLanguages[0] : "en";
  // An empty list may be saved: publishing refuses it.
  const ids: unknown[] = (lessons as unknown[]).length ? (lessons as unknown[]) : ["1"];
  const candidate = {
    ...rest,
    ...(rest.title === undefined ? {} : { title: filled(rest.title) }),
    ...(rest.description === undefined ? {} : { description: filled(rest.description) }),
    lessons: ids.map((id) => ({ id, title: { [language]: "x" }, text: { [language]: "x" } })),
  };
  return judge(candidate as unknown as CourseContent).filter((i) => i.at !== "plugin" && i.at !== "version");
}
