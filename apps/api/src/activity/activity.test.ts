// The activity page's totals (ADR-0035). The routes and the queries need a scratch database, which must not exist:
//
//   ACTIVITY_TEST_DB=leksis_activity_test node --env-file=.env --import tsx --test src/activity/activity.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import { LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION, type ActivityResponse } from "@leksis/types";
import { Database } from "arangojs";
import { ensureCorpusCollections } from "../corpus/schema";
import { ensureCourseCollections } from "../courses/schema";
import { ensureLearningCollections } from "../learning/schema";
import { countActivity, shiftDay, type Did } from "./count";
import { countWhenDue, ensureActivityCollection } from "./job";
import { activityRoutes } from "./routes";

/** `n` people named after the language, who each did two exercises that day. */
const crowd = (n: number, language: string, day: string, name = language): Did[] => Array.from({ length: n }, (_, i) => ({ who: `${name}${i}`, day, language, exercises: 2 }));

test("fewer than five people are never counted out loud, anywhere", () => {
  const all = [...crowd(4, "cy", "2027-01-20"), ...crowd(1, "ab", "2027-01-20"), ...crowd(12, "br", "2027-01-19"), ...crowd(5, "ta", "2027-01-20")];
  const { week, growth } = countActivity(all, [], "2027-01-20");
  assert.deepEqual(week.languages, [{ language: "br", people: 12 }, { language: "ta", people: 5 }, { language: "ab", people: "few" }, { language: "cy", people: "few" }], "those with a few in the order of their codes: no hint of which has more");
  assert.deepEqual([week.people, week.newcomers, week.exercises], [22, 22, 44]);
  assert.deepEqual(growth.big, [{ language: "br", people: 12 }]);
  const alone = countActivity(crowd(1, "cy", "2027-01-20"), [], "2027-01-20");
  assert.deepEqual([alone.week.people, alone.week.newcomers, alone.growth.months, alone.growth.alsoTranslate], ["few", "few", [{ month: "2027-01", people: "few", sentences: 0 }], null]);
  assert.equal(countActivity([], [], "2027-01-20").week.people, 0);
});

test("without an account, only the sessions of the week and their languages are told", () => {
  const browsers = (n: number, language: string, day = "2027-01-20") => crowd(n, language, day, `b-${language}`).map((d) => ({ ...d, browser: true }));
  const accounts = crowd(6, "br", "2027-01-20");
  const all = [...accounts, ...browsers(40, "br"), ...browsers(12, "cy"), ...browsers(12, "cy", "2027-01-19"), ...browsers(9, "gv", "2027-01-13")];
  const { week, growth } = countActivity(all, [], "2027-01-20");
  assert.deepEqual(week.sessions, { number: 64, languages: ["br", "cy"] }, "a browser is a session each day; the week before is not told");
  const alone = countActivity(accounts, [], "2027-01-20");
  assert.deepEqual([{ ...week, sessions: null }, growth], [{ ...alone.week, sessions: null }, alone.growth], "nothing else moves");
  assert.deepEqual(alone.week.sessions, { number: 0, languages: [] });
  assert.deepEqual(countActivity([...browsers(3, "br"), { who: "b-br0", browser: true, day: "2027-01-20", language: "cy", exercises: 1 }], [], "2027-01-20").week.sessions, { number: "few", languages: ["br", "cy"] });
  assert.deepEqual(countActivity([{ who: "x", browser: true, day: "2027-01-20", language: "br", exercises: 0 }], [], "2027-01-20").week.sessions, { number: 0, languages: [] }, "opened, not done");
});

test("the week is the seven days up to the last whole one, and the one before is told once it was all known", () => {
  const all = [...crowd(6, "br", "2027-01-14"), ...crowd(7, "br", "2027-01-13", "old"), ...crowd(9, "br", "2027-01-21", "tomorrow")];
  const { week } = countActivity(all, [], "2027-01-20");
  assert.deepEqual([week.from, week.people, week.before, week.newcomers], ["2027-01-14", 6, 7, 6]);
  assert.equal(countActivity(all, [], "2027-01-02").week.before, null, "it began before exercises were kept");
});

test("who comes back: only those whose seven days are over, and from five people on", () => {
  const start = "2027-01-01";
  const all = crowd(10, "br", start);
  // Three come back in the second week, one of them on its last day; one a day too early.
  for (const [who, after] of [["br0", 7], ["br1", 9], ["br2", 13], ["br3", 6]] as const) all.push({ who, day: shiftDay(start, after), language: "br", exercises: 1 });
  const share = (to: string) => countActivity(all, [], to).growth.back.map((b) => b.share);
  assert.deepEqual(share(shiftDay(start, 12)), [null, null, null]);
  assert.deepEqual(share(shiftDay(start, 13)), [0.3, null, null]);
  assert.deepEqual(share(shiftDay(start, 62)), [0.3, 0, 0]);
});

