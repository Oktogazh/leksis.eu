// The learner of the preview (ADR-0025): someone who has just added the course, held in the memory of
// the page. They finish lessons and answer exercises like anybody, by the same rules, and nothing is
// written: not in this browser, not on the server, not on the account.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS as M, LEARNING_SETTINGS, ownEntry, type CourseView, type LessonSummary, type LessonView, type NextItemResponse, type PreviewExerciseRequest } from "@leksis/types";
import i18n from "../i18n";
import { asAccount } from "./account";
import { openLessons, progressAfter, type CourseState, type LocalProgress } from "./course-client";
import { settled } from "./draft-sync";
import { empty, HttpError, localState, localVerdict, roundFrom, type LocalState } from "./learn-client";
import type { Learner } from "./learner";
import { previewPath } from "./routes";

/** `page`: "", a lesson or the next exercise, of the draft or of the version `revision`. */
const address = (plugin: string, page: string, revision?: number) =>
  `/editor/${encodeURIComponent(plugin)}/preview${page}${revision === undefined ? "" : `?revision=${revision}`}`;

/** A draft may have no title yet: its lessons must still be told apart. */
const named = <T extends Pick<LessonSummary, "id" | "title">>(l: T, language: string): T =>
  Object.keys(l.title).length ? l : { ...l, title: { [language]: i18n.t("editor.noTitle", { id: l.id }) } };

/** The working copy, or an earlier version, as a published course. Whatever the editor just left was saving is waited for. */
export async function fetchPreview(agent: Agent, plugin: string, revision?: number): Promise<CourseView> {
  await settled();
  const course = await asAccount<CourseView>(agent, M.editorPreview, "GET", address(plugin, "", revision));
  return { ...course, lessons: course.lessons.map((l) => named(l, course.textLanguages[0]!)) };
}

export function previewLearner(agent: Agent, course: CourseView, revision?: number): Learner {
  const { plugin, teaches } = course;
  const { keyboard, ownKeyboards } = localState();
  let state: LocalState = { ...empty(), study: teaches, keyboard, ownKeyboards };
  let place: CourseState = { added: true, lastLesson: null, lastOpenedAt: null, done: {} };
  const lessons = new Map<string, LocalProgress>();
  let seen: string[] = [];
  const listeners = new Set<() => void>();
  const changed = (s: Partial<LocalState> = {}) => {
    state = { ...state, ...s };
    listeners.forEach((f) => f());
  };
  const lessonProgress = (_plugin: string, lesson: string): LocalProgress => lessons.get(lesson) ?? { played: [], listened: false, doneAt: null, position: 0 };

  return {
    preview: true,
    paths: {
      pluginPath: () => previewPath(plugin, "course", null, null, revision),
      learnPath: () => previewPath(plugin, "learn", null, null, revision),
      lessonPath: (_plugin, lesson, second) => previewPath(plugin, "lesson", lesson, second, revision),
      playPath: (_language, ofCourse) => previewPath(plugin, ofCourse ? "practice" : "play", null, null, revision),
    },
    localState: () => state,
    onLocalChange: (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    setPreference: (p) => changed(p),
    refresh: () => undefined,

    knownCourse: () => course,
    fetchCourse: async () => course,
    fetchLesson: async (_plugin, lesson) => {
      await settled();
      const l = await asAccount<LessonView>(agent, M.editorPreviewLesson, "GET", address(plugin, `/lessons/${encodeURIComponent(lesson)}`, revision));
      const language = l.course.textLanguages[0]!;
      return { lesson: { ...named(l, language), previous: l.previous && named(l.previous, language), next: l.next && named(l.next, language) }, toAll: true, asOwner: false };
    },
    courseState: () => place,
    setCourseAdded: async (_plugin, added) => {
      place = { ...place, added };
      changed();
    },
    lessonProgress,
    recordLesson: (_plugin, lesson, event, duration) => {
      const p = progressAfter(lessonProgress(plugin, lesson), event, duration);
      lessons.set(lesson, p);
      place = {
        ...place,
        ...(event.opened ? { lastLesson: lesson, lastOpenedAt: new Date().toISOString() } : {}),
        ...(p.doneAt ? { done: { ...place.done, [lesson]: p.doneAt } } : {}),
      };
      changed();
      return p;
    },
    syncLessons: async () => undefined,
    noteLesson: () => undefined,
    progressChanged: () => undefined,

    nextRound: (_source, hints) => {
      // As GET /learn/next says it.
      const done = course.lessons.slice(0, openLessons(course, { connected: true, added: place.added })).map((l) => l.id).filter((id) => ownEntry(place.done, id) !== undefined);
      if (!place.added && !done.length) return Promise.reject(new HttpError(403, "add this course to practise its lessons"));
      if (!done.length) return Promise.reject(new HttpError(409, "no lesson of this course is finished yet"));
      return roundFrom(async () => {
        const next = await asAccount<NextItemResponse>(agent, M.editorPreviewNext, "POST", address(plugin, "/next", revision), { lessons: done, seen, hints: hints.slice(0, 20) } satisfies PreviewExerciseRequest);
        const key = `${next.item.kind === "segment" ? "s" : "e"}:${next.item.key}`;
        seen = [...seen.filter((k) => k !== key), key].slice(-LEARNING_SETTINGS.recentWindow);
        return next;
      }, hints[0] ?? null);
    },
    answer: async (round, text, helped) => {
      const verdict = localVerdict(round, text, helped);
      return { verdict, solution: verdict === "retry" ? null : (round.mask.answers[0] ?? null), server: null };
    },
    fillReserve: async () => undefined,
    noteRound: () => undefined,
  };
}
