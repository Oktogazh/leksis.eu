// The red dots of the switch at the top: something waits in Learn, Play or Translate.
//
// Only Learn has a rule today: the next lesson of a course with a rhythm is recommended for today. A streak to keep in Play and
// goals in Translate are to be decided; each is one line here once it is.

import type { TFunction } from "i18next";
import { dueLesson } from "@leksis/types";
import { courseState } from "./course-client";
import { localState } from "./learn-client";
import { useCourses, type AddedCourse } from "./use-courses";

export type Place = "learn" | "play" | "translate";
/** What waits in each, in words, for those who do not see the dot. */
export type Notices = Partial<Record<Place, string>>;

/** A lesson is recommended for today: in a course with a rhythm that this person has started or added. */
export const lessonWaits = (courses: readonly AddedCourse[], today = new Date()): boolean =>
  courses.some(({ plugin, course }) => !!course?.rhythm && course.rhythm.every !== "free" && dueLesson(course.lessons, course.rhythm, courseState(plugin, localState().me).done, today) !== null);

export function useNotices(t: TFunction): Notices {
  const courses = useCourses();
  return lessonWaits(courses) ? { learn: t("nav.lessonWaits") } : {};
}
