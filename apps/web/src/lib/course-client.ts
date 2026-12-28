// Client of `/courses/*` and of a learner's progress in a lesson (plugin plan §4).
//
// Progress is written to this browser first, then sent. What was played is a set of stretches that
// the server adds to its own, so sending twice changes nothing and an evening offline is sent later.

import type { Agent } from "@atproto/api";
import {
  ACCOUNT_METHODS,
  listenedInFull,
  mergePlayed,
  ownEntry,
  type ClosedLesson,
  type CourseView,
  type LearnerView,
  type LessonProgress,
  type LessonProgressRequest,
  type LessonSummary,
  type LessonView,
  type Localized,
  type PlayedRange,
} from "@leksis/types";
import { asAccount } from "./account";
import { learnerKey } from "./learner-owner";
import { http, HttpError, raw, updateCourse } from "./learn-client";

const known = new Map<string, CourseView>();
/** The course as last fetched since the page was opened: shown at once while it is fetched again. */
export const knownCourse = (plugin: string): CourseView | undefined => known.get(plugin);
export async function fetchCourse(plugin: string): Promise<CourseView> {
  const course = await raw<CourseView>("GET", `/courses/${encodeURIComponent(plugin)}`, undefined, false);
  known.set(plugin, course);
  return course;
}
/** What the server says of a lesson it keeps closed. */
export function closedLesson(err: unknown): ClosedLesson | null {
  const body = err instanceof HttpError && err.status === 403 ? (err.body as Partial<ClosedLesson> | null) : null;
  return body?.why && body.lesson ? (body as ClosedLesson) : null;
}

/** How many lessons, from the first, open for this person: all of them for an account that added the course. */
export const openLessons = (course: Pick<CourseView, "freeLessons" | "lessons">, { connected, added }: { connected: boolean; added: boolean }): number =>
  (connected && added) || course.freeLessons === undefined ? course.lessons.length : Math.min(course.freeLessons, course.lessons.length);

/** `toAll`: open to everybody. `asOwner`: a private plugin, read by its owner; its course cannot be added. */
export interface FoundLesson {
  lesson: LessonView;
  toAll: boolean;
  asOwner: boolean;
}

/** `agent`: the connected account, which opens what is closed to others: a course it added, one of its own. */
export async function fetchLesson(plugin: string, lesson: string, agent: Agent | null): Promise<FoundLesson> {
  const path = `/courses/${encodeURIComponent(plugin)}/lessons/${encodeURIComponent(lesson)}`;
  try {
    return { lesson: await raw<LessonView>("GET", path, undefined, false), toAll: true, asOwner: false };
  } catch (err) {
    if (!agent || !(err instanceof HttpError) || err.status !== 403) throw err;
    return { lesson: await asAccount<LessonView>(agent, ACCOUNT_METHODS.getLesson, "GET", path), toAll: false, asOwner: !closedLesson(err) };
  }
}

/** The text language to show: the interface's, then the browser's, then the course's own order. */
export function pickLanguage(text: Localized, interfaceLanguage: string, courseLanguages: readonly string[]): string {
  const available = Object.keys(text);
  const base = (tag: string) => tag.toLowerCase().split("-")[0];
  for (const want of [interfaceLanguage, ...navigator.languages]) {
    const found = available.find((l) => l === want.toLowerCase()) ?? available.find((l) => base(l) === base(want));
    if (found) return found;
  }
  return courseLanguages.find((l) => available.includes(l)) ?? available[0] ?? "";
}

/** `title` in the language `pickLanguage` chooses. */
export const pickText = (text: Localized, interfaceLanguage: string, courseLanguages: readonly string[]): string =>
  text[pickLanguage(text, interfaceLanguage, courseLanguages)] ?? "";

/** The course's own title, or its plugin's. */
export const courseTitle = (c: Pick<CourseView, "title" | "pluginTitle" | "textLanguages">, interfaceLanguage: string): string =>
  (c.title && pickText(c.title, interfaceLanguage, c.textLanguages)) || c.pluginTitle;

/** The length of a lesson's recording in minutes, or null without one. */
export const courseMinutes = (l: LessonSummary): number | null => (l.duration ? Math.max(1, Math.round(l.duration / 60)) : null);

// ---- progress --------------------------------------------------------------------------------

const STORAGE_KEY = "leksis.lessons.v1";

export interface LocalProgress {
  played: PlayedRange[];
  listened: boolean;
  doneAt: string | null;
  /** Where the learner stopped, in seconds. Kept in this browser only. */
  position: number;
  /** Not sent yet: what the next request must say besides `played`. */
  unsent?: Pick<LessonProgressRequest, "opened" | "finished">;
}

type Store = Record<string, LocalProgress>;
/** What the storage would not take, by its key: kept until the page is closed. */
const memory: Record<string, Store> = {};

/** Read from storage each time: another tab may have written since. */
function readAll(): Store {
  const key = learnerKey(STORAGE_KEY);
  if (memory[key]) return memory[key];
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as Store | null) ?? {};
  } catch {
    return {};
  }
}

