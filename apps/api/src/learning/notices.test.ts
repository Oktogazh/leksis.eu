// Notifications (ADR-0043): who is told that a lesson waits, and when. What is sent is checked with the published key. The devices
// need a scratch database, which must not exist:
//
//   NOTICES_TEST_DB=leksis_notices_test node --env-file=.env --import tsx --test src/learning/notices.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import { isNoticeEndpoint, isTimeZone, LEARNER_SESSION_HEADER, localTime, type CourseProgress, type LearnerSessionResponse, type NotificationKeyResponse } from "@leksis/types";
import { aql, Database } from "arangojs";
import { importJWK, jwtVerify } from "jose";
import { ensureCorpusCollections } from "../corpus/schema";
import { ensureCourseCollections } from "../courses/schema";
import { LoginKey, newSecret, signingKey } from "../oauth/key";
import { deleteLearnerData } from "./linked";
import { followed, lessonWaits, noticeKey, noticeKeyOf, pushSender, tellDevices, type Send } from "./notices";
import { learnRoutes } from "./routes";
import { ensureLearningCollections } from "./schema";

const DID = `did:plc:${"a".repeat(24)}`;
const at = (day: number, hour = 10) => new Date(Date.UTC(2026, 11, day, hour));
const course = (more: Partial<CourseProgress>, done: Record<string, Date> = {}): CourseProgress => ({
  addedAt: at(1).toISOString(), lastLesson: null, lastOpenedAt: null, ...more,
  lessons: Object.fromEntries(Object.entries(done).map(([id, d]) => [id, { openedAt: d.toISOString(), listened: false, doneAt: d.toISOString(), played: [] }])),
});

test("the day is the one of the device", () => {
  const evening = new Date("2026-12-24T23:30:00Z");
  assert.deepEqual([localTime(evening, "Europe/Paris"), localTime(evening, "America/New_York"), localTime(evening, "UTC")], [{ day: "2026-12-25", hour: 0 }, { day: "2026-12-24", hour: 18 }, { day: "2026-12-24", hour: 23 }]);
  const lessons = [{ id: "1" }, { id: "2" }] as never;
  const waits = (every: "day" | "week" | "free", now: string, zone: string) => lessonWaits({ lessons, rhythm: { every } }, { "1": "2026-12-24T21:00:00Z" }, new Date(now), zone);
  assert.deepEqual([waits("day", "2026-12-24T23:30:00Z", "Europe/Paris"), waits("day", "2026-12-24T23:30:00Z", "UTC"), waits("week", "2026-12-30T12:00:00Z", "UTC"), waits("week", "2026-12-31T12:00:00Z", "UTC"), waits("free", "2026-12-31T12:00:00Z", "UTC")], [true, false, false, true, false]);
});

test("the sessions of an account are one: the last word on a course, the lessons done anywhere", () => {
  const all = followed([
    { a: course({}, { "1": at(3) }), b: course({ changedAt: at(1).toISOString() }) },
    { a: course({ addedAt: null, changedAt: undefined }, { "2": at(5), "1": at(9) }), b: course({ addedAt: null, changedAt: at(4).toISOString() }) },
    null,
  ]);
  assert.deepEqual([...all].map(([k, v]) => [k, { ...v }]), [["a", { "1": at(3).toISOString(), "2": at(5).toISOString() }]]);
});

test("only the services of browsers are written to", () => {
  const ok = ["https://web.push.apple.com/abc", "https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://db5p.notify.windows.com/w/?token=x"];
  assert.ok(ok.every(isNoticeEndpoint));
  for (const bad of ["http://web.push.apple.com/a", "https://push.apple.com.evil.org/a", "https://fcm.googleapis.com.evil.org/", "https://u:p@fcm.googleapis.com/", "https://fcm.googleapis.com:8529/", "https://127.0.0.1/", "x", 3, `https://fcm.googleapis.com/${"a".repeat(1000)}`]) assert.equal(isNoticeEndpoint(bad), false, String(bad));
  assert.deepEqual(["Europe/Paris", "UTC", "Nowhere/Land", "", null].map(isTimeZone), [true, true, false, false, false]);
});

