// The working copy of a course: what is published, with the drafts over it. Pure: the database is
// read and written in editor.ts.

import { createHash } from "node:crypto";
import {
  canonical,
  cleanSegmentText,
  courseIssue,
  courseShapeIssues,
  freeLessonsOf,
  type ContentTag,
  type CourseContent,
  type CourseDoc,
  type CourseDraftDoc,
  type CourseFields,
  type CourseIssue,
  type CourseRevision,
  type CourseRhythm,
  type CourseView,
  type LessonContent,
  type LessonDoc,
  type LessonSentence,
  type Localized,
  type VersionChanges,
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

/** What is published of a course started in the app and never published: nothing. Its drafts say the rest. */
export const neverPublished = (plugin: string, by: string): CourseDoc => ({
  _key: plugin, plugin, revision: 0, version: "0.0.0", teaches: "", textLanguages: [], title: null, description: null, rhythm: null,
  lessons: [], source: "app", publishedBy: by, publishedAt: "",
});

/** `reviewEvery` left the format with chapters: a version or a draft older than them may still have it. */
const rhythmOf = (r: CourseRhythm | null | undefined) => (r ? { rhythm: { every: r.every } } : {});

export const publishedFields = (c: CourseRevision): CourseFields => ({
  teaches: c.teaches,
  textLanguages: c.textLanguages,
  ...(c.title ? { title: c.title } : {}),
  ...(c.description ? { description: c.description } : {}),
  ...rhythmOf(c.rhythm),
  ...(c.freeLessons === undefined ? {} : { freeLessons: c.freeLessons }),
  ...(c.chapters ? { chapters: c.chapters } : {}),
  lessons: c.lessons.map((l) => l.id),
});

/** A published lesson; a new, empty one when it was never published. */
export function publishedLesson(s: Pick<CourseState, "lessons">, id: string): LessonContent {
  const l = s.lessons.find((x) => x.lesson === id);
  if (!l) return { id, title: {}, text: {} };
  return { id, title: l.title, text: l.text, ...(l.media ? { media: l.media } : {}), ...(l.practice ? { practice: l.practice } : {}), ...(l.sentences ? { sentences: l.sentences } : {}) };
}

export function currentFields(s: Pick<CourseState, "course" | "drafts">): CourseFields {
  const d = s.drafts.find((x) => x.kind === "course");
  return d?.kind === "course" ? ({ ...d.course, ...rhythmOf(d.course.rhythm), lessons: d.lessons } as CourseFields) : publishedFields(s.course);
}

export function currentLesson(s: Pick<CourseState, "lessons" | "drafts">, id: string): LessonContent {
  const d = s.drafts.find((x) => x.kind === "lesson" && x.lesson.id === id);
  return d?.kind === "lesson" ? (d.lesson as LessonContent) : publishedLesson(s, id);
}

const written = (texts: Localized | undefined): Localized =>
  Object.fromEntries(Object.entries(texts ?? {}).filter(([, text]) => text.trim() !== ""));

/** The sentences of a lesson as they are published: no space around, no empty translation. */
export const cleanSentences = (all: readonly LessonSentence[]): LessonSentence[] =>
  all.map(({ translations, ...s }) => {
    const kept = written(Object.fromEntries(Object.entries(translations ?? {}).map(([tag, text]) => [tag, cleanSegmentText(text)])));
    return { ...s, text: cleanSegmentText(s.text), ...(Object.keys(kept).length ? { translations: kept } : {}) };
  });

const restored = (d: CourseDraftDoc): d is Extract<CourseDraftDoc, { kind: "lesson" }> => d.kind === "lesson" && d.restored === true;

/**
 * Lessons deleted by an earlier publication. Links, and learners who finished them, still name them:
 * their ids go to no other lesson. One that the draft brings back is that very lesson.
 */
export function retiredLessons(s: Pick<CourseState, "course" | "drafts" | "used">): string[] {
  const own = new Set([...s.course.lessons.map((l) => l.id), ...s.drafts.filter(restored).map((d) => d.lesson.id)]);
  return s.used.filter((id) => !own.has(id));
}

/** Lessons taken out of the working copy only: they come back as they were. */
export function removedLessons(s: Pick<CourseState, "course" | "drafts" | "used">): string[] {
  const now = new Set([...currentFields(s).lessons, ...retiredLessons(s)]);
  const known = [...s.course.lessons.map((l) => l.id), ...s.drafts.flatMap((d) => (d.kind === "lesson" ? [d.lesson.id] : []))];
  return [...new Set(known)].filter((id) => !now.has(id));
}

/** A field left empty in the editor is a field left out. */
export function assembleCourse(s: CourseState): CourseContent {
  const { title, description, chapters, lessons, ...fields } = currentFields(s);
  // A page that does not know chapters may have taken out the lesson one begins at.
  const kept = (chapters ?? []).filter((c) => lessons.includes(c.before));
  const [major, minor, patch] = s.course.version.split(".");
  return {
    plugin: s.course.plugin,
    version: s.course.revision === 0 ? "1.0.0" : hasChanges(s) ? `${major}.${minor}.${Number(patch) + 1}` : s.course.version,
    ...fields,
    ...(Object.keys(written(title)).length ? { title: written(title) } : {}),
    ...(Object.keys(written(description)).length ? { description: written(description) } : {}),
    ...(kept.length ? { chapters: kept.map((c) => ({ ...c, title: written(c.title) })) } : {}),
    lessons: lessons.map((id) => {
      const l = currentLesson(s, id);
      return { ...l, title: written(l.title), text: written(l.text), ...(l.sentences ? { sentences: cleanSentences(l.sentences) } : {}) };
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
    chapters: c.chapters ?? null,
    version: c.version,
    revision,
    freeLessons: freeLessonsOf(c),
    lessons: c.lessons.map((l) => ({ id: l.id, title: l.title, duration: l.media?.duration ?? null, sentences: (l.practice?.addresses.length ?? 0) + (l.sentences?.length ?? 0) })),
  };
}

/** A draft of a lesson that was taken out before it was ever published changes nothing. */
export const hasChanges = (s: CourseState): boolean => {
  const { lessons } = currentFields(s);
  return s.drafts.some((d) => d.kind === "course" || lessons.includes(d.lesson.id));
};

// ---- Versions -----------------------------------------------------------------------------

const FIELDS = ["title", "description", "teaches", "textLanguages", "rhythm", "freeLessons", "chapters"] as const;

export function versionChanges(before: CourseRevision, after: CourseRevision): VersionChanges {
  const [old, now] = [new Map(before.lessons.map((l) => [l.id, l.key])), new Map(after.lessons.map((l) => [l.id, l.key]))];
  const [kept, stayed] = [[...now.keys()].filter((id) => old.has(id)), [...old.keys()].filter((id) => now.has(id))];
  return {
    added: [...now.keys()].filter((id) => !old.has(id)),
    removed: [...old.keys()].filter((id) => !now.has(id)),
    changed: kept.filter((id) => old.get(id) !== now.get(id)),
    moved: kept.some((id, i) => stayed[i] !== id),
    fields: FIELDS.filter((f) => canonical(before[f] ?? null) !== canonical(after[f] ?? null)),
  };
}

/** The drafts that make the working copy say what `version` says: none for what is published already. */
export function draftsOf(version: CourseState, s: CourseState, by: string, at: string): CourseDraftDoc[] {
  const base = { plugin: s.course.plugin, baseRevision: s.course.revision, updatedBy: by, updatedAt: at };
  const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);
  const { lessons, ...course } = publishedFields(version.course);
  const published = new Set(s.course.lessons.map((l) => l.id));
  return [
    ...(same({ lessons, ...course }, publishedFields(s.course)) ? [] : [{ ...base, _key: base.plugin, kind: "course" as const, course, lessons }]),
    ...lessons.flatMap((id): CourseDraftDoc[] => {
      const lesson = publishedLesson(version, id);
      if (published.has(id)) return same(lesson, publishedLesson(s, id)) ? [] : [{ ...base, _key: `${base.plugin}.${id}`, kind: "lesson", lesson }];
      return [{ ...base, _key: `${base.plugin}.${id}`, kind: "lesson", lesson, restored: true }];
    }),
  ];
}

// ---- What may be saved --------------------------------------------------------------------

/** The validator's own rules, on content that may still be empty. */
const judge = (course: Omit<CourseContent, "plugin" | "version">): CourseIssue[] =>
  courseShapeIssues({ plugin: "draft", version: "1.0.0", ...course });

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
/** Empty texts are allowed in a draft: each is judged as if it had one letter. */
const filled = (v: unknown): unknown =>
  isObj(v) ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === "string" && x.trim() === "" ? "x" : x])) : v;