function write(key: string, p: LocalProgress): void {
  const all = { ...readAll(), [key]: p };
  const at = learnerKey(STORAGE_KEY);
  try {
    localStorage.setItem(at, JSON.stringify(all));
    delete memory[at];
  } catch {
    memory[at] = all;
  }
}

const keyOf = (plugin: string, lesson: string) => `${plugin}/${lesson}`;

export function lessonProgress(plugin: string, lesson: string): LocalProgress {
  return readAll()[keyOf(plugin, lesson)] ?? { played: [], listened: false, doneAt: null, position: 0 };
}

export type LessonEvent = LessonProgressRequest & { position?: number };

/** What `event` makes of the progress in a lesson. */
export function progressAfter(p: LocalProgress, event: LessonEvent, duration: number | null): LocalProgress {
  const played = p.listened || duration === null ? [] : mergePlayed([...p.played, ...(event.played ?? [])], duration);
  const listened = p.listened || (duration !== null && listenedInFull(played, duration));
  const next: LocalProgress = {
    played,
    listened,
    doneAt: p.doneAt ?? (listened || event.finished ? new Date().toISOString() : null),
    position: event.position ?? p.position,
  };
  const news = event.opened || event.finished || JSON.stringify(played) !== JSON.stringify(p.played);
  if (p.unsent || news) {
    next.unsent = { ...p.unsent, ...(event.opened ? { opened: true } : {}), ...(event.finished ? { finished: true } : {}) };
  }
  return next;
}

/** Note what happened in a lesson. Call `syncLessons` to send it. */
export function recordLesson(plugin: string, lesson: string, event: LessonEvent, duration: number | null): LocalProgress {
  const next = progressAfter(lessonProgress(plugin, lesson), event, duration);
  write(keyOf(plugin, lesson), next);
  return next;
}

let sending: Promise<void> | null = null;

/** Send everything not sent yet, the lessons of an earlier sitting included. Never throws. */
export function syncLessons(): Promise<void> {
  sending ??= (async () => {
    // What happens while a request is on its way is sent by the next turn.
    for (;;) {
      const waiting = Object.entries(readAll()).find(([, p]) => p.unsent);
      if (!waiting) return;
      const [key, p] = waiting;
      const [plugin, lesson] = key.split("/") as [string, string];
      // `listened` empties the stretches here too, so the last ones are sent as the whole recording.
      const body: LessonProgressRequest = { ...p.unsent, played: p.listened ? [[0, Number.MAX_SAFE_INTEGER]] : p.played };
      let saved: LessonProgress | null = null;
      try {
        saved = await http<LessonProgress>("PUT", `/learn/me/courses/${plugin}/lessons/${lesson}`, body);
      } catch (err) {
        // A lesson withdrawn since is dropped; anything else waits for the next time.
        if (!(err instanceof HttpError) || ![400, 403, 404].includes(err.status)) return;
      }
      const now = readAll()[key]!;
      const changed = JSON.stringify([now.played, now.unsent, now.listened]) !== JSON.stringify([p.played, p.unsent, p.listened]);
      const next: LocalProgress = {
        ...now,
        listened: now.listened || !!saved?.listened,
        doneAt: saved?.doneAt ?? now.doneAt,
      };
      // What was heard on another device counts here too.
      next.played = next.listened ? [] : mergePlayed([...now.played, ...(saved?.played ?? [])], Number.MAX_SAFE_INTEGER);
      if (!changed) delete next.unsent;
      write(key, next);
    }
  })().finally(() => {
    sending = null;
  });
  return sending;
}
if (typeof window !== "undefined") window.addEventListener("online", () => void syncLessons());

// ---- the learner's place in a course ----------------------------------------------------------

export interface CourseState {
  added: boolean;
  lastLesson: string | null;
  lastOpenedAt: string | null;
  /** Lesson id → when it was over, here or on another device. */
  done: Record<string, string>;
}

/** What the server last said of the learner (`me`), with what this browser noted and may not have sent yet. */
export function courseState(plugin: string, me: LearnerView | null): CourseState {
  const saved = ownEntry(me?.courses, plugin);
  const done: Record<string, string> = {};
  const note = (lesson: string, at: string | null) => {
    const before = ownEntry(done, lesson);
    if (at && (!before || Date.parse(at) < Date.parse(before))) done[lesson] = at;
  };
  for (const [lesson, p] of Object.entries(saved?.lessons ?? {})) note(lesson, p.doneAt);
  for (const [key, p] of Object.entries(readAll())) if (key.startsWith(`${plugin}/`)) note(key.slice(plugin.length + 1), p.doneAt);
  return {
    added: !!saved?.addedAt,
    lastLesson: saved?.lastLesson ?? null,
    lastOpenedAt: saved?.lastOpenedAt ?? null,
    done,
  };
}

/** Add the course to the learner's own, or remove it; their progress is kept either way. */
export const setCourseAdded = (plugin: string, added: boolean): Promise<void> => updateCourse(plugin, { added });

/** `texts` with this one in `tag`; an erased text is a language without one, not an empty text. */
export function withText(texts: Record<string, string> | undefined, tag: string, text: string): Record<string, string> {
  const { [tag]: _before, ...rest } = texts ?? {};
  void _before;
  return text ? { ...rest, [tag]: text } : rest;
}
