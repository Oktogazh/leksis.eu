// Client of `/courses/*` and of a learner's progress in a lesson (plugin plan §4).
//
// Progress is written to this browser first, then sent. What was played is a set of stretches that
// the server adds to its own, so sending twice changes nothing and an evening offline is sent later.

import {
  listenedInFull,
  mergePlayed,
  type CourseRhythmUnit,
  type CourseView,
  type LessonProgress,
  type LessonProgressRequest,
  type LessonView,
  type Localized,
  type PlayedRange,
} from "@leksis/types";
import { http, HttpError, raw } from "./learn-client";

export const fetchCourse = (plugin: string) => raw<CourseView>("GET", `/courses/${encodeURIComponent(plugin)}`, undefined, false);
export const fetchLesson = (plugin: string, lesson: string) =>
  raw<LessonView>("GET", `/courses/${encodeURIComponent(plugin)}/lessons/${encodeURIComponent(lesson)}`, undefined, false);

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

/** Days from today, in the learner's time zone, to the next recommended lesson; 0 when it is due. */
export function daysToNextLesson(doneAt: string, every: CourseRhythmUnit, today = new Date()): number {
  if (every === "free") return 0;
  const done = new Date(doneAt);
  const due = Date.UTC(done.getFullYear(), done.getMonth(), done.getDate() + (every === "day" ? 1 : 7));
  return Math.max(0, Math.round((due - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / 86_400_000));
}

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
let memory: Store = {};

/** Read from storage each time: another tab may have written since. */
function readAll(): Store {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Store | null) ?? memory;
  } catch {
    return memory;
  }
}

function write(key: string, p: LocalProgress): void {
  memory = { ...readAll(), [key]: p };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // Storage full or unavailable: kept until the page is closed.
  }
}

const keyOf = (plugin: string, lesson: string) => `${plugin}/${lesson}`;

export function lessonProgress(plugin: string, lesson: string): LocalProgress {
  return readAll()[keyOf(plugin, lesson)] ?? { played: [], listened: false, doneAt: null, position: 0 };
}

/** Note what happened in a lesson. Call `syncLessons` to send it. */
export function recordLesson(
  plugin: string,
  lesson: string,
  event: LessonProgressRequest & { position?: number },
  duration: number | null,
): LocalProgress {
  const p = lessonProgress(plugin, lesson);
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
      if (!changed) delete next.unsent;
      write(key, next);
    }
  })().finally(() => {
    sending = null;
  });
  return sending;
}
if (typeof window !== "undefined") window.addEventListener("online", () => void syncLessons());
