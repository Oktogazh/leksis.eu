// Who is learning on the pages of a course: the person using the app, whose progress counts, or
// nobody, when the owner of a course looks at their draft (`preview-learner.ts`). The pages take
// everything that reads or writes progress from here, so that the preview is the real pages.

import { createContext, useContext } from "react";
import * as courses from "./course-client";
import * as play from "./learn-client";
import * as practice from "./practice";
import * as routes from "./routes";

export interface Learner {
  /** The learners' view of a draft: nothing done in it is kept. */
  preview: boolean;
  /** Where the links of these pages lead. */
  paths: Pick<typeof routes, "pluginPath" | "learnPath" | "lessonPath" | "playPath">;

  localState: typeof play.localState;
  onLocalChange: typeof play.onLocalChange;
  setPreference: typeof play.setPreference;
  /** Read again where the learner is: they may have gone on from another device. */
  refresh: () => void;

  knownCourse: typeof courses.knownCourse;
  fetchCourse: typeof courses.fetchCourse;
  fetchLesson: typeof courses.fetchLesson;
  courseState: typeof courses.courseState;
  setCourseAdded: typeof courses.setCourseAdded;
  lessonProgress: typeof courses.lessonProgress;
  recordLesson: typeof courses.recordLesson;
  syncLessons: typeof courses.syncLessons;
  noteLesson: typeof practice.noteLesson;
  progressChanged: typeof practice.progressChanged;

  nextRound: typeof play.nextRound;
  answer: typeof play.answer;
  fillReserve: typeof play.fillReserve;
  noteRound: typeof practice.noteRound;
}

export const realLearner: Learner = {
  ...courses,
  ...play,
  ...practice,
  preview: false,
  paths: routes,
  refresh: () => {
    if (play.localState().secret) play.fetchMe().catch(() => undefined);
  },
};

const LearnerContext = createContext<Learner>(realLearner);
export const LearnerProvider = LearnerContext.Provider;
export const useLearner = (): Learner => useContext(LearnerContext);
