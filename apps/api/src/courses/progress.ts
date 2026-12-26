// A learner's progress in a course, on their `learners` document (plugin plan §5).

import type { Database } from "arangojs";
import {
  COURSE_ID_RE,
  isPracticeDate,
  LESSON_ID_RE,
  listenedInFull,
  mergePlayed,
  ownEntry,
  type CourseProgress,
  type LearnerCourseRequest,
  type LearnerDoc,
  type LessonProgress,
  type LessonProgressRequest,
  type PlayedRange,
} from "@leksis/types";
import { LearnError } from "../learning/service";
import { addRefusal } from "./access";
import { courseGate, lessonLength } from "./read";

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
  const found = await lessonLength(db, plugin, lesson);
  if (found === "private") throw new LearnError(403, "the lessons of this plugin are private");
  if (!found) throw new LearnError(404, "lesson not found");

  let after!: LessonProgress;
  await updateCourse(db, learner, plugin, (course) => {
    const at = new Date().toISOString();
    after = nextProgress(ownEntry(course?.lessons, lesson), { played, finished: body.finished === true }, found.duration, at);
    return {
      lastLesson: body.opened === true ? lesson : (course?.lastLesson ?? null),
      lastOpenedAt: body.opened === true ? at : (course?.lastOpenedAt ?? null),
      lessons: { [lesson]: after },
    };
  });
  return after;
}

/** Add or remove a course, or put its home banner away for a day. Nothing of the progress is deleted. */
export async function saveLearnerCourse(db: Database, { _key: learner, did }: Pick<LearnerDoc, "_key" | "did">, plugin: string, body: LearnerCourseRequest): Promise<LearnerDoc> {
  if (!COURSE_ID_RE.test(plugin)) throw new LearnError(400, "invalid course");
  const { added, dismissedOn } = body;
  if (added === undefined && dismissedOn === undefined) throw new LearnError(400, "send added or dismissedOn");
  if (added !== undefined && typeof added !== "boolean") throw new LearnError(400, "added must be true or false");
  if (dismissedOn !== undefined && !isPracticeDate(dismissedOn)) throw new LearnError(400, "dismissedOn must be a day, YYYY-MM-DD");
  // A course that is gone or private can still be removed.
  const gate = added === true ? await courseGate(db, plugin) : null;
  if (added === true && !gate) throw new LearnError(404, "course not found");
  const at = new Date().toISOString();
  return updateCourse(db, learner, plugin, (course) => {
    const refused = gate && addRefusal(gate, { account: !!did, added: !!course?.addedAt });
    if (refused) throw new LearnError(403, refused);
    if (!course && added !== true) throw new LearnError(404, "course not added");
    return {
      lastLesson: course?.lastLesson ?? null,
      lastOpenedAt: course?.lastOpenedAt ?? null,
      lessons: {},
      ...(added === undefined || added === !!course?.addedAt ? {} : { addedAt: added ? at : null, changedAt: at }),
      // The message before adding says that the owner sees the name.
      ...(added && did ? { nameShown: true } : {}),
      ...(dismissedOn === undefined ? {} : { dismissedOn }),
    };
  });
}

/** Merge `change` into one course of the learner, recomputed when the document changed meanwhile. */
async function updateCourse(
  db: Database,
  learner: string,
  plugin: string,
  change: (course: CourseProgress | undefined) => CourseProgress,
): Promise<LearnerDoc> {
  const learners = db.collection("learners");
  for (let i = 0; i < 5; i++) {
    const doc = (await learners.document(learner)) as LearnerDoc & { _rev: string };
    const patch = change(ownEntry(doc.courses, plugin));
    try {
      const saved = await learners.update(learner, { courses: { [plugin]: patch } }, { ifMatch: doc._rev, mergeObjects: true, returnNew: true });
      return saved.new as LearnerDoc;
    } catch (err) {
      // 1200: the document changed meanwhile (an answer, another tab). Recompute.
      if ((err as { errorNum?: number }).errorNum !== 1200) throw err;
      await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
    }
  }
  throw new LearnError(409, "learner is busy, try again");
}