const filledSentence = (s: unknown): unknown =>
  isObj(s) ? { ...s, ...(filled({ text: s.text }) as object), ...(s.translations === undefined ? {} : { translations: filled(s.translations) }) } : s;

export function draftLessonIssues(id: string, lesson: unknown): CourseIssue[] {
  if (!isObj(lesson) || lesson.id !== id) return [courseIssue("error", "shape", "lesson", "thisLesson", { lesson: id })];
  const languages = [...new Set([...Object.keys(isObj(lesson.title) ? lesson.title : {}), ...Object.keys(isObj(lesson.text) ? lesson.text : {})])];
  const sample = Object.fromEntries((languages.length ? languages : ["en"]).map((l) => [l, "x"]));
  const candidate = {
    ...lesson,
    title: isObj(lesson.title) ? { ...sample, ...(filled(lesson.title) as Localized) } : lesson.title,
    text: isObj(lesson.text) ? { ...sample, ...(filled(lesson.text) as Localized) } : lesson.text,
    ...(Array.isArray(lesson.sentences) ? { sentences: lesson.sentences.map(filledSentence) } : {}),
  } as unknown as LessonContent;
  return judge({ teaches: "en", textLanguages: Object.keys(sample), lessons: [candidate] });
}

export function draftFieldsIssues(fields: unknown): CourseIssue[] {
  if (!isObj(fields) || !Array.isArray(fields.lessons)) return [courseIssue("error", "shape", "fields", "courseFields")];
  const { lessons, chapters: given, ...rest } = fields;
  // One whose lesson is gone may be saved too: publishing leaves it out.
  const placed = Array.isArray(given) ? given.filter((c) => !isObj(c) || (lessons as unknown[]).includes(c.before)).map((c: unknown) => (isObj(c) ? { ...c, title: filled(c.title) } : c)) : given;
  const chapters = Array.isArray(placed) && !placed.length ? undefined : placed;
  const language = Array.isArray(rest.textLanguages) && typeof rest.textLanguages[0] === "string" ? rest.textLanguages[0] : "en";
  // An empty list may be saved: publishing refuses it.
  const ids: unknown[] = (lessons as unknown[]).length ? (lessons as unknown[]) : ["1"];
  const candidate = {
    ...rest,
    ...(rest.title === undefined ? {} : { title: filled(rest.title) }),
    ...(rest.description === undefined ? {} : { description: filled(rest.description) }),
    ...(chapters === undefined ? {} : { chapters }),
    lessons: ids.map((id) => ({ id, title: { [language]: "x" }, text: { [language]: "x" } })),
  };
  return judge(candidate as unknown as CourseContent).filter((i) => i.at !== "plugin" && i.at !== "version");
}
