// Who follows a course, as its owner sees it (ADR-0031). The lines and the numbers are tested as they are; who may read
// them, and who has a name in them, through the routes, on a scratch database: only when LEARNERS_TEST_DB names one,
// which must not exist. CI has no ArangoDB.
//
//   LEARNERS_TEST_DB=leksis_learners_test node --env-file=.env --import tsx --test src/courses/learners.test.ts

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { ACCOUNT_METHODS, COURSE_LEARNERS, LEARNER_SESSION_HEADER, type CourseContent, type CourseLearnersResponse, type CourseProgress, type LearnerDoc, type LearnerLanguage, type LearnerView } from "@leksis/types";
import { aql, Database } from "arangojs";
import { Hono } from "hono";
import { AccountError, type AccountVerifier } from "../account/verify";
import { loadCorpusDir } from "../corpus/format";
import { writeCorpus } from "../corpus/import";
import { accountChanged } from "../leaderboards/members";
import { learnRoutes } from "../learning/routes";
import { ensureLearningCollections } from "../learning/schema";
import { editorRoutes } from "./editor";
import { courseLearners, linesOf, numberPeople, peopleOf, type LearnerRow } from "./learners";
import { loadCourseDir } from "./load";
import { publishCourse } from "./publish";
import { ensureCourseCollections } from "./schema";

const did = (c: string) => `did:plc:${c.repeat(24)}`;
const [OWNER, OTHER, ANA, BOB, CAT] = ["o", "p", "a", "b", "c"].map(did) as [string, string, string, string, string];
const at = (day: number) => `2026-12-${String(day).padStart(2, "0")}T10:00:00.000Z`;
/** A Thursday: the week began on the 21st. */
const NOW = new Date("2026-12-24T12:00:00Z");

const progress = (lessons: Record<string, number>, added: number | null = 1): CourseProgress => ({
  addedAt: added === null ? null : at(added), lastLesson: null, lastOpenedAt: null,
  lessons: Object.fromEntries(Object.entries(lessons).map(([id, day]) => [id, { openedAt: at(day), listened: false, doneAt: null, played: [] }])),
});
const level = (r: number, day: number | null) => ({ rating: { r, rd: 80, vol: 0.06 }, plays: day ? 5 : 0, lastPlayedAt: day && at(day), recent: [] }) as unknown as LearnerLanguage;
const row = (_key: string, more: Partial<LearnerRow> = {}): LearnerRow => ({ _key, did: null, course: progress({ "1": 2 }), language: null, hidden: false, ...more });
const lines = (rows: LearnerRow[], lessons = ["1", "2", "3"], numbers = numberPeople(peopleOf(rows), null).numbers) => linesOf(peopleOf(rows), numbers, lessons, NOW);

test("the devices of an account are one person: the furthest lesson, the latest day, the level last played", () => {
  assert.deepEqual(lines([
    row("a", { did: ANA, named: ANA, course: progress({ "3": 5 }), language: level(520, 4) }),
    row("b", { did: ANA, course: progress({ "1": 9 }), language: level(611.6, 22) }),
  ]), [{ did: ANA, reached: 3, day: "2026-12-22", rating: 612 }]);
});

test("without a name: a number, a rounded level, and nothing that leads to the account or the session", () => {
  const all = lines([row("secretA", { did: ANA, language: level(611.6, 22) }), row("secretB", { language: level(630, 3) })]);
  assert.deepEqual(all.map((l) => Object.keys(l).sort()), [["day", "number", "rating", "reached"], ["day", "number", "rating", "reached"]]);
  assert.deepEqual(all.map((l) => [l.day, l.rating]), [["2026-12-22", 600], ["2026-12-03", 650]]);
  assert.doesNotMatch(JSON.stringify(all), /secret|did/);
});

test("a hidden language, one never played, a lesson no longer there, a clock ahead", () => {
  const one = (more: Partial<LearnerRow>) => { const { reached, day, rating } = lines([row("x", more)])[0]!; return [reached, day, rating]; };
  assert.deepEqual(one({ hidden: true, language: level(500, 20) }), [1, "2026-12-02", null]);
  assert.deepEqual(one({ language: level(300, null) }), [1, "2026-12-02", null]);
  assert.deepEqual(one({ course: progress({ "2": 3, old: 6 }) }), [2, "2026-12-06", null]);
  assert.deepEqual(one({ course: progress({}, 4) }), [0, "2026-12-04", null]);
  assert.deepEqual(one({ course: progress({ "1": 30 }) }), [1, "2026-12-24", null]);
});

