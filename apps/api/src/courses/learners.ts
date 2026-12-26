// Who follows a course, and how far they are: for the plugin's owner alone (ADR-0031). The caller has checked that.
//
// A learner is an account that added the course, with all its browsers (ADR-0039). Neither a browser without an account nor an
// account that is no longer in use is counted.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { COURSE_LEARNERS, periodStart, type CourseLearner, type CourseLearnersResponse, type CourseProgress, type LearnerDoc, type LearnerLanguage } from "@leksis/types";
import { hiddenByAccount } from "../learning/linked";

/** `language`: null when not played, or hidden by the learner. */
export type LearnerRow = Pick<LearnerDoc, "_key"> & { did: string; course: CourseProgress; language: LearnerLanguage | null; hidden: boolean };

/** One line per account, the last to come first. `lessons`: those of the course as published, in order. */
export function linesOf(rows: readonly LearnerRow[], lessons: readonly string[], now: Date): CourseLearner[] {
  const place = new Map(lessons.map((id, i) => [id, i + 1]));
  const today = now.toISOString().slice(0, 10);
  const people = new Map<string, LearnerRow[]>();
  for (const row of rows) people.set(row.did, [...(people.get(row.did) ?? []), row]);
  const lines = [...people].map(([did, sessions]): CourseLearner => {
    const reached = Math.max(0, ...sessions.flatMap(({ course }) => Object.keys(course.lessons).map((id) => place.get(id) ?? 0)));
    // Each session of an account takes up its level: the last one played has it. Hidden on one linked device, hidden.
    const played = sessions.some((s) => s.hidden) ? [] : sessions.flatMap(({ language }) => (language?.lastPlayedAt ? [{ at: language.lastPlayedAt, r: language.rating.r }] : []));
    const level = played.sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    const dates = sessions.flatMap(({ course }) => [course.addedAt, course.lastOpenedAt, ...Object.values(course.lessons).flatMap((l) => [l.openedAt, l.doneAt])]);
    const day = [...dates, level?.at].reduce<string>((a, b) => (b && b > a ? b : a), "").slice(0, 10);
    return {
      did,
      reached,
      // A device's clock may be ahead.
      day: day > today ? today : day,
      rating: level ? Math.round(level.r) : null,
    };
  });
  return lines.sort((a, b) => (a.day === b.day ? (a.did < b.did ? -1 : 1) : a.day < b.day ? 1 : -1));
}

export interface LearnersQuery {
  plugin: string;
  teaches: string;
  lessons: readonly string[];
  /** Whose own visits are left out… */
  owner: string;
  /** …with those of the browser they ask from (a session's secret; an unknown one is no matter). */
  session?: string;
}

/** The accounts not in use now, as their servers said. */
const away = aql`(FOR m IN leaderboardMembers FILTER m.inactive == true RETURN m.did)`;

/** How many follow each of these courses, as `courseLearners` counts them, in one reading of the learners. A course without any is absent. */
export async function countLearners(db: Database, plugins: readonly string[], { owner, session }: Pick<LearnersQuery, "owner" | "session">): Promise<Map<string, number>> {
  if (!plugins.length) return new Map();
  return new Map((await (await db.query(aql`
    LET away = ${away}
    FOR l IN learners
      FILTER l.did != null AND l.courses != null AND l.did != ${owner} AND l.did NOT IN away AND l.secretHash != ${ownHash(session)}
      FOR p IN ${plugins}
        FILTER l.courses[p].addedAt != null
        COLLECT plugin = p, person = l.did
        COLLECT course = plugin WITH COUNT INTO n
        RETURN [course, n]`)).all()) as [string, number][]);
}

const ownHash = (session: string | undefined): string => (session ? createHash("sha256").update(session).digest("hex") : "");

async function readRows(db: Database, { plugin, teaches, lessons, owner, session }: LearnersQuery): Promise<LearnerRow[]> {
  // Nobody can follow a course that was never published.
  if (!lessons.length) return [];
  const rows = (await (await db.query(aql`
    LET away = ${away}
    FOR l IN learners
      FILTER l.did != null
      LET course = l.courses[${plugin}]
      FILTER course.addedAt != null AND l.did != ${owner} AND l.did NOT IN away AND l.secretHash != ${ownHash(session)}
      RETURN { _key: l._key, did: l.did, course, language: l.languages[${teaches}], hidden: ${teaches} IN (l.hidden || []) }`)).all()) as LearnerRow[];
  // Also on a device that does not follow the course.
  const hidden = await hiddenByAccount(db, rows.map((r) => r.did));
  for (const row of rows) row.hidden ||= hidden.get(row.did)?.includes(teaches) ?? false;
  return rows;
}

export async function courseLearners(db: Database, q: LearnersQuery, now = new Date()): Promise<Omit<CourseLearnersResponse, "pluginTitle" | "lessons">> {
  const all = linesOf(await readRows(db, q), q.lessons, now);
  const monday = periodStart("week", now)!.toISOString().slice(0, 10);
  return {
    today: now.toISOString().slice(0, 10), total: all.length, week: all.filter((l) => l.day >= monday).length,
    learners: all.slice(0, COURSE_LEARNERS.rows),
  };
}
