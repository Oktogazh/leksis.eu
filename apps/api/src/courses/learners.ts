// Who follows a course, and how far they are: for the plugin's owner alone (ADR-0031). The caller has checked that.
//
// A learner is an account that added the course, with all its browsers (ADR-0039). A browser without an account is not
// counted. An account that hid its name before is counted without it, until it adds the course again, told what its owner sees.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { COURSE_LEARNERS, periodStart, type CourseLearner, type CourseLearnersResponse, type CourseProgress, type LearnerDoc, type LearnerLanguage } from "@leksis/types";
import { hiddenByAccount, nameHidden, notInUse } from "../learning/linked";

/** `language`: null when not played, or hidden by the learner. `unnamed`: counted, and no more. */
export type LearnerRow = Pick<LearnerDoc, "_key"> & { did: string; unnamed?: boolean; course: CourseProgress; language: LearnerLanguage | null; hidden: boolean };

export type Line = CourseLearner & { unnamed: boolean };

/** One line per account, the last to come first. `lessons`: those of the course as published, in order. */
export function linesOf(rows: readonly LearnerRow[], lessons: readonly string[], now: Date): Line[] {
  const place = new Map(lessons.map((id, i) => [id, i + 1]));
  const today = now.toISOString().slice(0, 10);
  const people = new Map<string, LearnerRow[]>();
  for (const row of rows) people.set(row.did, [...(people.get(row.did) ?? []), row]);
  const lines = [...people].map(([did, sessions]): Line => {
    const reached = Math.max(0, ...sessions.flatMap(({ course }) => Object.keys(course.lessons).map((id) => place.get(id) ?? 0)));
    // Each session of an account takes up its level: the last one played has it. Hidden on one linked device, hidden.
    const played = sessions.some((s) => s.hidden) ? [] : sessions.flatMap(({ language }) => (language?.lastPlayedAt ? [{ at: language.lastPlayedAt, r: language.rating.r }] : []));
    const level = played.sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    const dates = sessions.flatMap(({ course }) => [course.addedAt, course.lastOpenedAt, ...Object.values(course.lessons).flatMap((l) => [l.openedAt, l.doneAt])]);
    const day = [...dates, level?.at].reduce<string>((a, b) => (b && b > a ? b : a), "").slice(0, 10);
    return {
      did,
      unnamed: sessions.some((s) => s.unnamed),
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

/** The account of a session `l`, also when linked as before ADR-0032 and not opened since. */
const account = aql`(l.did || l.named || l.board || l.leftAccount)`;

/** How many follow each of these courses, as `courseLearners` counts them, in one reading of the learners. A course without any is absent. */
export async function countLearners(db: Database, plugins: readonly string[], { owner, session }: Pick<LearnersQuery, "owner" | "session">): Promise<Map<string, number>> {
  if (!plugins.length) return new Map();
  return new Map((await (await db.query(aql`
    FOR l IN learners
      LET who = ${account}
      FILTER l.courses != null AND who != null AND ${owner} NOT IN [l.did, l.named, l.board, l.leftAccount] AND l.secretHash != ${ownHash(session)}
      FOR p IN ${plugins}
        FILTER l.courses[p].addedAt != null
        COLLECT plugin = p, person = who
        COLLECT course = plugin WITH COUNT INTO n
        RETURN [course, n]`)).all()) as [string, number][]);
}

const ownHash = (session: string | undefined): string => (session ? createHash("sha256").update(session).digest("hex") : "");

async function readRows(db: Database, { plugin, teaches, lessons, owner, session }: LearnersQuery): Promise<LearnerRow[]> {
  // Nobody can follow a course that was never published.
  if (!lessons.length) return [];
  const rows = (await (await db.query(aql`
    FOR l IN learners
      LET course = l.courses[${plugin}]
      LET who = ${account}
      FILTER course.addedAt != null AND who != null
      LET accounts = [l.did, l.named, l.board, l.leftAccount]
      FILTER ${owner} NOT IN accounts AND l.secretHash != ${ownHash(session)}
      RETURN { _key: l._key, did: who, course, language: l.languages[${teaches}], hidden: ${teaches} IN (l.hidden || []), accounts: accounts[* FILTER CURRENT != null] }`)).all()) as (LearnerRow & { accounts: string[] })[];
  const dids = rows.map((r) => r.did);
  // Also on a device that does not follow the course.
  const hidden = await hiddenByAccount(db, rows.flatMap((r) => r.accounts));
  const away = await notInUse(db, dids);
  const secret = await nameHidden(db, dids, plugin);
  for (const row of rows) {
    row.unnamed = away.has(row.did) || secret.has(row.did);
    row.hidden ||= row.accounts.some((did) => hidden.get(did)?.includes(teaches));
  }
  return rows;
}

export async function courseLearners(db: Database, q: LearnersQuery, now = new Date()): Promise<Omit<CourseLearnersResponse, "pluginTitle" | "lessons">> {
  const all = linesOf(await readRows(db, q), q.lessons, now);
  const monday = periodStart("week", now)!.toISOString().slice(0, 10);
  const named = all.flatMap(({ unnamed, ...line }) => (unnamed ? [] : [line]));
  return {
    today: now.toISOString().slice(0, 10), total: all.length, week: all.filter((l) => l.day >= monday).length,
    unnamed: all.length - named.length, learners: named.slice(0, COURSE_LEARNERS.rows),
  };
}
