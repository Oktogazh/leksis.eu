// A learner's progress in a course, on their `learners` document (plugin plan §5).

import type { Database } from "arangojs";
import {
  COURSE_ID_RE,
  LESSON_ID_RE,
  listenedInFull,
  mergePlayed,
  type CourseProgress,
  type LearnerDoc,
  type LessonProgress,
  type LessonProgressRequest,
  type PlayedRange,
} from "@leksis/types";
import { LearnError } from "../learning/service";
import { getLesson } from "./read";

/** Most stretches one request may send. */
const MAX_SENT = 1000;

function parsePlayed(v: unknown): PlayedRange[] {
  if (v === undefined) return [];
  const ok =
    Array.isArray(v) && v.length <= MAX_SENT &&
    v.every((r) => Array.isArray(r) && r.length === 2 && r.every((s) => typeof s === "number" && Number.isFinite(s)));
  if (!ok) throw new LearnError(400, `played must be at most ${MAX_SENT} pairs of seconds`);
  return v as PlayedRange[];
}

/** The lesson's progress after a request. `duration` is null for a lesson without recording. */
export function nextProgress(
  before: LessonProgress | undefined,
  req: { played: PlayedRange[]; finished: boolean },
  duration: number | null,
  now: string,
): LessonProgress {
  const played = duration === null ? [] : mergePlayed([...(before?.played ?? []), ...req.played], duration);
  const listened = before?.listened === true || (duration !== null && listenedInFull(played, duration));
  return {
    openedAt: before?.openedAt ?? now,
    listened,
    doneAt: before?.doneAt ?? (listened || req.finished ? now : null),
    played: listened ? [] : played,
  };
}

export async function saveLessonProgress(
  db: Database,
  learner: string,
  plugin: string,
  lesson: string,
  body: LessonProgressRequest,
): Promise<LessonProgress> {
  if (!COURSE_ID_RE.test(plugin) || !LESSON_ID_RE.test(lesson)) throw new LearnError(400, "invalid lesson");
  const played = parsePlayed(body.played);
  const found = await getLesson(db, plugin, lesson);
  if (found === "private") throw new LearnError(403, "the lessons of this plugin are private");
  if (!found) throw new LearnError(404, "lesson not found");

  const learners = db.collection("learners");
  for (let i = 0; i < 5; i++) {
    const doc = (await learners.document(learner)) as LearnerDoc & { _rev: string };
    // Own keys only: "constructor" is a valid plugin or lesson id.
    const course = doc.courses && Object.hasOwn(doc.courses, plugin) ? doc.courses[plugin] : undefined;
    const before = course && Object.hasOwn(course.lessons, lesson) ? course.lessons[lesson] : undefined;
    const at = new Date().toISOString();
    const after = nextProgress(before, { played, finished: body.finished === true }, found.media?.duration ?? null, at);
    const patch: CourseProgress = {
      lastLesson: body.opened === true ? lesson : (course?.lastLesson ?? null),
      lastOpenedAt: body.opened === true ? at : (course?.lastOpenedAt ?? null),
      lessons: { [lesson]: after },
    };
    try {
      await learners.update(learner, { courses: { [plugin]: patch } }, { ifMatch: doc._rev, mergeObjects: true });
      return after;
    } catch (err) {
      // 1200: the document changed meanwhile (an answer, another tab). Recompute.
      if ((err as { errorNum?: number }).errorNum !== 1200) throw err;
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
    }
  }
  throw new LearnError(409, "learner is busy, try again");
}
