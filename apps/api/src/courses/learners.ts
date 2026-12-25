// Who follows a course, and how far they are: for the plugin's owner alone (ADR-0031). The caller has checked that.
//
// A learner is a browser's session that added the course. Those of one account are one person, with its name (ADR-0032).
// Those who play without an account, or whose account is not in use now, have a number, and nothing that leads to an
// account leaves this file with it.

import { createHash, randomInt } from "node:crypto";
import { aql, type Database } from "arangojs";
import { COURSE_LEARNERS, ownEntry, periodStart, type CourseLearner, type CourseLearnersResponse, type CourseProgress, type LearnerDoc, type LearnerLanguage } from "@leksis/types";
import { hiddenByAccount, notInUse } from "../learning/linked";

/** `language`: null when not played, or hidden by the learner. `away`: the account is not in use now. */
export type LearnerRow = Pick<LearnerDoc, "_key"> & { did: string | null; away?: boolean; course: CourseProgress; language: LearnerLanguage | null; hidden: boolean };

/** `courseLearnerNumbers` document, by plugin. */
export interface NumbersDoc {
  _key: string;
  /** The highest number ever given. */
  last: number;
  /** By session. */
  numbers: Record<string, number>;
}

interface Person {
  did: string | null;
  sessions: LearnerRow[];
}

export function peopleOf(rows: readonly LearnerRow[]): Person[] {
  const people = new Map<string, Person>();
  for (const row of rows) {
    const who = row.did ?? row._key;
    const person = people.get(who) ?? { did: null, sessions: [] };
    person.sessions.push(row);
    if (!row.away) person.did = row.did;
    people.set(who, person);
  }
  return [...people.values()];
}

/**
 * The numbers of those without a name. One already given stays; the lowest, when two sessions turn out to be one
 * person. That of somebody who has a name now, or is gone, is dropped for good: were the name taken away later, the
 * old number would tell whose it was. New ones are given in any order, not in the one they came in.
 */
export function numberPeople(people: readonly Person[], before: Omit<NumbersDoc, "_key"> | null): Omit<NumbersDoc, "_key"> {
  let last = before?.last ?? 0;
  const numbers: Record<string, number> = {};
  const fresh: string[] = [];
  for (const { did, sessions } of people) {
    if (did) continue;
    const [known] = sessions.flatMap(({ _key }) => { const n = ownEntry(before?.numbers, _key); return n ? [{ _key, n }] : []; }).sort((a, b) => a.n - b.n);
    if (known) numbers[known._key] = known.n;
    else fresh.push(sessions[0]!._key);
  }
  while (fresh.length) numbers[fresh.splice(randomInt(fresh.length), 1)[0]!] = ++last;
  return { last, numbers };
}

