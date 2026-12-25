// What the course editor and the API exchange (ADR-0025). The working copy of a course is what is
// published with the unpublished changes over it; every route that reads or writes it is for the
// plugin's owner alone.

import type { CourseContent, CourseIssue, CourseSource, LessonContent, LessonPractice, Localized, RemovedMarkup } from "./course.js";

/** JSON with sorted keys, so that the order of its fields does not change what a content is. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (typeof v === "object" && v !== null) {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

/** What the editor changes of a course itself. The version is raised by publishing. */
export type CourseFields = Omit<CourseContent, "plugin" | "version" | "lessons"> & {
  /** Lesson ids in course order. One that has no content yet is a new, empty lesson. */
  lessons: string[];
};

/**
 * Names a content exactly. A save says which content it started from: when that is no longer the
 * stored one, somebody saved in between (another tab, another device) and nothing is written.
 */
export type ContentTag = string;

export interface EditorLessonSummary {
  id: string;
  title: Localized;
  /** Languages with a text. */
  languages: string[];
  duration: number | null;
  practice: LessonPractice | null;
  /** Differs from what is published. */
  changed: boolean;
}

/** GET /editor/:plugin */
export interface CourseEditorView {
  plugin: string;
  pluginTitle: string;
  /** Null for a course started in the app and never published. */
  published: { revision: number; version: string; publishedAt: string; source: CourseSource } | null;
  fields: CourseFields;
  /** Of `fields`. */
  tag: ContentTag;
  /** In the order of `fields.lessons`. */
  lessons: EditorLessonSummary[];
  /**
   * Taken out since the last publication: adding one again brings the same lesson back, as it was.
   * Absent from an API older than this page.
   */
  removed?: string[];
  /** Ids of lessons deleted by an earlier publication: never given to another lesson. */
  retired?: string[];
  /** Anything unpublished. */
  changed: boolean;
}

/** GET /editor: what the account may start, and its courses. */
export interface OwnCoursesResponse {
  /** Whether the account is one of those allowed to upload (ADR-0022 §10). */
  mayStart: boolean;
  /** The last one changed first. */
  unpublished: OwnCourse[];
  /** By their addresses. */
  published: PublishedCourse[];
}
export interface OwnCourse {
  plugin: string;
  title: Localized;
  teaches: string;
  textLanguages: string[];
}
export interface PublishedCourse extends OwnCourse {
  /** The draft has changes that learners do not see. */
  changed: boolean;
  /** As on the page of its learners. */
  learners: number;
}
/** POST /editor: an empty draft, that nobody else sees. */
export interface StartCourseRequest {
  /** Its address, for good. */
  plugin: string;
  /** In the first of `textLanguages`. */
  title: string;
  teaches: string;
  textLanguages: string[];
}
export interface StartCourseResponse {
  plugin: string;
}
/** 409 to a start. */
export interface StartRefused {
  error: string;
  /** The course at this address is the caller's own. */
  own?: true;
}

/** GET /editor/:plugin/lessons/:lesson. Titles and texts may be empty in a draft. */
export interface EditorLesson {
  lesson: LessonContent;
  tag: ContentTag;
}

/** PUT /editor/:plugin */
export interface SaveFieldsRequest {
  fields: CourseFields;
  /** The content the change started from. */
  from: ContentTag;
}
/** PUT /editor/:plugin/lessons/:lesson */
export interface SaveLessonRequest {
  lesson: LessonContent;
  from: ContentTag;
}
export interface SaveResponse {
  tag: ContentTag;
}
/** 400 to a save of something that cannot be: the first reasons, also said in English in `error`. Absent from an older API. */
export interface RefusedContent {
  issues?: CourseIssue[];
}
/** 409 to a save: what is stored now. */
export interface FieldsConflict {
  error: string;
  current: { fields: CourseFields; tag: ContentTag };
}
export interface LessonConflict {
  error: string;
  current: EditorLesson;
}

