// Client of `/editor/*` (ADR-0025): every call is signed for the connected account.

import type { Agent } from "@atproto/api";
import {
  ACCOUNT_METHODS as M,
  courseDirectory,
  type CourseCheckResponse,
  type CourseContent,
  type CourseEditorView,
  type CourseFields,
  type CoursePublishResponse,
  type CourseLearnersResponse,
  type CourseVersionsResponse,
  type EditorLesson,
  type EditorSentencesResponse,
  type FieldsConflict,
  type LessonConflict,
  type LessonContent,
  type OwnCoursesResponse,
  type RestoreVersionResponse,
  type SaveResponse,
  type StartCourseRequest,
  type StartCourseResponse,
} from "@leksis/types";
import { asAccount } from "./account";
import { forgetKept, settled, type DraftSource, type Stored } from "./draft-sync";

const base = (plugin: string) => `/editor/${encodeURIComponent(plugin)}`;
const lessonBase = (plugin: string, lesson: string) => `${base(plugin)}/lessons/${encodeURIComponent(lesson)}`;

export const fieldsKey = (did: string, plugin: string) => `${did}|${plugin}`;
export const lessonKey = (did: string, plugin: string, lesson: string) => `${did}|${plugin}/${lesson}`;

/** Whatever a page just left was saving is waited for: the answer includes it. */
export async function fetchEditorView(agent: Agent, plugin: string): Promise<CourseEditorView> {
  await settled();
  return asAccount<CourseEditorView>(agent, M.editorCourse, "GET", base(plugin));
}
export const fetchSentences = (agent: Agent, plugin: string) => asAccount<EditorSentencesResponse>(agent, M.editorSentences, "GET", `${base(plugin)}/sentences`);
export const checkWorkingCopy = (agent: Agent, plugin: string) => asAccount<CourseCheckResponse>(agent, M.editorCheck, "GET", `${base(plugin)}/check`);
export const publishWorkingCopy = (agent: Agent, plugin: string, tag: string) =>
  asAccount<CoursePublishResponse>(agent, M.editorPublish, "POST", `${base(plugin)}/publish`, { tag });
export const discardChanges = (agent: Agent, plugin: string, tag: string) => asAccount<object>(agent, M.editorDiscard, "POST", `${base(plugin)}/discard`, { tag });

export async function fetchOwnCourses(agent: Agent): Promise<OwnCoursesResponse> {
  await settled();
  return asAccount<OwnCoursesResponse>(agent, M.editorOwnCourses, "GET", "/editor", undefined, undefined, true);
}
export const startCourse = (agent: Agent, course: StartCourseRequest) => asAccount<StartCourseResponse>(agent, M.editorStart, "POST", "/editor", course);
/** Only a course never published. What this browser kept of it goes too: another may take its address. */
export async function deleteCourse(agent: Agent, did: string, plugin: string, tag: string): Promise<void> {
  await asAccount<object>(agent, M.editorDelete, "POST", `${base(plugin)}/delete`, { tag });
  forgetKept(fieldsKey(did, plugin), `${fieldsKey(did, plugin)}/`);
}

export async function fetchVersions(agent: Agent, plugin: string): Promise<CourseVersionsResponse> {
  await settled();
  return asAccount<CourseVersionsResponse>(agent, M.editorVersions, "GET", `${base(plugin)}/versions`);
}
/** With this browser's learner session: the owner's own visits are not a learner's. */
export const fetchLearners = (agent: Agent, plugin: string): Promise<CourseLearnersResponse> =>
  asAccount<CourseLearnersResponse>(agent, M.editorLearners, "GET", `${base(plugin)}/learners`, undefined, undefined, true);
/** `tag`: the draft that the version replaces, as `fetchVersions` named it. */
export const restoreVersion = (agent: Agent, plugin: string, revision: number, tag: string) =>
  asAccount<RestoreVersionResponse>(agent, M.editorRestore, "POST", `${base(plugin)}/restore`, { revision, tag });

/** `onView`: the rest of what the server says of the course, each time the fields are read. */
export const fieldsSource = (agent: Agent, did: string, plugin: string, onView: (v: CourseEditorView) => void): DraftSource<CourseFields> => ({
  key: fieldsKey(did, plugin),
  load: async () => {
    const v = await fetchEditorView(agent, plugin);
    onView(v);
    return { content: v.fields, tag: v.tag };
  },
  save: async (fields, from) => (await asAccount<SaveResponse>(agent, M.editorSaveCourse, "PUT", base(plugin), { fields, from })).tag,
  current: (body): Stored<CourseFields> => {
    const { fields, tag } = (body as FieldsConflict).current;
    return { content: fields, tag };
  },
});

export const lessonSource = (agent: Agent, did: string, plugin: string, lesson: string): DraftSource<LessonContent> => ({
  key: lessonKey(did, plugin, lesson),
  load: async () => {
    const l = await asAccount<EditorLesson>(agent, M.editorLesson, "GET", lessonBase(plugin, lesson));
    return { content: l.lesson, tag: l.tag };
  },
  save: async (content, from) => (await asAccount<SaveResponse>(agent, M.editorSaveLesson, "PUT", lessonBase(plugin, lesson), { lesson: content, from })).tag,
  current: (body): Stored<LessonContent> => {
    const { lesson: content, tag } = (body as LessonConflict).current;
    return { content, tag };
  },
});

/** The working copy as the importer's directory, in one zip file. */
export async function exportCourse(agent: Agent, plugin: string): Promise<void> {
  const course = await asAccount<CourseContent>(agent, M.editorExport, "GET", `${base(plugin)}/export`);
  const { strToU8, zipSync } = await import("fflate");
  const files = Object.fromEntries(Object.entries(courseDirectory(course)).map(([path, text]) => [`${plugin}/${path}`, strToU8(text)]));
  const url = URL.createObjectURL(new Blob([zipSync(files) as Uint8Array<ArrayBuffer>], { type: "application/zip" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${plugin}-${course.version}.zip`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