test("what is sent: empty, signed for that service with the published key, and what its answer means", async () => {
  const pair = await signingKey("notices", await newSecret());
  const key = { get: async () => pair } as unknown as LoginKey;
  const calls: { url: string; init: RequestInit }[] = [];
  let status = 201;
  const send = pushSender(key, (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(null, { status }))) as unknown as typeof fetch);
  assert.equal(await send("https://web.push.apple.com/abc"), "sent");
  const { init } = calls[0]!;
  const headers = init.headers as Record<string, string>;
  const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(headers.authorization!)!;
  assert.equal(k, await noticeKey(key));
  const point = Buffer.from(k!, "base64url");
  assert.deepEqual([point.length, point[0]], [65, 4]);
  const published = await importJWK({ kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") }, "ES256");
  const { payload } = await jwtVerify(jwt!, published, { audience: "https://web.push.apple.com" });
  assert.equal(payload.sub, "https://leksis.eu");
  assert.ok(payload.exp! * 1000 - Date.now() < 86_400_000);
  assert.deepEqual([init.method, init.body, init.redirect, Number(headers.ttl) > 0], ["POST", undefined, "error", true]);
  const answers: string[] = [];
  for (status of [410, 404, 429, 503, 400]) answers.push(await send("https://web.push.apple.com/abc"));
  assert.deepEqual(answers, ["gone", "gone", "later", "later", "refused"]);
  assert.equal((calls[5]!.init.headers as Record<string, string>).authorization, headers.authorization, "one signature for a while");
});

test("the devices", { skip: !process.env.NOTICES_TEST_DB }, async (t) => {
  const name = process.env.NOTICES_TEST_DB!;
  assert.match(name, /test/);
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  await ensureLearningCollections(db);
  await ensureCorpusCollections(db);
  await ensureCourseCollections(db);
  await db.collection("plugins").save({ _key: "c", title: "C", visibility: "public", ownerDID: DID });
  for (const id of ["1", "2"]) await db.collection("lessons").save({ _key: `c-${id}`, plugin: "c", lesson: id, title: { en: id }, text: {} });
  await db.collection("courses").save({ _key: "c", plugin: "c", teaches: "br", textLanguages: ["en"], rhythm: { every: "day" }, version: "1.0.0", revision: 1, lessons: [{ key: "c-1" }, { key: "c-2" }] });

  const app = learnRoutes(db, { unlimited: true });
  const call = (method: string, path: string, secret?: string, body?: unknown) => app.request(path, { method, headers: { "content-type": "application/json", ...(secret ? { [LEARNER_SESSION_HEADER]: secret } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  const session = async (done: Record<string, Date>) => {
    const s = (await (await call("POST", "/sessions")).json()) as LearnerSessionResponse;
    await db.query(aql`FOR l IN learners FILTER l._key == ${s.learner} UPDATE l WITH { did: ${DID}, courses: { c: ${course({}, done)} } } IN learners`);
    return s;
  };
  const { key } = (await (await call("GET", "/notifications/key")).json()) as NotificationKeyResponse;
  assert.equal(key, await noticeKey(noticeKeyOf(db)), "the same after a restart");

  const phone = await session({ "1": at(23) });
  const device = (n: number, timeZone = "Europe/Paris") => ({ endpoint: `https://web.push.apple.com/${n}`, timeZone });
  const put = async (secret: string, body: unknown) => (await call("PUT", "/me/notifications", secret, body)).status;
  const stranger = (await (await call("POST", "/sessions")).json()) as LearnerSessionResponse;
  assert.deepEqual([await put(stranger.secret, device(1)), await put(phone.secret, { ...device(1), endpoint: "https://evil.org/" }), await put(phone.secret, { ...device(1), timeZone: "x" }), await put(phone.secret, device(1)), await put(phone.secret, device(1))], [403, 400, 400, 200, 200]);

  // As if opened on the day of the test.
  const seen = (day: number) => db.query(aql`FOR d IN noticeDevices UPDATE d WITH { seenAt: ${at(day).toISOString()} } IN noticeDevices`);
  await seen(23);
  const sent: string[] = [];
  let answer: Awaited<ReturnType<Send>> = "sent";
  const tell = async (now: Date) => {
    sent.length = 0;
    await tellDevices(db, async (e) => (sent.push(e.split("/").pop()!), answer), now);
    return sent.join();
  };
  assert.equal(await tell(at(23, 12)), "", "today's lesson is done");
  assert.equal(await tell(at(24, 7)), "", "8:00 in Paris");
  answer = "later";
  assert.equal(await tell(at(24, 8)), "1", "9:00");
  answer = "sent";
  assert.equal(await tell(at(24, 9)), "1", "the service was busy: again");
  assert.equal(await tell(at(24, 10)), "", "once a day");
  assert.equal(await tell(at(25, 9)), "1");
  assert.equal(await tell(new Date(at(23).getTime() + 14 * 86_400_000 + 1)), "", "away for two weeks");
  await seen(26);

  const computer = await session({ "2": at(26, 6) });
  assert.equal(await tell(at(26, 9)), "", "finished on the computer: nothing left");
  await db.query(aql`FOR l IN learners FILTER l._key == ${computer.learner} UPDATE l WITH { courses: { c: { addedAt: null, changedAt: ${at(26).toISOString()}, lessons: { "2": null } } } } IN learners OPTIONS { keepNull: false }`);
  assert.equal(await tell(at(26, 10)), "", "the course was removed there");
  await db.query(aql`FOR l IN learners FILTER l._key == ${computer.learner} UPDATE l WITH { courses: { c: { addedAt: ${at(26).toISOString()} } } } IN learners`);
  assert.equal(await tell(at(26, 10)), "1");

  const count = async () => (await db.collection("noticeDevices").count()).count;
  answer = "gone";
  assert.deepEqual([await tell(at(27, 10)), await count()], ["1", 0]);
  for (let n = 1; n <= 7; n++) await put(phone.secret, device(n));
  assert.equal(await count(), 5, "the last five");
  assert.equal((await call("DELETE", "/me/notifications", computer.secret, { endpoint: device(7).endpoint })).status, 200);
  assert.equal(await count(), 5, "another session's");
  await call("DELETE", "/me/notifications", phone.secret, { endpoint: device(7).endpoint });
  assert.equal(await count(), 4);
  await deleteLearnerData(db, DID);
  assert.equal(await count(), 0, "with all the rest");
  // A session that is gone leaves its device behind: it goes at the next look.
  await db.collection("noticeDevices").save({ _key: "x", learner: "nobody", ...device(9), seenAt: at(27).toISOString(), toldOn: null });
  assert.deepEqual([await tell(at(27, 10)), await count()], ["", 0]);
});
