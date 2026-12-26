// Notifications on a device (ADR-0043): a lesson is waiting. Every ten minutes, each device whose day has reached the hour is
// told once, if its account has a lesson for today. By Web Push (RFC 8030, 8292), with an empty message: the words are on the
// device (`apps/web/public/sw.js`), and the service that carries it learns that something waits, not what.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { SignJWT } from "jose";
import {
  dueLesson,
  isNoticeEndpoint,
  isTimeZone,
  LESSON_NOTICE_HOUR,
  localTime,
  MAX_NOTICE_DEVICES,
  NOTICE_QUIET_DAYS,
  type CourseProgress,
  type CourseView,
  type LearnerDoc,
  type NotificationDevice,
} from "@leksis/types";
import { createPublicFetch } from "../account/identity";
import { getCourse } from "../courses/read";
import { logError } from "../log";
import { LoginKey } from "../oauth/key";
import { LearnError } from "./service";

const LOOK_MS = 10 * 60_000;
const DAY_MS = 86_400_000;

interface DeviceDoc extends NotificationDevice {
  _key: string;
  learner: string;
  /** When Leksis was last opened there. */
  seenAt: string;
  /** The last day, in its time zone, for which it was told. */
  toldOn: string | null;
}

export const noticeKeyOf = (db: Database) => new LoginKey(db, "notices");

/** The public key, as browsers take it. */
export async function noticeKey(key: LoginKey): Promise<string> {
  const { x, y } = (await key.get()).jwk;
  return Buffer.concat([Buffer.from([4]), Buffer.from(x!, "base64url"), Buffer.from(y!, "base64url")]).toString("base64url");
}

const deviceKey = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex").slice(0, 40);

/** The learner accepted notifications there, or has just opened Leksis there again. A device is of one learner. */
export async function keepDevice(db: Database, l: Pick<LearnerDoc, "_key" | "did">, body: { endpoint?: unknown; timeZone?: unknown }): Promise<void> {
  const { endpoint, timeZone } = body;
  if (!l.did) throw new LearnError(403, "log in to do this");
  if (!isNoticeEndpoint(endpoint)) throw new LearnError(400, "invalid endpoint");
  if (!isTimeZone(timeZone)) throw new LearnError(400, "invalid time zone");
  const kept = { learner: l._key, endpoint, timeZone, seenAt: new Date().toISOString() };
  await db.query(aql`UPSERT { _key: ${deviceKey(endpoint)} } INSERT MERGE(${kept}, { _key: ${deviceKey(endpoint)}, toldOn: null }) UPDATE ${kept} IN noticeDevices`);
  await db.query(aql`FOR d IN noticeDevices FILTER d.learner == ${l._key} SORT d.seenAt DESC LIMIT ${MAX_NOTICE_DEVICES}, 1000 REMOVE d IN noticeDevices`);
}

export async function forgetDevice(db: Database, learner: string, endpoint: unknown): Promise<void> {
  if (typeof endpoint !== "string") throw new LearnError(400, "invalid endpoint");
  await db.query(aql`FOR d IN noticeDevices FILTER d._key == ${deviceKey(endpoint)} AND d.learner == ${learner} REMOVE d IN noticeDevices`);
}

/** The courses an account follows, from all its sessions: added or not by the last word on it, with every lesson done anywhere. */
export function followed(sessions: readonly (Record<string, CourseProgress> | null | undefined)[]): Map<string, Record<string, string>> {
  const said = new Map<string, { added: boolean; at: string }>();
  const done = new Map<string, Record<string, string>>();
  for (const [plugin, c] of sessions.flatMap((s) => Object.entries(s ?? {}))) {
    const word = { added: !!c.addedAt, at: c.changedAt ?? c.addedAt ?? "" };
    const before = said.get(plugin);
    if (!before || word.at > before.at) said.set(plugin, word);
    const lessons = done.get(plugin) ?? (Object.create(null) as Record<string, string>);
    for (const [id, { doneAt }] of Object.entries(c.lessons ?? {})) {
      if (doneAt && !(lessons[id]! <= doneAt)) lessons[id] = doneAt;
    }
    done.set(plugin, lessons);
  }
  return new Map([...said].filter(([, w]) => w.added).map(([plugin]) => [plugin, done.get(plugin)!]));
}