/** GET /editor/:plugin/check: the whole working copy, judged as publishing would. */
export interface CourseCheckResponse {
  /** Of the working copy as a whole: publishing takes it, so that what is published is what was checked. */
  tag: ContentTag;
  changed: boolean;
  issues: CourseIssue[];
  /** What readers will not see, text by text. `lesson` is null for the description. */
  removed: { lesson: string | null; language: string; items: RemovedMarkup[] }[];
  /** Published lessons this publication takes out of the course. */
  withdrawn: string[];
}

/** POST /editor/:plugin/publish, /discard and /delete (only a course never published) */
export interface WorkingCopyRequest {
  tag: ContentTag;
}
export interface CoursePublishResponse {
  revision: number;
  version: string;
}

/** GET /editor/:plugin/sentences: the plugin's own corpora, in the language taught. */
export interface EditorSentencesResponse {
  language: string;
  corpora: { key: string; title: string; sentences: { address: number; text: string; /** `LessonSentence.id`, for one written in a lesson. */ id?: string }[] }[];
}

/** What readers would see differently in a version, compared with the one before it. */
export interface VersionChanges {
  /** Lesson ids. */
  added: string[];
  removed: string[];
  changed: string[];
  /** The lessons they share are in another order. */
  moved: boolean;
  fields: Exclude<keyof CourseFields, "lessons">[];
}
export interface CourseVersion {
  revision: number;
  version: string;
  publishedAt: string;
  /** Null for the first one. */
  changes: VersionChanges | null;
}

/** GET /editor/:plugin/versions: every publication, the last one, which learners see, first. */
export interface CourseVersionsResponse {
  pluginTitle: string;
  versions: CourseVersion[];
  /** Anything unpublished: bringing a version back would replace it. */
  changed: boolean;
  /** Of the working copy as a whole. */
  tag: ContentTag;
}

/** POST /editor/:plugin/restore: a version becomes the draft, in place of the working copy named by `tag`. */
export interface RestoreVersionRequest extends WorkingCopyRequest {
  revision: number;
}
export interface RestoreVersionResponse {
  /** False when the version says the same as what is published. */
  changed: boolean;
}

/** Somebody who added the course, as its owner sees them (ADR-0031). */
export type CourseLearner = (
  | { /** Their account, when they log in. */ did: string }
  | { /** Without an account: theirs in this course, and never given to anybody else. */ number: number }
) & {
  /** Place of the furthest lesson opened or finished, among those published: 1 is the first, 0 none. */
  reached: number;
  /** Day of the last visit, in UTC: the course added, a lesson, or an exercise in its language. */
  day: string;
  /** Level in the language taught, rounded to `COURSE_LEARNERS.ratingStep` without a name. Null: not played, or hidden by the learner. */
  rating: number | null;
};

export const COURSE_LEARNERS = {
  /** The most recent ones sent. `total` and `week` count everybody. */
  rows: 1_000,
  /** A precise level could be looked for in the public records, and give the name away. */
  ratingStep: 50,
} as const;

/** GET /editor/:plugin/learners. Without the owner's own sessions. */
export interface CourseLearnersResponse {
  pluginTitle: string;
  /** Lessons published. */
  lessons: number;
  /** Today in UTC, as `CourseLearner.day`. */
  today: string;
  total: number;
  /** Those who came since Monday. */
  week: number;
  /** The last to come first. */
  learners: CourseLearner[];
}

// The learners' view: GET /editor/:plugin/preview is a `CourseView` and GET
// /editor/:plugin/preview/lessons/:lesson a `LessonView`, of the working copy as it would be published. With
// `?revision=`, these and the exercises below are of that earlier version.

/** POST /editor/:plugin/preview/next: an exercise (`NextItemResponse`) of the working copy, for someone new to it. */
export interface PreviewExerciseRequest {
  /** The lessons finished in this preview: their sentences are practised. */
  lessons: string[];
  /** Exercise keys of the sentences already given in it, the last one last. */
  seen: string[];
  /** The languages of the translation, the first wanted most. */
  hints: string[];
}
