// Who may open a lesson and who may add a course: the one place that says so (ADR-0039). A payment will only add a
// condition here.

import { aql, type Database } from "arangojs";
import { FREE_LESSONS } from "@leksis/types";

export interface CourseGate {
  plugin: string;
  private: boolean;
  owner: string;
}

/** `account`: it takes an account; `add`: this account has not added the course. */
export type LessonAccess = "open" | "private" | "account" | "add";

/** `i`: the place of the lesson in the course, from 0. `account` gives the DID of whoever asks, and is asked only when it matters. */
export async function lessonAccess(db: Database, course: CourseGate, i: number, account: () => Promise<string | null>): Promise<LessonAccess> {
  if (!course.private && i < FREE_LESSONS) return "open";
  const did = await account();
  if (did === course.owner) return "open";
  if (course.private) return "private";
  if (!did) return "account";
  return (await hasAdded(db, course.plugin, did)) ? "open" : "add";
}

/** On any device of the account. */
async function hasAdded(db: Database, plugin: string, did: string): Promise<boolean> {
  const cursor = await db.query(aql`
    FOR l IN learners
      FILTER l.did == ${did} AND l.courses[${plugin}].addedAt != null
      LIMIT 1
      RETURN true`);
  return (await cursor.next()) === true;
}

/** Why a learner may not add this course; null when they may. One added earlier without an account stays. */
export const addRefusal = (course: { private: boolean }, learner: { account: boolean; added: boolean }): string | null =>
  course.private ? "the lessons of this plugin are private" : learner.account || learner.added ? null : "adding a course takes an account";