test("months without anybody stay in the list, and players who translate are counted once", () => {
  const all: Did[] = [...crowd(8, "br", "2026-12-24"), { who: "br0", day: "2027-02-02", language: "cy", sentences: 3 }, { who: "br0", day: "2027-02-03", language: "cy", votes: 1 }, { who: "x", day: "2027-02-03", language: "cy", sentences: 1 }];
  const { growth, week } = countActivity(all, [{ kind: "plugin", day: "2027-02-01", key: "p", title: "P" }, { kind: "plugin", day: "2027-01-01", key: "q", title: "Q" }], "2027-02-03");
  assert.deepEqual(growth.months, [{ month: "2026-12", people: 8, sentences: 0 }, { month: "2027-01", people: 0, sentences: 0 }, { month: "2027-02", people: "few", sentences: 4 }]);
  assert.equal(growth.alsoTranslate, 1 / 8);
  assert.deepEqual(week.events, [{ kind: "language", day: "2027-02-02", language: "cy" }, { kind: "plugin", day: "2027-02-01", key: "p", title: "P" }]);
});

test("from the logs to the page", { skip: !process.env.ACTIVITY_TEST_DB }, async (t) => {
  const name = process.env.ACTIVITY_TEST_DB!;
  assert.match(name, /test/);
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  for (let i = 0; i < 2; i++) await ensureActivityCollection(db);
  await ensureLearningCollections(db);
  await ensureCorpusCollections(db);
  await ensureCourseCollections(db);
  const app = activityRoutes(db);
  assert.equal((await app.request("/")).status, 404);

  const NOW = new Date("2027-01-21T00:05:00Z");
  const did = (i: number) => `did:plc:${String(i).repeat(24)}`;
  const at = "2027-01-20T23:59:59.999Z";
  // Five accounts, the first with two browsers, and one browser without an account.
  await db.collection("learners").saveAll([...[1, 2, 3, 4, 5].map((i) => ({ _key: `l${i}`, secretHash: `h${i}`, did: did(i) })), { _key: "l1b", secretHash: "h1b", did: did(1) }, { _key: "nobody", secretHash: "hn", did: null }]);
  await db.collection("attempts").saveAll([
    { learner: "nobody", language: "kw", verdict: "almost", receivedAt: at },
    ...["l1", "l1b", "l2", "l3", "l4", "nobody"].map((learner) => ({ learner, language: "br", verdict: "correct", receivedAt: at })),
    { learner: "l5", language: "br", verdict: "wrong", receivedAt: "2027-01-21T00:00:00.000Z" },
    { learner: "l5", language: "cy", verdict: "retry", receivedAt: at },
  ]);
  await db.collection("plugins").saveAll([
    { _key: "p", title: "Open", visibility: "public", createdAt: at }, { _key: "s", title: "Secret", visibility: "private", createdAt: at },
  ]);
  await db.collection("corpora").saveAll([{ _key: "c", plugin: "p" }, { _key: "sc", plugin: "s" }]);
  await db.collection("courseRevisions").saveAll([1, 2].map((revision) => ({ _key: `p.${revision}`, plugin: "p", revision, version: `1.0.${revision}`, publishedAt: at })));
  const said = (who: number, corpus: string, address: number, $type: string, when = at) => ({ did: did(who), at: Date.parse(when), sentence: `${corpus}.gv.${address}`, language: "gv", record: { $type, renders: { corpus } } });
  await db.collection("contributions").saveAll([
    said(1, "c", 1, LEKSIS_SEGMENT_COLLECTION, "2027-01-10T10:00:00Z"), said(1, "c", 1, LEKSIS_SEGMENT_COLLECTION), said(1, "c", 2, LEKSIS_SEGMENT_COLLECTION),
    said(2, "c", 2, LEKSIS_VOTE_COLLECTION), said(2, "sc", 1, LEKSIS_SEGMENT_COLLECTION),
    { did: did(3), at: Date.parse(at), removed: true },
  ]);

  assert.equal(await countWhenDue(db, NOW), true);
  assert.equal(await countWhenDue(db, NOW), false, "once a day");
  const body = (await (await app.request("/")).json()) as ActivityResponse;
  assert.equal(body.to, "2027-01-20");
  assert.deepEqual([body.week.people, body.week.sessions, body.week.exercises, body.week.sentences, body.week.votes], ["few", { number: "few", languages: ["br"] }, 5, 1, 1], "two browsers of an account are one person; a corrected sentence is not a new one");
  assert.deepEqual(body.week.languages, [{ language: "br", people: "few" }, { language: "gv", people: "few" }]);
  assert.deepEqual(body.week.events.filter((e) => e.kind !== "language"), [{ kind: "plugin", day: "2027-01-20", key: "p", title: "Open" }, { kind: "course", day: "2027-01-20", key: "p", title: "Open", version: "1.0.2" }]);
  assert.doesNotMatch(JSON.stringify(body), /did:|nobody|Secret|l1/);
  assert.equal(await countWhenDue(db, new Date("2027-01-22T00:05:00Z")), true, "the next night");
});