/** The same rule as the red dot on Learn (`apps/web/src/lib/notices.ts`), in the time zone of the device. */
export const lessonWaits = (course: Pick<CourseView, "lessons" | "rhythm">, done: Record<string, string>, now: Date, timeZone: string): boolean =>
  !!course.rhythm && course.rhythm.every !== "free" && dueLesson(course.lessons, course.rhythm, done, now, timeZone) !== null;

export type Send = (endpoint: string) => Promise<"sent" | "gone" | "refused" | "later">;

export function pushSender(key: LoginKey, fetchFn: typeof fetch = createPublicFetch()): Send {
  /** One signature per service, for an hour or more, as Apple asks. */
  const signed = new Map<string, { until: number; header: string }>();
  return async (endpoint) => {
    const { origin } = new URL(endpoint);
    let s = signed.get(origin);
    if (!s || s.until < Date.now()) {
      const { sign } = await key.get();
      const jwt = await new SignJWT({}).setProtectedHeader({ typ: "JWT", alg: "ES256" }).setAudience(origin).setSubject("https://leksis.eu").setExpirationTime("12h").sign(sign);
      s = { until: Date.now() + 6 * 3_600_000, header: `vapid t=${jwt}, k=${await noticeKey(key)}` };
      signed.set(origin, s);
    }
    // Kept for the device until the evening, and replaced rather than added to one not read yet.
    const res = await fetchFn(endpoint, { method: "POST", redirect: "error", headers: { authorization: s.header, ttl: String(10 * 3600), topic: "lesson", urgency: "normal" } });
    await res.body?.cancel();
    if (res.ok) return "sent";
    if (res.status === 404 || res.status === 410) return "gone";
    if (res.status === 429 || res.status >= 500) return "later";
    console.warn(`notices: ${origin} answered ${res.status}`);
    return "refused";
  };
}

/** Tells the devices whose turn it is. Returns how many were. */
export async function tellDevices(db: Database, send: Send, now = new Date()): Promise<number> {
  const devices = (await (await db.query<DeviceDoc & { did: string | null }>(aql`
    FOR d IN noticeDevices RETURN MERGE(d, { did: DOCUMENT("learners", d.learner).did })`)).all());
  const col = db.collection("noticeDevices");
  const courses = new Map<string, Promise<CourseView | null>>();
  const accounts = new Map<string, Promise<ReturnType<typeof followed>>>();
  const course = (plugin: string) => courses.get(plugin) ?? courses.set(plugin, getCourse(db, plugin)).get(plugin)!;
  const account = (did: string) => accounts.get(did) ?? accounts.set(did, db.query(aql`FOR l IN learners FILTER l.did != null AND l.did == ${did} RETURN l.courses`).then(async (c) => followed((await c.all()) as Record<string, CourseProgress>[]))).get(did)!;
  let told = 0;
  for (const d of devices) {
    try {
      // Logged out, or its session is gone.
      if (!d.did) {
        await col.remove(d._key, { silent: true });
        continue;
      }
      const { day, hour } = localTime(now, d.timeZone);
      if (hour < LESSON_NOTICE_HOUR || d.toldOn === day || now.getTime() - Date.parse(d.seenAt) > NOTICE_QUIET_DAYS * DAY_MS) continue;
      let waits = false;
      for (const [plugin, done] of await account(d.did)) {
        const c = await course(plugin);
        if (c && lessonWaits(c, done, now, d.timeZone)) {
          waits = true;
          break;
        }
      }
      if (!waits) continue;
      const answer = await send(d.endpoint);
      if (answer === "gone") await col.remove(d._key, { silent: true });
      else if (answer !== "later") await col.update(d._key, { toldOn: day }, { silent: true });
      if (answer === "sent") told++;
    } catch (err) {
      logError("notices: a device could not be told", err);
    }
  }
  return told;
}

/** Looks now, then every ten minutes. */
export async function startNotices(db: Database): Promise<void> {
  const send = pushSender(noticeKeyOf(db));
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    await tellDevices(db, send).catch((err) => logError("notices: not sent", err));
    busy = false;
  };
  await look();
  setInterval(() => void look(), LOOK_MS).unref();
}