test("a number stays, is never given twice, and goes for good with a name", () => {
  const first = numberPeople(peopleOf([row("a"), row("b"), row("c")]), null);
  assert.deepEqual([first.last, Object.values(first.numbers).sort()], [3, [1, 2, 3]]);
  assert.deepEqual(numberPeople(peopleOf([row("c"), row("b"), row("a")]), first), first);
  // `a` takes a name, `b` and `c` turn out to be one person, `d` is new.
  const next = numberPeople(peopleOf([row("a", { named: ANA }), row("b", { did: BOB }), row("c", { did: BOB }), row("d")]), first);
  assert.deepEqual([next.last, Object.values(next.numbers).sort()], [4, [Math.min(first.numbers.b!, first.numbers.c!), 4].sort()]);
  // The name taken away: not the number it had.
  assert.equal(numberPeople(peopleOf([row("a")]), next).numbers.a, 5);
});

test("new numbers do not tell who came first", () => {
  const rows = peopleOf(Array.from({ length: 40 }, (_, i) => row(`s${i}`)));
  const order = () => Object.entries(numberPeople(rows, null).numbers).sort((a, b) => a[1] - b[1]).map(([k]) => k).join();
  assert.notEqual(order(), order());
});

test("the learners of a course", { skip: !process.env.LEARNERS_TEST_DB }, async (t) => {
  const name = process.env.LEARNERS_TEST_DB!;
  assert.match(name, /test/);
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  // Twice, as when the API starts again after db:init.
  for (let i = 0; i < 2; i++) await ensureLearningCollections(db);
  await ensureCourseCollections(db);
  const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../../scripts/fixtures");
  const { corpus } = await loadCorpusDir(join(fixtures, "corpora/lxc-learning"));
  await writeCorpus(db, corpus!, { ownerDID: OWNER, certified: true, now: at(1) });
  const { course } = (await loadCourseDir(join(fixtures, "courses/lxc-learning"))) as { course: CourseContent };
  assert.equal((await publishCourse(db, course, { by: OWNER, source: "import", now: at(1) })).status, "published");

  // Stands in for the signature check: the editor's own tests run these routes with the real one.
  const accounts = { verify: async (authorization: string | undefined, method: string) => {
    const [said, who] = (authorization ?? "").split(" ");
    if (said !== method || !who) throw new AccountError(401, "log in to do this");
    return who;
  } } as unknown as AccountVerifier;
  const app = new Hono();
  app.route("/learn", learnRoutes(db, { accounts, unlimited: true }));
  app.route("/editor", editorRoutes(db, accounts));
  const M = ACCOUNT_METHODS;
  const call = (verb: string, path: string, method: string, account?: string, session?: string) =>
    app.request(path, { method: verb, headers: { ...(account && { authorization: `${method} ${account}` }), ...(session && { [LEARNER_SESSION_HEADER]: session }) } });
  const read = (account?: string, session?: string, path = "/editor/lxc-learning/learners") => call("GET", path, M.editorLearners, account, session);
  const seen = async (session?: string) => (await (await read(OWNER, session)).json()) as CourseLearnersResponse;
  const text = async () => JSON.stringify(await seen());
  const names = async () => (await seen()).learners.flatMap((l) => ("did" in l ? [l.did] : []));
  const numbers = async () => (await seen()).learners.flatMap((l) => ("number" in l ? [l.number] : [])).sort((a, b) => a - b);
  /** A browser that added the course; its secret is its key. */
  const learner = (key: string, more: Partial<LearnerDoc> = {}, added: CourseProgress = progress({ "1": 22 })) =>
    db.collection("learners").save({
      _key: key, secretHash: createHash("sha256").update(key).digest("hex"), did: null, known: [], createdAt: at(1),
      languages: { [course.teaches]: level(523, 22) }, courses: { "lxc-learning": added }, ...more,
    });
  const link = (account: string, session: string) => call("PUT", "/learn/me/account", M.linkLearner, account, session);
  const show = (account: string, session: string) => call("PUT", "/learn/me/name", M.showLearnerName, account, session);
  const hide = (account: string) => call("DELETE", "/learn/me/name", M.hideLearnerName, account);

  await t.test("nobody yet", async () => {
    const r = await read(OWNER);
    assert.equal(r.headers.get("cache-control"), "no-store");
    const { today, ...rest } = (await r.json()) as CourseLearnersResponse;
    assert.equal(today, new Date().toISOString().slice(0, 10));
    assert.deepEqual({ ...rest, pluginTitle: "" }, { pluginTitle: "", lessons: 3, total: 0, week: 0, learners: [] });
  });

  await t.test("the owner alone, and neither a browser's word nor another method's", async () => {
    await learner("ana1", { named: ANA });
    for (const [who, status] of [[undefined, 401], [OTHER, 403], [ANA, 403]] as const) {
      const r = await read(who, "ana1");
      assert.equal(r.status, status);
      assert.deepEqual(Object.keys((await r.json()) as object), ["error"]);
    }
    // Somebody who writes for the owner, sends their DID, or whose session is the owner's.
    await learner("lent", { did: OWNER, board: OWNER, named: OWNER });
    assert.equal((await read(OTHER, "lent", `/editor/lxc-learning/learners?did=${OWNER}`)).status, 403);
    assert.equal((await read(undefined, "lent")).status, 401);
    for (const method of [M.editorCourse, M.editorVersions, M.showLearnerName]) assert.equal((await call("GET", "/editor/lxc-learning/learners", method, OWNER)).status, 401);
    await db.query(aql`UPDATE "lxc-learning" WITH { ownerDID: ${OTHER} } IN plugins`);
    assert.equal((await read(OWNER)).status, 403, "no longer the owner");
    await db.query(aql`UPDATE "lxc-learning" WITH { ownerDID: ${OWNER} } IN plugins`);
    assert.equal((await read(OWNER, undefined, "/editor/nothing/learners")).status, 404);
  });

  await t.test("the owner's own visits are left out", async () => {
    for (const [key, more] of [["own1", { did: OWNER }], ["own2", { board: OWNER }], ["own4", { leftAccount: OWNER }], ["own3", {}]] as const) await learner(key, more);
    assert.deepEqual((await seen("own3")).learners.map((l) => "did" in l && l.did), [ANA]);
    assert.equal((await seen("not a session")).total, 2, "an unknown session is no matter");
    await db.query(aql`FOR l IN learners FILTER l._key IN ["own1", "own2", "own3", "own4", "lent", "ana1"] REMOVE l IN learners`);
  });

  await t.test("a name only for those who agreed to that", async () => {
    await learner("ana1");
    await learner("ana2", {}, progress({ "3": 21 }));
    await learner("bob1");
    await learner("cat1", { board: CAT });
    await learner("left", {}, progress({ "1": 22 }, null));
    // As every tab of v0.40.0 does: that is about votes.
    for (const [who, s] of [[ANA, "ana1"], [ANA, "ana2"], [BOB, "bob1"]] as const) assert.equal((await link(who, s)).status, 200);
    assert.deepEqual(await names(), []);
    assert.equal((await seen()).total, 3, "two devices of one account count once; who took the course off is not there");
    for (const word of ["did:", "ana1", "bob1", "cat1", "523"]) assert.ok(!(await text()).includes(word), word);
    const before = await numbers();
    assert.deepEqual(await numbers(), before);

    assert.equal((await call("PUT", "/learn/me/name", M.linkLearner, ANA, "ana1")).status, 401);
    assert.equal((await call("PUT", "/learn/me/name", M.showLearnerName, ANA)).status, 401);
    const view = (await (await show(ANA, "ana1")).json()) as LearnerView;
    assert.deepEqual([view.named, view.did], [ANA, ANA]);
    const after = await seen();
    assert.deepEqual(after.learners.filter((l) => "did" in l), [{ did: ANA, reached: 3, day: "2026-12-22", rating: 523 }]);
    assert.ok(!(await text()).includes(BOB));
    assert.equal((await numbers()).length, 2);
    assert.ok((await numbers()).every((n) => before.includes(n)), "the others keep theirs");
  });

  await t.test("no rating in a language hidden on any linked device, even one that does not follow the course", async () => {
    const ana = async () => (await seen()).learners.find((l) => "did" in l)!.rating;
    assert.equal(await ana(), 523);
    for (const link of ["did", "named", "board", "leftAccount"] as const) {
      await db.collection("learners").save({ _key: "tablet", secretHash: "tablet", known: [], languages: {}, courses: {}, createdAt: at(1), did: null, [link]: ANA, hidden: [course.teaches] });
      assert.equal(await ana(), null, link);
      await db.collection("learners").remove("tablet");
    }
    assert.equal(await ana(), 523);
    // Without a name too.
    await db.collection("learners").save({ _key: "tablet", secretHash: "tablet", known: [], languages: {}, courses: {}, createdAt: at(1), did: BOB, hidden: [course.teaches] });
    assert.equal((await seen()).learners.filter((l) => l.rating === null).length, 1);
    await db.collection("learners").remove("tablet");
  });

  await t.test("the name goes at once: refused, removed from the account, account closed, session lent", async () => {
    const known = await numbers();
    assert.equal((await call("DELETE", "/learn/me/name", M.unlinkLearner, ANA)).status, 401);
    assert.equal((await hide(BOB)).status, 200);
    assert.deepEqual(await names(), [ANA], "another account's word changes nothing");
    await hide(ANA);
    assert.deepEqual(await names(), []);
    assert.equal((await numbers()).filter((n) => !known.includes(n)).length, 1);
    assert.ok(Math.max(...(await numbers())) > 3, "not the number she had before");

    await show(ANA, "ana1");
    assert.equal((await call("DELETE", "/learn/me/account", M.unlinkLearner, ANA)).status, 200);
    assert.deepEqual(await names(), []);
    // Named, and its votes not weighed: no `did` to find it by.
    await show(ANA, "ana2");
    assert.deepEqual(await names(), [ANA]);
    await call("DELETE", "/learn/me/account", M.unlinkLearner, ANA);
    assert.deepEqual(await names(), []);

    for (const status of ["deleted", "deactivated", "takendown"]) {
      await show(ANA, "ana1");
      await accountChanged(db, ANA, { active: true });
      assert.deepEqual(await names(), [ANA]);
      await accountChanged(db, ANA, { active: false, status });
      assert.deepEqual(await names(), [], status);
      await accountChanged(db, ANA, { active: true });
      assert.deepEqual(await names(), [], "asked again first");
    }

    await show(ANA, "ana1");
    const view = (await (await link(BOB, "ana1")).json()) as LearnerView;
    assert.deepEqual([view.named, view.did], [null, BOB]);
    assert.deepEqual(await names(), [], "neither the old name nor the new account's");
  });

  await t.test("many learners: everybody counted, the latest sent, numbers all different, two readers agree", async () => {
    await db.query(aql`FOR i IN 1..1500 INSERT { _key: CONCAT("m", i), secretHash: CONCAT("m", i), did: null, known: [], languages: {}, courses: { "lxc-learning": { addedAt: ${at(3)}, lastLesson: null, lastOpenedAt: null, lessons: {} } } } INTO learners`);
    const [one, two] = await Promise.all([seen(), seen()]);
    assert.deepEqual(one, two);
    assert.deepEqual([one.total > 1500, one.learners.length], [true, COURSE_LEARNERS.rows]);
    assert.equal(new Set(await numbers()).size, COURSE_LEARNERS.rows);
    assert.ok(one.learners[0]!.day >= one.learners.at(-1)!.day);
    const q = { plugin: "lxc-learning", teaches: course.teaches, lessons: ["1"], owner: OWNER };
    assert.equal((await courseLearners(db, q, NOW)).week, one.total - 1500);
    assert.equal((await courseLearners(db, q, new Date("2026-12-28T00:00:00Z"))).week, 0, "a new week");
  });

  await t.test("a course never published has nobody, and a deleted one is not found", async () => {
    await db.collection("courseDrafts").save({ _key: "lxc-new", plugin: "lxc-new", kind: "course", course: { teaches: "qtp", textLanguages: ["en"], title: { en: "New" } }, lessons: ["1"], owner: OWNER, baseRevision: 0, updatedBy: OWNER, updatedAt: at(1) });
    await learner("early", { courses: { "lxc-new": progress({ "1": 22 }) } });
    const r = await read(OWNER, undefined, "/editor/lxc-new/learners");
    assert.deepEqual([r.status, ((await r.json()) as CourseLearnersResponse).total], [200, 0]);
    assert.equal((await read(ANA, undefined, "/editor/lxc-new/learners")).status, 404, "nobody else learns that it exists");
    await db.query(aql`REMOVE "lxc-learning" IN courses`);
    assert.equal((await read(OWNER)).status, 404);
  });
});