/** One line per person. `lessons`: those of the course as published, in order. */
export function linesOf(people: readonly Person[], numbers: Readonly<Record<string, number>>, lessons: readonly string[], now: Date): CourseLearner[] {
  const place = new Map(lessons.map((id, i) => [id, i + 1]));
  const today = now.toISOString().slice(0, 10);
  const lines = people.map(({ did, sessions }): CourseLearner => {
    const reached = Math.max(0, ...sessions.flatMap(({ course }) => Object.keys(course.lessons).map((id) => place.get(id) ?? 0)));
    // Each session of an account takes up its level: the last one played has it. Hidden on one linked device, hidden.
    const played = sessions.some((s) => s.hidden) ? [] : sessions.flatMap(({ language }) => (language?.lastPlayedAt ? [{ at: language.lastPlayedAt, r: language.rating.r }] : []));
    const level = played.sort((a, b) => (a.at < b.at ? 1 : -1))[0];
    const dates = sessions.flatMap(({ course }) => [course.addedAt, course.lastOpenedAt, ...Object.values(course.lessons).flatMap((l) => [l.openedAt, l.doneAt])]);
    const day = [...dates, level?.at].reduce<string>((a, b) => (b && b > a ? b : a), "").slice(0, 10);
    const step = did ? 1 : COURSE_LEARNERS.ratingStep;
    return {
      ...(did ? { did } : { number: sessions.map((s) => ownEntry(numbers, s._key)).find((n) => n !== undefined)! }),
      reached,
      // A device's clock may be ahead.
      day: day > today ? today : day,
      rating: level ? Math.round(level.r / step) * step : null,
    };
  });
  // On the same day, an order that says nothing about who came first.
  const rank = (l: CourseLearner) => ("did" in l ? 0 : l.number);
  return lines.sort((a, b) => (a.day === b.day ? rank(a) - rank(b) || ("did" in a && "did" in b && a.did < b.did ? -1 : 1) : a.day < b.day ? 1 : -1));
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

/** How many follow each of these courses, as `courseLearners` counts them, in one reading of the learners. A course without any is absent. */
export async function countLearners(db: Database, plugins: readonly string[], { owner, session }: Pick<LearnersQuery, "owner" | "session">): Promise<Map<string, number>> {
  if (!plugins.length) return new Map();
  return new Map((await (await db.query(aql`
    FOR l IN learners
      FILTER l.courses != null AND ${owner} NOT IN [l.did, l.named, l.board, l.leftAccount] AND l.secretHash != ${ownHash(session)}
      FOR p IN ${plugins}
        FILTER l.courses[p].addedAt != null
        COLLECT plugin = p, who = l.did || l._key
        COLLECT course = plugin WITH COUNT INTO n
        RETURN [course, n]`)).all()) as [string, number][]);
}

const ownHash = (session: string | undefined): string => (session ? createHash("sha256").update(session).digest("hex") : "");

async function readPeople(db: Database, { plugin, teaches, lessons, owner, session }: LearnersQuery): Promise<Person[]> {
  const own = ownHash(session);
  // Nobody can follow a course that was never published.
  const rows = !lessons.length ? [] : ((await (await db.query(aql`
    FOR l IN learners
      LET course = l.courses[${plugin}]
      FILTER course.addedAt != null
      LET accounts = [l.did, l.named, l.board, l.leftAccount]
      FILTER ${owner} NOT IN accounts AND l.secretHash != ${own}
      RETURN { _key: l._key, did: l.did, course, language: l.languages[${teaches}], hidden: ${teaches} IN (l.hidden || []), accounts: accounts[* FILTER CURRENT != null] }`)).all()) as (LearnerRow & { accounts: string[] })[]);
  // Also on a device that does not follow the course.
  const hidden = await hiddenByAccount(db, rows.flatMap((r) => r.accounts));
  const away = await notInUse(db, rows.flatMap((r) => r.did ?? []));
  for (const row of rows) row.away = row.did !== null && away.has(row.did);
  for (const row of rows) row.hidden ||= row.accounts.some((did) => hidden.get(did)?.includes(teaches));
  return peopleOf(rows);
}

export async function courseLearners(db: Database, q: LearnersQuery, now = new Date()): Promise<Omit<CourseLearnersResponse, "pluginTitle" | "lessons">> {
  const { plugin, lessons } = q;
  const people = await readPeople(db, q);
  const all = linesOf(people, people.length ? (await keepNumbers(db, plugin, people)).numbers : {}, lessons, now);
  const monday = periodStart("week", now)!.toISOString().slice(0, 10);
  return { today: now.toISOString().slice(0, 10), total: all.length, week: all.filter((l) => l.day >= monday).length, learners: all.slice(0, COURSE_LEARNERS.rows) };
}

/** One reader at a time, so that two pages opened together agree. */
async function keepNumbers(db: Database, plugin: string, people: readonly Person[]): Promise<Omit<NumbersDoc, "_key">> {
  const trx = await db.beginTransaction({ exclusive: ["courseLearnerNumbers"] });
  try {
    const cursor = await trx.step(() => db.query(aql`RETURN DOCUMENT("courseLearnerNumbers", ${plugin})`));
    const before = (await trx.step(() => cursor.next())) as NumbersDoc | null;
    const { last, numbers } = numberPeople(people, before);
    const doc: NumbersDoc = { _key: plugin, last, numbers };
    await trx.step(() => db.query(aql`INSERT ${doc} INTO courseLearnerNumbers OPTIONS { overwriteMode: "replace" }`));
    await trx.commit();
    return doc;
  } catch (err) {
    await trx.abort().catch(() => undefined);
    throw err;
  }
}
