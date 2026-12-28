// The course editor (ADR-0025). The working copy is tested as is; who may do what, conflicts between
// tabs and publication are tested through the routes, on a scratch database, only when
// EDITOR_TEST_DB names one (it is emptied): CI has no ArangoDB.
//
//   EDITOR_TEST_DB=leksis_editor_test node --env-file=.env --import tsx --test src/courses/editor.test.ts

import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Secp256k1Keypair } from "@atproto/crypto";
import { createServiceJwt } from "@atproto/xrpc-server";
import { ACCOUNT_METHODS, courseDirectory, LEKSIS_SEGMENT_COLLECTION, LEKSIS_SERVICE_DID, segmentRecord, type AccountMethod, COURSE_LIMITS, type CourseCheckResponse, type CourseContent, type CourseDoc, type CourseFields, type CourseEditorView, type CourseRevision, type CourseVersionsResponse, type EditionDoc, type EditorLesson, type EditorSentencesResponse, type LessonContent, type NextItemResponse, type OwnCoursesResponse, type RefusedContent } from "@leksis/types";
import { aql, Database } from "arangojs";
import { Hono } from "hono";
import { AccountVerifier } from "../account/verify";
import { UnknownAccount, Uploaders, type UploaderIdentity } from "../corpus/uploaders";
import { loadCorpusDir } from "../corpus/format";
import { AddressHeld, writeCorpus } from "../corpus/import";
import { ingestContribution } from "../contributions/ingest";
import { corpusRoutes } from "../corpus/routes";
import { ensureLearningCollections } from "../learning/schema";
import { editorRoutes } from "./editor";
import { loadCourseDir } from "./load";
import { planCourse, publishCourse } from "./publish";
import { saveLessonProgress } from "./progress";
import { practicePool } from "./read";
import { learnRoutes } from "../learning/routes";
import { courseRoutes } from "./routes";
import { ensureCourseCollections } from "./schema";
import { assembleCourse, contentTag, currentFields, draftFieldsIssues, draftLessonIssues, draftsOf, hasChanges, neverPublished, previewCourse, publishedFields, publishedLesson, removedLessons, retiredLessons, versionChanges, type CourseState } from "./working-copy";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../../scripts/fixtures");
const { course } = (await loadCourseDir(join(fixtures, "courses/lxc-learning"))) as { course: CourseContent };
const OWNER = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";
/** Not on the list of those who may upload. */
const STRANGER = "did:plc:cccccccccccccccccccccccc";

function stateOf(c: CourseContent): CourseState {
  const plan = planCourse(c, { by: OWNER, source: "import", now: "2026-12-23T00:00:00.000Z" });
  return { course: { _key: c.plugin, ...plan.revision, revision: 1 }, lessons: plan.lessons, drafts: [], used: plan.lessons.map((l) => l.lesson) };
}
const draft = { plugin: "lxc-learning", baseRevision: 1, updatedBy: OWNER, updatedAt: "" };

test("without drafts the working copy is what is published", () => {
  const s = stateOf(course);
  assert.deepEqual(assembleCourse(s), course);
  assert.equal(hasChanges(s), false);
});

test("drafts go over what is published; a new lesson is empty; the version is raised", () => {
  const s = stateOf(course);
  const { lessons, ...fields } = publishedFields(s.course);
  s.drafts = [
    { ...draft, _key: "lxc-learning", kind: "course", course: { ...fields, title: { en: "New", fr: " " } }, lessons: ["2", "1", "new"] },
    { ...draft, _key: "lxc-learning.2", kind: "lesson", lesson: { ...publishedLesson(s, "2"), text: { en: "Changed", fr: "" } } },
    { ...draft, _key: "lxc-learning.3", kind: "lesson", lesson: { ...publishedLesson(s, "3"), text: { en: "Gone" } } },
  ];
  assert.deepEqual(lessons, ["1", "2", "3"]);
  const c = assembleCourse(s);
  assert.equal(c.version, "1.0.1");
  assert.deepEqual(c.title, { en: "New" }, "an empty title is no title");
  assert.deepEqual(c.lessons.map((l) => [l.id, l.text]), [["2", { en: "Changed" }], ["1", course.lessons[0]!.text], ["new", {}]]);
  s.drafts = s.drafts.slice(2);
  s.course = { ...s.course, lessons: s.course.lessons.slice(0, 2) } as CourseDoc;
  assert.equal(hasChanges(s), false, "a draft of a lesson that is not in the course");
});

test("a lesson taken out comes back until the publication; then its name is retired", () => {
  const s = stateOf(course);
  const course1 = { ...publishedFields(s.course), lessons: undefined };
  assert.deepEqual([removedLessons(s), retiredLessons(s)], [[], []]);
  s.drafts = [
    { ...draft, _key: "lxc-learning", kind: "course", course: course1, lessons: ["1", "2"] },
    { ...draft, _key: "lxc-learning.4", kind: "lesson", lesson: { id: "4", title: { en: "Never published" }, text: {} } },
  ];
  assert.deepEqual([removedLessons(s), retiredLessons(s)], [["3", "4"], []]);
  s.course = { ...s.course, lessons: s.course.lessons.slice(0, 2) };
  s.drafts = [];
  assert.deepEqual([removedLessons(s), retiredLessons(s)], [[], ["3"]]);
});

test("a version as a draft: what differs from the published course, and a deleted lesson as the same lesson", () => {
  const old = stateOf(course);
  const s = stateOf({ ...course, version: "1.0.4", title: { en: "New" }, lessons: [{ ...course.lessons[1]!, text: { en: "New" } }, course.lessons[0]!] });
  s.used = ["1", "2", "3"];
  assert.deepEqual(draftsOf(s, s, OWNER, ""), []);
  s.drafts = draftsOf(old, s, OWNER, "");
  assert.deepEqual(s.drafts.map((d) => [d._key, d.kind === "lesson" && d.restored === true]), [["lxc-learning", false], ["lxc-learning.2", false], ["lxc-learning.3", true]]);
  assert.deepEqual(assembleCourse(s), { ...course, version: "1.0.5" }, "the whole of it, under a new number");
  assert.deepEqual([removedLessons(s), retiredLessons(s)], [[], []]);
  // Taken out of the draft, it can still come back; with the drafts gone, its name is retired again.
  s.drafts[0] = { ...s.drafts[0]!, lessons: ["1", "2"] } as (typeof s.drafts)[0];
  assert.deepEqual([removedLessons(s), retiredLessons(s)], [["3"], []]);
  s.drafts = [];
  assert.deepEqual(retiredLessons(s), ["3"]);
});

test("what changed from one version to the next", () => {
  const rev = (lessons: string[][], more: Partial<CourseRevision> = {}) => ({ ...stateOf(course).course, lessons: lessons.map(([id, key]) => ({ id: id!, key: key! })), ...more });
  const before = rev([["1", "a"], ["2", "b"], ["3", "c"]]);
  const none = { added: [], removed: [], changed: [], moved: false, fields: [] };
  assert.deepEqual(versionChanges(before, { ...before, version: "2.0.0", publishedAt: "later" }), none);
  assert.deepEqual(versionChanges(before, rev([["0", "z"], ["1", "a"], ["3", "d"]])), { ...none, added: ["0"], removed: ["2"], changed: ["3"] }, "moved along by another is not moved");
  assert.deepEqual(versionChanges(before, rev([["2", "b"], ["1", "a"], ["3", "c"]], { title: { en: "x" }, rhythm: null })), { ...none, moved: true, fields: ["title", "rhythm"] });
});

test("free lessons: in the draft, the preview, the versions and the files; left out, the course does not say", () => {
  const s = stateOf(course);
  assert.equal("freeLessons" in currentFields(s), false);
  assert.equal(previewCourse(assembleCourse(s), 1, "").freeLessons, 7);
  const { lessons, ...fields } = currentFields(s);
  const drafted = (freeLessons: unknown) => assembleCourse({ ...s, drafts: [{ ...draft, _key: "lxc-learning", kind: "course" as const, course: { ...fields, freeLessons } as typeof fields, lessons }] });
  assert.deepEqual([drafted(0).freeLessons, previewCourse(drafted(0), 1, "").freeLessons, (JSON.parse(courseDirectory(drafted(3))["course.json"]!) as CourseContent).freeLessons], [0, 0, 3]);
  assert.deepEqual(versionChanges(s.course!, { ...s.course!, freeLessons: 3 }).fields, ["freeLessons"]);
  for (const wrong of [-1, 1.5, 1001, "3", null]) assert.notDeepEqual(draftFieldsIssues({ ...fields, lessons, freeLessons: wrong }), [], String(wrong));
  assert.deepEqual(draftFieldsIssues({ ...fields, lessons, freeLessons: 1000 }), []);
});

test("chapters: in the draft, the preview and the versions; an older version's reviewEvery is read and left out", () => {
  const s = stateOf(course);
  assert.deepEqual(currentFields(s).chapters, course.chapters);
  assert.deepEqual(previewCourse(assembleCourse(s), 1, "").chapters, course.chapters);
  const old = { ...s.course, rhythm: { every: "day", reviewEvery: 7 } } as unknown as CourseState["course"];
  delete old.chapters;
  const before = { ...s, course: old };
  assert.deepEqual([currentFields(before).rhythm, "chapters" in currentFields(before)], [{ every: "day" }, false]);
  assert.deepEqual(draftFieldsIssues(currentFields(before)), [], "it can be saved again");
  assert.deepEqual(versionChanges(old, { ...old, chapters: course.chapters! }).fields, ["chapters"]);
  // The same in a draft saved before.
  const { lessons, ...fields } = currentFields(s);
  const drafted = { ...s, drafts: [{ ...draft, _key: "lxc-learning", kind: "course" as const, course: { ...fields, rhythm: old.rhythm!, chapters: [{ before: "1", title: { en: "A", fr: " " } }] }, lessons }] };
  assert.deepEqual(assembleCourse(drafted).chapters, [{ before: "1", title: { en: "A" } }], "an empty title is left out");
  assert.deepEqual(assembleCourse(drafted).rhythm, { every: "day" });
  assert.deepEqual(draftFieldsIssues({ ...fields, lessons, chapters: [{ before: "1", title: { en: "" } }] }), []);
  assert.notDeepEqual(draftFieldsIssues({ ...fields, lessons, chapters: [{ before: "1", title: "x" }] }), []);
  // Saved by a page that does not know them, its lesson taken out: kept in the draft, left out of what is published.
  assert.deepEqual(draftFieldsIssues({ ...fields, lessons: ["2"], chapters: [{ before: "1", title: { en: "x" } }] }), []);
  assert.equal(assembleCourse({ ...drafted, drafts: [{ ...drafted.drafts[0]!, lessons: ["2"] }] }).chapters, undefined);
});

test("a draft may be empty, never misshapen", () => {
  const l = course.lessons[0]!;
  const ok = (v: unknown) => assert.deepEqual(draftLessonIssues("1", v), []);
  const bad = (v: unknown) => assert.notDeepEqual(draftLessonIssues("1", v), []);
  ok(l);
  ok({ id: "1", title: {}, text: {} });
  ok({ id: "1", title: { en: "" }, text: { fr: "" } });
  for (const v of [null, "x", {}, { ...l, id: "2" }, { ...l, text: "x" }, { ...l, text: { en: 3 } }, { ...l, title: { "not a tag": "x" } },
    { ...l, current: true }, { ...l, media: { ...l.media, url: "http://e.org/a.mp3" } }, { ...l, practice: { corpus: "a", addresses: [] } },
    { ...l, text: { en: "x".repeat(200_001) } }]) bad(v);
  const fields = currentFields(stateOf(course));
  assert.deepEqual(draftFieldsIssues(fields), []);
  assert.deepEqual(draftFieldsIssues({ ...fields, title: { en: "" }, lessons: [] }), []);
  for (const v of [null, {}, { ...fields, lessons: ["1", "1"] }, { ...fields, lessons: [{ id: "1" }] }, { ...fields, teaches: "Breton!" },
    { ...fields, textLanguages: [] }, { ...fields, plugin2: "x" }, { ...fields, rhythm: { every: "hour" } }]) assert.notDeepEqual(draftFieldsIssues(v), [], JSON.stringify(v));
});

test("a course never published: its drafts are all of it, and it is published as 1.0.0", () => {
  const s: CourseState = { course: neverPublished("qtr-new", OWNER), lessons: [], used: [], drafts: [
    { ...draft, plugin: "qtr-new", _key: "qtr-new", kind: "course", owner: OWNER, course: { teaches: "qtr", textLanguages: ["en"], title: { en: "New" } }, lessons: [] },
  ] };
  assert.deepEqual(assembleCourse(s), { plugin: "qtr-new", version: "1.0.0", teaches: "qtr", textLanguages: ["en"], title: { en: "New" }, lessons: [] });
  assert.deepEqual([hasChanges(s), removedLessons(s), retiredLessons(s)], [true, [], []]);
});

test("who may upload: remembered when known, asked again when not, an error is not a refusal", async () => {
  let asked = 0;
  let answer: () => UploaderIdentity = () => { throw new Error("down"); };
  const u = new Uploaders(async () => { asked++; return answer(); });
  await assert.rejects(u.may(OWNER), /down/);
  answer = () => { throw new UnknownAccount(); };
  assert.equal(await u.may(OWNER), false);
  answer = () => ({ did: OWNER, handle: null, pds: "https://bsky.network" });
  assert.equal(await u.may(OWNER), false, "its handle could not be verified");
  answer = () => ({ did: OWNER, handle: "alankersaudy.bsky.social", pds: "https://bsky.network" });
  assert.equal(await u.may(OWNER), true);
  assert.equal(await u.may(OWNER), true);
  assert.equal(asked, 4);
  answer = () => ({ did: OTHER, handle: "someone.test", pds: "https://bsky.network" });
  assert.equal(await u.may(OTHER), false);
  assert.equal(await u.may(OTHER), false);
  assert.equal(asked, 5);
});

test("the exported directory is read back as the same course", async () => {
  const dir = await mkdtemp(join(tmpdir(), "leksis-export-"));
  try {
    for (const [path, content] of Object.entries(courseDirectory(course))) {
      await mkdir(dirname(join(dir, path)), { recursive: true });
      await writeFile(join(dir, path), content);
    }
    assert.deepEqual(await loadCourseDir(dir), { course, issues: [] });
  } finally {
    await rm(dir, { recursive: true });
  }
});

test("the routes: owner only, conflicts, publication, imports kept off", { skip: !process.env.EDITOR_TEST_DB }, async (t) => {
  const name = process.env.EDITOR_TEST_DB!;
  assert.match(name, /test/, "a scratch database: it is emptied");
  const auth = { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" };
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth });
  if ((await system.listDatabases()).includes(name)) await system.dropDatabase(name);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  await ensureLearningCollections(db);
  await ensureCourseCollections(db);
  const now = "2026-12-23T00:00:00.000Z";
  const { corpus } = await loadCorpusDir(join(fixtures, "corpora/lxc-learning"));
  const importCorpus = () => writeCorpus(db, corpus!, { ownerDID: OWNER, now });
  const importCourse = (c = course) => publishCourse(db, c, { by: OWNER, source: "import", now });
  await importCorpus();
  assert.equal((await importCourse()).status, "published");

  const keys = new Map([[OWNER, await Secp256k1Keypair.create()], [OTHER, await Secp256k1Keypair.create()], [STRANGER, await Secp256k1Keypair.create()]]);
  const accounts = new AccountVerifier({ resolveAtprotoKey: async (did) => keys.get(did)!.did() });
  const hosts = new Map([[OWNER, "https://pds.leksis.eu"], [OTHER, "https://pds.leksis.eu"], [STRANGER, "https://elsewhere.test"]]);
  const identify = async (did: string): Promise<UploaderIdentity> => {
    if (!hosts.has(did)) throw new Error("the directory is down");
    return { did, handle: null, pds: hosts.get(did)! };
  };
  /** What Leksis's PDS says of each account; a missing one: no answer. */
  const hosted = new Map([[OWNER, true], [OTHER, true], [STRANGER, false]]);
  const isHosted = async (origin: string, did: string): Promise<boolean> => {
    assert.equal(origin, "https://pds.leksis.eu");
    if (!hosted.has(did)) throw new Error("no answer");
    return hosted.get(did)!;
  };
  const uploaders = () => new Uploaders(identify, undefined, isHosted);
  const app = new Hono();
  app.route("/editor", editorRoutes(db, accounts, uploaders()));
  app.route("/courses", courseRoutes(db, accounts));
  app.route("/corpora", corpusRoutes(db));
  const call = async (as: string | null, method: AccountMethod, verb: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { "content-type": "application/json", "x-forwarded-for": "test" };
    if (as) headers.authorization = `Bearer ${await createServiceJwt({ iss: as, aud: LEKSIS_SERVICE_DID, lxm: method, keypair: keys.get(as)! } as Parameters<typeof createServiceJwt>[0])}`;
    const r = await app.request(path, { method: verb, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: r.status, body: (await r.json()) as never, cache: r.headers.get("cache-control") };
  };
  const M = ACCOUNT_METHODS;
  const base = "/editor/lxc-learning";
  const all = [
    [M.editorCourse, "GET", base], [M.editorSaveCourse, "PUT", base], [M.editorLesson, "GET", `${base}/lessons/1`],
    [M.editorSaveLesson, "PUT", `${base}/lessons/1`], [M.editorSentences, "GET", `${base}/sentences`], [M.editorCheck, "GET", `${base}/check`],
    [M.editorPreview, "GET", `${base}/preview`], [M.editorPreviewLesson, "GET", `${base}/preview/lessons/1`], [M.editorPreviewNext, "POST", `${base}/preview/next`],
    [M.editorPublish, "POST", `${base}/publish`], [M.editorDiscard, "POST", `${base}/discard`], [M.editorExport, "GET", `${base}/export`],
    [M.editorVersions, "GET", `${base}/versions`], [M.editorRestore, "POST", `${base}/restore`], [M.editorLearners, "GET", `${base}/learners`],
    [M.editorPreview, "GET", `${base}/preview?revision=1`], [M.editorPreviewLesson, "GET", `${base}/preview/lessons/1?revision=1`],
    [M.editorPreviewNext, "POST", `${base}/preview/next?revision=1`],
  ] as const;

  const view = async () => (await call(OWNER, M.editorCourse, "GET", base)).body as CourseEditorView;
  const lesson = async (id: string) => (await call(OWNER, M.editorLesson, "GET", `${base}/lessons/${id}`)).body as EditorLesson;
  const save = (id: string, content: LessonContent, from: string) => call(OWNER, M.editorSaveLesson, "PUT", `${base}/lessons/${id}`, { lesson: content, from });

  await t.test("nobody but the owner, on any route", async () => {
    const v = await view();
    const l = await lesson("1");
    for (const [method, verb, path] of all) {
      const body = verb === "GET" ? undefined : { fields: v.fields, lesson: { ...l.lesson, text: { en: "stolen" } }, from: path === base ? v.tag : l.tag, tag: "x", revision: 1 };
      assert.equal((await call(null, method, verb, path, body)).status, 401, `${verb} ${path}`);
      assert.equal((await call(OTHER, method, verb, path, body)).status, 403, `${verb} ${path}`);
      // A token for one route opens no other.
      const another = method === M.editorCourse ? M.editorCheck : M.editorCourse;
      assert.equal((await call(OWNER, another, verb, path, body)).status, 401, `${verb} ${path}`);
    }
    // A DID in the request is not looked at.
    assert.equal((await call(OTHER, M.editorCourse, "GET", `${base}?did=${OWNER}`)).status, 403);
    assert.deepEqual((await view()).changed, false);
  });

  await t.test("a draft reaches no public route", async () => {
    const l = await lesson("1");
    const r = await save("1", { ...l.lesson, title: { en: "DRAFT", fr: "DRAFT" }, text: { en: "DRAFT", fr: "DRAFT" } }, l.tag);
    assert.equal(r.status, 200);
    assert.equal(r.cache, "no-store");
    const v = await view();
    assert.deepEqual([v.changed, v.lessons.map((x) => x.changed)], [true, [true, false, false]]);
    for (const path of ["/courses/lxc-learning", "/courses/lxc-learning/lessons/1", "/corpora/plugins", "/corpora/plugins/lxc-learning", "/corpora/lxc-learning"]) {
      const res = await app.request(path);
      assert.equal(res.status, 200, path);
      assert.doesNotMatch(await res.text(), /DRAFT/, path);
    }
    assert.deepEqual(await importCourse({ ...course, version: "9.0.0" }), { status: "kept", reason: "draft" });
    // Back to what is published: no draft is left.
    const back = await lesson("1");
    await save("1", l.lesson, back.tag);
    assert.equal((await view()).changed, false);
  });

  await t.test("the learners' view: the draft, as the pages of learners get it, and nothing stored", async () => {
    const preview = async (path = "") => (await call(OWNER, path ? M.editorPreviewLesson : M.editorPreview, "GET", `${base}/preview${path}`)).body as unknown;
    const open = async (path: string) => (await app.request(path)).json();
    const next = (body: unknown) => call(OWNER, M.editorPreviewNext, "POST", `${base}/preview/next`, body);
    const everything = async () => {
      const names = (await db.listCollections()).map((c) => c.name).sort();
      return Promise.all(names.map(async (n) => [n, await (await db.query(aql`FOR d IN ${db.collection(n)} SORT d._key RETURN [d._key, d._rev]`)).all()]));
    };
    // Without a draft, exactly what is public, but for the plugin's name: a publication gives it the course's.
    const pluginTitle = "Leksis test course (lxc-02)";
    assert.deepEqual(await preview(), { ...((await open("/courses/lxc-learning")) as object), pluginTitle });
    for (const id of ["1", "2", "3"]) {
      const shown = (await open(`/courses/lxc-learning/lessons/${id}`)) as { course: object };
      assert.deepEqual(await preview(`/lessons/${id}`), { ...shown, course: { ...shown.course, pluginTitle } });
    }

    const [v, l] = [await view(), await lesson("3")];
    const fields = { ...v.fields, title: { en: "DRAFT course", fr: " " }, lessons: ["3", "1", "2", "new"] };
    const { tag } = (await call(OWNER, M.editorSaveCourse, "PUT", base, { fields, from: v.tag })).body as { tag: string };
    const saved = await save("3", { ...l.lesson, text: { en: "DRAFT text", fr: "" }, practice: { corpus: "lxc-learning", addresses: [6, 7] } }, l.tag);
    const before = await everything();
    const course1 = (await preview()) as { title: unknown; pluginTitle: string; lessons: { id: string; sentences: number }[] };
    assert.deepEqual([course1.title, course1.pluginTitle], [{ en: "DRAFT course" }, "DRAFT course"]);
    assert.deepEqual(course1.lessons.map((x) => [x.id, x.sentences]), [["3", 2], ["1", 3], ["2", 2], ["new", 0]]);
    const three = (await preview("/lessons/3")) as { text: unknown; position: number; previous: unknown; next: { id: string } };
    assert.deepEqual([three.text, three.position, three.previous, three.next.id], [{ en: "DRAFT text" }, 1, null, "1"]);
    assert.equal((await call(OWNER, M.editorPreviewLesson, "GET", `${base}/preview/lessons/9`)).status, 404);

    // Its exercises: the draft's sentences only, all before any comes back, at the level of a new learner.
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const r = await next({ lessons: ["3", "gone"], seen, hints: ["qtq", "fr"] });
      assert.equal(r.status, 200);
      const { item, learner, gap } = r.body as NextItemResponse;
      assert.ok([6, 7].includes(item.origin!.address));
      assert.deepEqual([learner.rating.r, learner.plays, gap.stored], [300, 0, false]);
      assert.notEqual(`s:${item.key}`, seen.at(-1));
      seen.push(`s:${item.key}`);
    }
    assert.equal(new Set(seen).size, 2);
    for (const lessons of [[], ["new"]]) assert.equal((await next({ lessons, seen: [], hints: [] })).status, 404);
    for (const body of [{}, { lessons: "3", seen: [], hints: [] }, { lessons: ["3"], seen: [1], hints: [] }, { lessons: ["3"], seen: [], hints: ["not a tag"] }]) assert.equal((await next(body)).status, 400);
    assert.deepEqual(await everything(), before, "nothing is written");
    for (const path of ["/courses/lxc-learning", "/courses/lxc-learning/lessons/3"]) assert.doesNotMatch(JSON.stringify(await open(path)), /DRAFT/);

    await save("3", l.lesson, (saved.body as { tag: string }).tag);
    await call(OWNER, M.editorSaveCourse, "PUT", base, { fields: v.fields, from: tag });
    assert.equal((await view()).changed, false);
  });

  await t.test("two tabs: the second is told, never erased; a repeated save is not a conflict", async () => {
    const l = await lesson("2");
    const a = { ...l.lesson, text: { en: "from tab A" } };
    const b = { ...l.lesson, text: { en: "from tab B" } };
    const saved = await Promise.all([save("2", a, l.tag), save("2", b, l.tag)]);
    assert.deepEqual(saved.map((r) => r.status).sort(), [200, 409]);
    const stored = await lesson("2");
    const lost = saved.find((r) => r.status === 409)!.body as unknown as { current: EditorLesson };
    assert.deepEqual(lost.current, stored);
    assert.equal((await save("2", stored.lesson, l.tag)).status, 200, "the same text again");
    assert.equal((await save("2", b, stored.tag)).status, 200, "keeping one's own, knowingly");

    const v = await view();
    const put = (lessons: string[]) => call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...v.fields, lessons }, from: v.tag });
    assert.equal((await put(["3", "2", "1"])).status, 200);
    assert.equal((await put(["2", "3", "1"])).status, 409);
  });

  await t.test("publication: errors stop it, what was checked is what is published, the drafts go", async () => {
    const l = await lesson("1");
    const broken = { ...l.lesson, text: { ...l.lesson.text, en: "[late](#99) [nowhere](lesson:9)" } };
    const { tag: from } = (await save("1", broken, l.tag)).body as { tag: string };
    let check = (await call(OWNER, M.editorCheck, "GET", `${base}/check`)).body as unknown as { tag: string; issues: { code: string }[] };
    assert.deepEqual(check.issues.filter((i) => i.code !== "missing-text").map((i) => i.code), ["time-beyond-end", "unknown-lesson"]);
    const publish = (tag: string) => call(OWNER, M.editorPublish, "POST", `${base}/publish`, { tag });
    assert.equal((await publish(check.tag)).status, 422);
    await save("1", { ...broken, text: { ...broken.text, en: "Fine" } }, from);
    assert.equal((await publish(check.tag)).status, 409, "changed since it was checked");

    const v = await view();
    await call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...v.fields, title: { en: "Title from the app" } }, from: v.tag });
    check = (await call(OWNER, M.editorCheck, "GET", `${base}/check`)).body;
    const twice = await Promise.all([publish(check.tag), publish(check.tag)]);
    assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409], "once, even when asked twice");
    assert.deepEqual(twice.find((r) => r.status === 200)!.body, { revision: 2, version: "1.0.1" });

    const after = await view();
    assert.equal(after.changed, false);
    assert.equal(after.published?.source, "app");
    const seen = (await (await app.request("/courses/lxc-learning")).json()) as { title: unknown; pluginTitle: string; lessons: { id: string }[] };
    assert.deepEqual([seen.title, seen.pluginTitle, seen.lessons.map((x) => x.id)], [{ en: "Title from the app" }, "Title from the app", ["3", "2", "1"]]);
  });

  await t.test("an import undoes neither the course nor its title", async () => {
    assert.deepEqual(await importCourse({ ...course, version: "9.0.0" }), { status: "kept", reason: "edited-in-app" });
    await importCorpus();
    assert.equal((await view()).pluginTitle, "Title from the app");
    assert.equal((await db.collection("courseRevisions").count()).count, 2, "every revision is kept");
  });

  await t.test("a new lesson, sentences, export, and changes discarded", async () => {
    const v = await view();
    await call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...v.fields, lessons: [...v.fields.lessons, "4"] }, from: v.tag });
    const l = await lesson("4");
    assert.deepEqual(l.lesson, { id: "4", title: {}, text: {} });
    await save("4", { ...l.lesson, title: { en: "Four" }, text: { en: "Text" } }, l.tag);
    const found = (await call(OWNER, M.editorSentences, "GET", `${base}/sentences`)).body as unknown as { language: string; corpora: { key: string; sentences: unknown[] }[] };
    assert.deepEqual([found.language, found.corpora.map((c) => [c.key, c.sentences.length])], ["qtp", [["lxc-learning", 10]]]);
    const exported = (await call(OWNER, M.editorExport, "GET", `${base}/export`)).body as unknown as CourseContent;
    assert.deepEqual(exported.lessons.map((x) => x.id), ["3", "2", "1", "4"]);
    assert.equal((await call(OWNER, M.editorDiscard, "POST", `${base}/discard`, { tag: "old" })).status, 409);
    assert.equal((await call(OWNER, M.editorDiscard, "POST", `${base}/discard`, { tag: contentTag(exported) })).status, 200);
    assert.equal((await view()).changed, false);
    assert.equal((await call(OWNER, M.editorLesson, "GET", `${base}/lessons/4`)).status, 404);
  });

  await t.test("a deleted lesson's name is never given to another, from any tab", async () => {
    const put = (v: CourseEditorView, lessons: string[]) => call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...v.fields, lessons }, from: v.tag });
    const publish = async () => {
      const check = (await call(OWNER, M.editorCheck, "GET", `${base}/check`)).body as unknown as { tag: string; issues: { code: string; severity: string }[] };
      return { ...(await call(OWNER, M.editorPublish, "POST", `${base}/publish`, { tag: check.tag })), errors: check.issues.filter((i) => i.severity === "error").map((i) => i.code) };
    };
    const open = await view();
    assert.deepEqual([open.fields.lessons, open.removed, open.retired], [["3", "2", "1"], [], []]);
    // Taken out by mistake: the same lesson comes back.
    const three = await lesson("3");
    assert.equal((await put(open, ["2", "1"])).status, 200);
    let v = await view();
    assert.deepEqual([v.removed, v.retired], [["3"], []]);
    assert.equal((await put(v, ["2", "1", "3"])).status, 200);
    assert.deepEqual(await lesson("3"), three);
    v = await view();
    assert.equal((await put(v, ["2", "1"])).status, 200);
    assert.equal((await publish()).status, 200);
    v = await view();
    assert.deepEqual([v.removed, v.retired], [[], ["3"]]);

    const refused = await put(v, ["2", "1", "3"]);
    assert.equal(refused.status, 400);
    assert.match((refused.body as { error: string }).error, /deleted earlier/);
    // By name too, for the app to translate.
    assert.deepEqual((refused.body as RefusedContent).issues?.map((i) => [i.id, i.values]), [["retired", { lesson: "3" }]]);
    // A tab open since before: told of the change, then refused when it insists.
    assert.equal((await put(open, ["3", "2", "1", "5"])).status, 409);
    assert.equal((await put({ ...open, tag: v.tag }, ["3", "2", "1", "5"])).status, 400);
    assert.deepEqual((await view()).fields.lessons, ["2", "1"]);
    // Two tabs adding a lesson at once: the second is told.
    assert.deepEqual((await Promise.all([put(v, ["2", "1", "4"]), put(v, ["2", "1", "5"])])).map((r) => r.status).sort(), [200, 409]);

    // A draft from before this rule already holds the name: it can be saved, never published.
    v = await view();
    await db.query(aql`FOR d IN courseDrafts FILTER d._key == "lxc-learning" UPDATE d WITH { lessons: ["2", "1", "3"] } IN courseDrafts`);
    await save("3", { id: "3", title: { en: "Another", fr: "Autre" }, text: { en: "Text", fr: "Texte" } }, (await lesson("3")).tag);
    v = await view();
    assert.equal((await put({ ...v, fields: { ...v.fields, title: { en: "Still saved", fr: "Encore" } } }, ["2", "1", "3"])).status, 200);
    const stopped = await publish();
    assert.deepEqual([stopped.status, stopped.errors], [422, ["retired-lesson"]]);
    v = await view();
    assert.equal((await put(v, ["2", "1"])).status, 200);
    assert.equal((await publish()).status, 200);
  });

  await t.test("an earlier version: seen, brought back as the draft, published as a new one", async () => {
    const versions = async () => (await call(OWNER, M.editorVersions, "GET", `${base}/versions`)).body as CourseVersionsResponse;
    const restore = (revision: unknown, tag: string) => call(OWNER, M.editorRestore, "POST", `${base}/restore`, { revision, tag });
    const history = async () => (await db.query(aql`FOR r IN courseRevisions SORT r._key RETURN r`)).all();
    const shown = async (revision: number, path = "") => (await call(OWNER, path ? M.editorPreviewLesson : M.editorPreview, "GET", `${base}/preview${path}?revision=${revision}`)).body as unknown;
    const publish = async () => {
      const { tag } = (await call(OWNER, M.editorCheck, "GET", `${base}/check`)).body as unknown as { tag: string };
      return (await call(OWNER, M.editorPublish, "POST", `${base}/publish`, { tag })).status;
    };

    let list = await versions();
    const kept = await history();
    assert.deepEqual(list.versions.map((v) => v.revision), kept.map((_, i) => kept.length - i));
    assert.deepEqual([list.changed, list.versions.at(-1)!.version, list.versions.at(-1)!.changes], [false, "1.0.0", null]);
    assert.ok(list.versions.some((v) => v.changes?.removed.includes("3")));

    // A learner finished lesson 3 before it was deleted: their document still says so.
    const doneAt = "2026-12-01T00:00:00.000Z";
    await db.collection("learners").save({ _key: "l1", courses: { "lxc-learning": { lastLesson: "3", lastOpenedAt: doneAt, addedAt: doneAt, lessons: { 3: { openedAt: doneAt, listened: true, doneAt, played: [] } } } } });
    assert.equal((await app.request("/courses/lxc-learning/lessons/3")).status, 404);

    // Looked at, as its learners had it, though its lesson 3 is gone. Nothing is written.
    const v1 = (await shown(1)) as { version: string; lessons: { id: string }[] };
    assert.deepEqual([v1.version, v1.lessons.map((l) => l.id)], ["1.0.0", ["1", "2", "3"]]);
    assert.deepEqual(((await shown(1, "/lessons/3")) as { text: unknown; media: unknown }).text, course.lessons[2]!.text);
    const exercise = await call(OWNER, M.editorPreviewNext, "POST", `${base}/preview/next?revision=1`, { lessons: ["3"], seen: [], hints: ["fr"] });
    assert.equal(exercise.status, course.lessons[2]!.practice ? 200 : 404);
    for (const [revision, status] of [["99", 404], ["0", 400], ["x", 400], ["1.5", 400]] as const) {
      assert.equal((await call(OWNER, M.editorPreview, "GET", `${base}/preview?revision=${revision}`)).status, status, revision);
    }
    for (const [revision, status] of [[99, 404], [0, 400], ["1", 400], [undefined, 400]] as const) assert.equal((await restore(revision, list.tag)).status, status, String(revision));
    assert.equal((await view()).changed, false);

    // A draft written since the owner was asked is not replaced; once they know of it, it is.
    const one = await lesson("1");
    await save("1", { ...one.lesson, text: { en: "Unpublished", fr: "Inédit" } }, one.tag);
    assert.equal((await restore(1, list.tag)).status, 409);
    assert.deepEqual((await lesson("1")).lesson.text, { en: "Unpublished", fr: "Inédit" });
    list = await versions();
    assert.equal(list.changed, true);
    const open = await view();
    const openLesson = await lesson("1");
    const twice = await Promise.all([restore(1, list.tag), restore(1, list.tag)]);
    assert.deepEqual(twice.map((r) => r.status).sort(), [200, 409], "once, even when asked twice");
    assert.deepEqual(twice.find((r) => r.status === 200)!.body, { changed: true });

    // The draft is that version, the deleted lesson included; learners see no change yet.
    let v = await view();
    assert.deepEqual([v.fields.lessons, v.removed, v.retired, v.changed], [["1", "2", "3"], [], [], true]);
    assert.deepEqual((await lesson("3")).lesson, course.lessons[2]);
    assert.equal((await app.request("/courses/lxc-learning/lessons/3")).status, 404);
    // Another tab, open since before, is told rather than writing over it.
    assert.equal((await call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...open.fields, title: { en: "Old tab", fr: "x" } }, from: open.tag })).status, 409);
    assert.equal((await save("1", { ...openLesson.lesson, text: { en: "Old tab" } }, openLesson.tag)).status, 409);

    // The lesson brought back can be edited, emptied, taken out and added again, like the others.
    const put = (lessons: string[]) => call(OWNER, M.editorSaveCourse, "PUT", base, { fields: { ...v.fields, lessons }, from: v.tag });
    let three = await lesson("3");
    for (const content of [{ id: "3", title: {}, text: {} }, three.lesson]) {
      assert.equal((await save("3", content, three.tag)).status, 200);
      three = await lesson("3");
      assert.deepEqual([three.lesson, (await view()).retired], [content, []]);
    }
    assert.equal((await put(["1", "2"])).status, 200);
    v = await view();
    assert.deepEqual([v.removed, v.retired], [["3"], []]);
    assert.equal((await put(["1", "2", "3"])).status, 200);
    assert.deepEqual((await lesson("3")).lesson, course.lessons[2]);

    assert.equal(await publish(), 200);
    list = await versions();
    assert.deepEqual([list.changed, list.versions.length, list.versions[0]!.changes!.added], [false, kept.length + 1, ["3"]]);
    assert.deepEqual((await history()).filter((r) => kept.some((k) => k._key === r._key)), kept, "no version is rewritten");
    assert.ok(!kept.some((k) => k.version === list.versions[0]!.version), "a new number");
    assert.deepEqual((await view()).fields.title, course.title, "all of it comes back");

    // Same address, same learners.
    assert.equal((await app.request("/courses/lxc-learning/lessons/3")).status, 200);
    assert.equal((await saveLessonProgress(db, "l1", "lxc-learning", "3", { opened: true })).doneAt, doneAt);
    assert.equal((await practicePool(db, "lxc-learning", ["3"], ["lxc-learning"]))!.segments.length, course.lessons[2]!.practice?.addresses.length ?? 0);
    const texts = await (await db.query(aql`FOR l IN lessons FILTER l.lesson == "3" RETURN l.current`)).all();
    assert.equal(texts.filter(Boolean).length, 1);

    // The version published already leaves no draft; one brought back can be given up.
    assert.deepEqual((await restore(list.versions[0]!.revision, list.tag)).body, { changed: false });
    assert.equal((await view()).changed, false);
    assert.equal((await restore(list.versions[1]!.revision, list.tag)).status, 200);
    list = await versions();
    assert.equal((await call(OWNER, M.editorDiscard, "POST", `${base}/discard`, { tag: list.tag })).status, 200);
    v = await view();
    assert.deepEqual([v.changed, v.fields.lessons, v.retired], [false, ["1", "2", "3"], []]);
  });

  await t.test("sentences from a recording: in the draft, published at addresses of their own, never given again", async () => {
    const own = "lxc-learning-lessons";
    const write = async (id: string, part: Partial<LessonContent>) => {
      const l = await lesson(id);
      const { sentences: _before, ...rest } = l.lesson;
      void _before;
      return save(id, { ...rest, ...part }, l.tag);
    };
    const check = async () => (await call(OWNER, M.editorCheck, "GET", `${base}/check`)).body as unknown as CourseCheckResponse;
    const publish = async () => {
      const c = await check();
      const r = await call(OWNER, M.editorPublish, "POST", `${base}/publish`, { tag: c.tag });
      assert.equal(r.status, 200, JSON.stringify([c.issues, r.body]));
    };
    const q = async <T>(x: ReturnType<typeof aql>) => (await db.query(x)).all() as Promise<T[]>;
    /** Address, language, text of what is played now. */
    const live = () => q<[number, string, string]>(aql`FOR s IN segments FILTER s.origin.corpus == ${own} AND s.current SORT s.origin.address, s.language RETURN [s.origin.address, s.language, s.text]`);
    const others = () => q(aql`FOR s IN segments FILTER s.origin.corpus != ${own} SORT s._key RETURN [s._key, s._rev]`);
    const pool = async (done: string[]) => (await practicePool(db, "lxc-learning", done, ["lxc-learning", own]))!.segments.map((k) => k.split(".").slice(0, 3).join("."));
    const a = { id: "aaa", start: 0.2, end: 0.9, text: "Rurr a ra. ", translations: { fr: "Il rugit.", en: " " } };
    const b = { id: "bbb", start: 0.9, end: 2, text: "Adarre." };
    const files = await others();

    // A draft: half written is kept, and nobody else sees any of it.
    assert.equal((await write("1", { sentences: [{ ...a, text: "" }] })).status, 200);
    assert.ok((await check()).issues.some((i) => i.severity === "error" && i.at === "lessons[0].sentences[0].text"));
    assert.equal((await write("1", { sentences: [{ ...a, start: 1.5 }] })).status, 200);
    assert.ok((await check()).issues.some((i) => i.id === "sentenceReversed"));
    for (const bad of [[{ ...a, start: "1" }], [{ ...a, more: 1 }], [{ ...a, id: "" }]]) assert.equal((await write("1", { sentences: bad as never })).status, 400);
    assert.equal((await write("1", { sentences: [a, b] })).status, 200);
    assert.deepEqual(await live(), []);
    for (const path of ["/courses/lxc-learning", "/courses/lxc-learning/lessons/1", "/corpora/plugins/lxc-learning"]) assert.doesNotMatch(await (await app.request(path)).text(), /Rurr|-lessons/);

    // The learners' view plays them before they are published, with their translation.
    const played = new Map<string, string | null>();
    const seen: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = (await call(OWNER, M.editorPreviewNext, "POST", `${base}/preview/next`, { lessons: ["1"], seen, hints: ["fr"] })).body as NextItemResponse;
      played.set(r.item.text, r.hint?.text ?? null);
      seen.push(`s:${r.item.key}`);
    }
    assert.deepEqual([played.size, played.get("Rurr a ra."), played.get("Adarre.")], [5, "Il rugit.", null]);
    assert.equal(((await call(OWNER, M.editorPreviewLesson, "GET", `${base}/preview/lessons/1`)).body as { sentences: number }).sentences, 5);

    await publish();
    assert.deepEqual(await live(), [[1, "fr", "Il rugit."], [1, "qtp", "Rurr a ra."], [2, "qtp", "Adarre."]]);
    assert.equal(((await db.collection("corpora").document(own)) as { title: string }).title, (await view()).pluginTitle);
    assert.deepEqual(await others(), files, "the imported sentences are not touched");
    assert.deepEqual((await pool(["1"])).filter((k) => k.startsWith(own)), [`${own}.qtp.1`, `${own}.qtp.2`]);
    assert.equal((await pool(["1"])).length, 5);
    assert.deepEqual((await lesson("1")).lesson.sentences, [{ ...a, text: "Rurr a ra.", translations: { fr: "Il rugit." } }, b]);
    const learner = (await (await app.request("/courses/lxc-learning/lessons/1")).json()) as { sentences: number; text: unknown };
    assert.equal(learner.sentences, 5);
    const listed = async () => ((await call(OWNER, M.editorSentences, "GET", `${base}/sentences`)).body as unknown as EditorSentencesResponse).corpora;
    assert.deepEqual((await listed()).find((c) => c.key === own)!.sentences, [{ address: 1, text: "Rurr a ra.", id: "aaa" }, { address: 2, text: "Adarre.", id: "bbb" }]);
    const edition = async (l: string) => (await db.collection("editions").document(`${own}:${l}`)) as EditionDoc;
    assert.deepEqual([(await edition("qtp")).counts, (await edition("fr")).counts], [{ translated: 2, toVerify: 0, toTranslate: 0 }, { translated: 1, toVerify: 0, toTranslate: 1 }]);

    // One taken out of the draft is no longer offered: the check would refuse it. The files' sentences all are.
    const offered = (await listed()).filter((c) => c.key !== own);
    assert.equal((await write("1", { sentences: [a] })).status, 200);
    assert.deepEqual((await listed()).find((c) => c.key === own)!.sentences.map((s) => s.address), [1]);
    assert.deepEqual((await listed()).filter((c) => c.key !== own), offered);
    assert.ok(offered.some((c) => c.sentences.length > 0));
    assert.equal((await write("1", { sentences: [a, b] })).status, 200);
    assert.deepEqual((await listed()).find((c) => c.key === own)!.sentences.map((s) => s.address), [1, 2]);

    // Two people correct them; the owner then changes words, moves a moment, takes one out, adds one.
    const ref = { corpus: own, address: 1, language: "qtp", text: "Rurr a ra." };
    const uri = `at://${OTHER}/${LEKSIS_SEGMENT_COLLECTION}/r1`;
    await ingestContribution(db, { did: OTHER, uri, cid: "c1", at: Date.now(), record: segmentRecord({ text: "Il rugit fort.", language: "fr", renders: ref, replaces: "Il rugit.", at: new Date() }) });
    const people = async () => (await q<{ versions: { text: string }[] }>(aql`FOR v IN sentenceVersions FILTER v.corpus == ${own} RETURN v`)).flatMap((v) => v.versions.map((x) => x.text)).sort();
    assert.deepEqual(await people(), ["Il rugit fort.", "Il rugit."]);
    const c = { id: "ccc", start: 1, end: 1.5, text: "Nevez." };
    await write("1", { sentences: [{ ...a, start: 0.1, text: "Rurr a ra bremañ." }, c] });
    await publish();
    assert.deepEqual((await live()).filter(([, l]) => l === "qtp"), [[1, "qtp", "Rurr a ra bremañ."], [3, "qtp", "Nevez."]], "2 is not given again");
    assert.deepEqual(await people(), ["Il rugit fort.", "Il rugit."], "what people wrote stays");
    const texts = await q<string>(aql`FOR s IN segments FILTER s.origin.corpus == ${own} AND s.language == "qtp" SORT s.text RETURN s.text`);
    assert.deepEqual(texts, ["Adarre.", "Nevez.", "Rurr a ra bremañ.", "Rurr a ra."].sort((x, y) => (x < y ? -1 : 1)), "nothing is deleted");

    // Another lesson practises one; it cannot be taken out from under it.
    await write("2", { practice: { corpus: own, addresses: [3] } });
    assert.deepEqual((await check()).issues.filter((i) => i.severity === "error"), []);
    await write("1", {});
    assert.deepEqual((await check()).issues.filter((i) => i.severity === "error").map((i) => i.id), ["unknownAddress"]);
    await write("2", { practice: course.lessons[1]!.practice });
    await publish();
    assert.deepEqual((await live()).filter(([, l]) => l === "qtp"), [[1, "qtp", "Rurr a ra bremañ."]], "somebody translated it: it stays, with its original");
    assert.deepEqual([(await edition("qtp")).counts.translated, Object.keys((await edition("qtp")).rows)], [1, ["1"]]);
    await write("2", { practice: { corpus: own, addresses: [1] } });
    assert.deepEqual((await check()).issues.filter((i) => i.severity === "error"), [], "and can be ticked");
    await write("2", { practice: course.lessons[1]!.practice });
    assert.deepEqual((await pool(["1"])).filter((k) => k.startsWith(own)), []);

    // An earlier version brings the sentence back at its address.
    const list = (await call(OWNER, M.editorVersions, "GET", `${base}/versions`)).body as CourseVersionsResponse;
    assert.equal((await call(OWNER, M.editorRestore, "POST", `${base}/restore`, { revision: list.versions[2]!.revision, tag: list.tag })).status, 200);
    await publish();
    assert.deepEqual((await live()).filter(([, l]) => l === "qtp"), [[1, "qtp", "Rurr a ra."], [2, "qtp", "Adarre."]]);

    // The files keep off that corpus, and it cannot be taken from another one.
    const named = { ...corpus!, manifest: { ...corpus!.manifest, id: own } };
    await assert.rejects(writeCorpus(db, named, { ownerDID: OWNER, now }), AddressHeld);
    await importCorpus();
    assert.equal((await live()).length >= 2, true);
    assert.ok(((await (await app.request("/corpora/plugins/lxc-learning")).json()) as { corpora: { key: string }[] }).corpora.some((x) => x.key === own));
    // Out and in again as files.
    const exported = (await call(OWNER, M.editorExport, "GET", `${base}/export`)).body as unknown as CourseContent;
    assert.deepEqual((JSON.parse(courseDirectory(exported)["course.json"]!) as CourseContent).lessons[0]!.sentences?.map((s) => s.id), ["aaa", "bbb"]);
    await db.query(aql`UPDATE ${own} WITH { fromLessons: null } IN corpora OPTIONS { keepNull: false }`);
    await write("1", { sentences: [{ ...a, text: "Dalc'het." }] });
    const refused = await call(OWNER, M.editorPublish, "POST", `${base}/publish`, { tag: (await check()).tag });
    assert.deepEqual([refused.status, (await view()).changed], [409, true]);
    await db.query(aql`UPDATE ${own} WITH { fromLessons: true } IN corpora`);
    await write("1", {});
    await publish();
  });

  await t.test("free lessons: the number their author sets, seven otherwise, for everybody, the others for the owner and accounts that added the course", async () => {
    const lessons = Array.from({ length: 9 }, (_, i) => ({ ...course.lessons[0]!, id: `${i + 1}`, title: { en: `L${i + 1}` }, text: { en: "SECRET text" }, practice: undefined, sentences: undefined }));
    assert.equal((await publishCourse(db, { ...course, plugin: "qtr-long", chapters: undefined, lessons } as CourseContent, { by: OWNER, source: "app", now })).status, "published");
    const learn = learnRoutes(db, { unlimited: true, accounts });
    const read = (as: string | null, id: number) => call(as, M.getLesson, "GET", `/courses/qtr-long/lessons/${id}`) as Promise<{ status: number; body: { why?: string; text?: unknown; lesson?: object } }>;
    const view = (await call(null, M.getLesson, "GET", "/courses/qtr-long")).body as { freeLessons: number; lessons: unknown[] };
    assert.deepEqual([view.freeLessons, view.lessons.length], [7, 9]);
    assert.equal((await read(null, 7)).status, 200);
    for (const [as, why] of [[null, "account"], [STRANGER, "add"]] as const) {
      const r = await read(as, 8);
      assert.deepEqual([r.status, r.body.why], [403, why]);
      assert.doesNotMatch(JSON.stringify(r.body), /SECRET|t-rex|"media"|"practice"/);
      assert.match(JSON.stringify(r.body), /"L8".*"duration":2\.07/);
    }
    assert.equal((await read(OWNER, 9)).status, 200);

    const { secret } = (await (await learn.request("/sessions", { method: "POST", headers: { "x-forwarded-for": "t" } })).json()) as { secret: string };
    const put = (path: string, body: unknown) => learn.request(path, { method: "PUT", headers: { "x-learner-session": secret, "content-type": "application/json", "x-forwarded-for": "t" }, body: JSON.stringify(body) });
    const added = await put("/me/courses/qtr-long", { added: true });
    assert.deepEqual([added.status, await added.json()], [403, { error: "adding a course takes an account" }]);
    await db.query(aql`FOR l IN learners FILTER l.did == null SORT l.createdAt DESC LIMIT 1 UPDATE l WITH { courses: { "qtr-long": { addedAt: ${now}, lastLesson: null, lastOpenedAt: null, lessons: {} } } } IN learners`);
    assert.equal((await put("/me/courses/qtr-long/lessons/8", { finished: true })).status, 200, "what was heard before still counts");
    assert.equal((await read(STRANGER, 8)).status, 403);
    await db.query(aql`FOR l IN learners FILTER l.courses["qtr-long"] != null UPDATE l WITH { did: ${STRANGER} } IN learners`);
    assert.equal((await read(STRANGER, 8)).status, 200);
    assert.equal((await read(OTHER, 8)).status, 403);
    assert.equal((await put("/me/courses/qtr-long", { added: false })).status, 200);
    assert.equal((await read(STRANGER, 8)).status, 403, "removed, it closes again");
    assert.equal((await put("/me/courses/qtr-long", { added: true })).status, 200, "with an account");
    // The author's own number: 0 closes them all, and one above the number of lessons opens them all.
    for (const [freeLessons, open, closed] of [[2, [1, 2], [3, 9]], [0, [], [1]], [9, [1, 9], []], [50, [9], []]] as const) {
      assert.equal((await publishCourse(db, { ...course, plugin: "qtr-long", version: `2.${freeLessons}.0`, chapters: undefined, freeLessons, lessons } as CourseContent, { by: OWNER, source: "app", now })).status, "published");
      assert.equal(((await call(null, M.getLesson, "GET", "/courses/qtr-long")).body as { freeLessons: number }).freeLessons, freeLessons);
      for (const id of open) assert.equal((await read(null, id)).status, 200, `${freeLessons}: ${id}`);
      for (const id of closed) assert.equal((await read(null, id)).status, 403, `${freeLessons}: ${id}`);
    }
    await db.query(aql`FOR l IN learners FILTER l.courses["qtr-long"] != null REMOVE l IN learners`);
  });

  await t.test("practising a course: without adding it, the finished lessons that are open to everybody, and no other", async () => {
    const [first, second] = course.lessons;
    const open = (freeLessons: number, version: string) => publishCourse(db, { ...course, plugin: "qtr-open", version, chapters: undefined, freeLessons, lessons: [first!, { ...second!, practice: { corpus: "lxc-learning", addresses: [4] } }] } as CourseContent, { by: OWNER, source: "app", now });
    assert.equal((await open(1, "1.0.0")).status, "published");
    const learn = learnRoutes(db, { unlimited: true, accounts });
    const from = { "x-forwarded-for": "o" };
    const { secret } = (await (await learn.request("/sessions", { method: "POST", headers: from })).json()) as { secret: string };
    const headers = { ...from, "x-learner-session": secret, "content-type": "application/json" };
    const finish = async (id: string) => assert.equal((await learn.request(`/me/courses/qtr-open/lessons/${id}`, { method: "PUT", headers, body: JSON.stringify({ finished: true }) })).status, 200);
    const draw = async () => {
      const r = await learn.request("/next?language=qtp&course=qtr-open", { headers });
      return [r.status, r.status === 200 ? ((await r.json()) as NextItemResponse).item.origin!.address : null] as const;
    };
    assert.deepEqual(await draw(), [403, null], "nothing finished");
    await finish("2");
    assert.deepEqual(await draw(), [403, null], "a lesson that takes an account");
    await finish("1");
    const seen = new Set<number>();
    for (let i = 0; i < 12; i++) {
      const [status, address] = await draw();
      assert.equal(status, 200);
      seen.add(address!);
    }
    assert.ok([...seen].every((a) => [1, 2, 3].includes(a)), [...seen].join());
    assert.equal((await open(0, "1.0.1")).status, "published");
    assert.deepEqual(await draw(), [403, null], "no lesson is open any more");
    await db.query(aql`FOR l IN learners FILTER l.courses["qtr-open"] != null REMOVE l IN learners`);
  });

  await t.test("starting a course: who may, which address, nobody else sees it, deleted or published", async () => {
    const START = { plugin: "qtr-first", title: " First steps ", teaches: "qtr", textLanguages: ["en", "fr"] };
    const start = (b: unknown = START, as: string | null = OWNER) => call(as, M.editorStart, "POST", "/editor", b);
    const own = async (as = OWNER) => (await call(as, M.editorOwnCourses, "GET", "/editor")).body as OwnCoursesResponse;
    const at = "/editor/qtr-first";
    const open = async (as = OWNER, path = at) => (await call(as, M.editorCourse, "GET", path)).body as CourseEditorView;
    const check = async (path = at) => (await call(OWNER, M.editorCheck, "GET", `${path}/check`)).body as CourseCheckResponse;
    const remove = (tag: string, as = OWNER, path = at) => call(as, M.editorDelete, "POST", `${path}/delete`, { tag });
    const put = async (fields: Partial<CourseFields>) => {
      const v = await open();
      return call(OWNER, M.editorSaveCourse, "PUT", at, { fields: { ...v.fields, ...fields }, from: v.tag });
    };
    const publicly = async () => Promise.all(["/corpora/plugins", "/corpora/plugins/qtr-first", "/courses/qtr-first", "/courses/qtr-first/lessons/1"].map(async (p) => (await app.request(p)).text()));
    const count = async () => (await (await db.query(aql`RETURN LENGTH(courseDrafts)`)).next()) as number;

    // Who.
    const before = await publicly();
    assert.equal((await start(START, null)).status, 401);
    assert.equal((await start(START, STRANGER)).status, 403);
    assert.deepEqual([(await own(STRANGER)).mayStart, (await own()).mayStart], [false, true]);
    hosts.delete(OTHER);
    assert.equal((await start(START, OTHER)).status, 503, "not known is not refused");
    hosts.set(OTHER, "https://pds.leksis.eu");
    // Hosted here only when our server confirms it.
    hosts.set(STRANGER, "https://pds.leksis.eu");
    assert.equal((await start(START, STRANGER)).status, 403);
    assert.equal((await own(STRANGER)).mayStart, false);
    hosts.set(STRANGER, "https://elsewhere.test");
    hosted.delete(OTHER);
    assert.deepEqual([(await start(START, OTHER)).status, (await call(OTHER, M.editorOwnCourses, "GET", "/editor")).status], [503, 503], "no answer, no right");
    hosted.set(OTHER, true);
    // What.
    for (const b of [{}, { ...START, plugin: "A b" }, { ...START, plugin: "" }, { ...START, plugin: 3 }, { ...START, title: " " }, { ...START, title: "x".repeat(301) },
      { ...START, teaches: "Breton!" }, { ...START, teaches: undefined }, { ...START, textLanguages: [] }, { ...START, textLanguages: ["en", "en"] }, { ...START, textLanguages: "en" }]) {
      assert.equal((await start(b)).status, 400, JSON.stringify(b).slice(0, 90));
    }
    for (const plugin of ["leksis", "leksis-qtr"]) assert.equal((await start({ ...START, plugin })).status, 409);
    assert.deepEqual((await start({ ...START, plugin: "lxc-learning" })).body, { error: "you already have a course at this address", own: true });
    assert.deepEqual((await start({ ...START, plugin: "lxc-learning" }, OTHER)).body, { error: "this address is taken" });
    assert.equal(await count(), 0);

    // Two accounts, then two tabs, at once: one course.
    const race = await Promise.all([start(), start(START, OTHER)]);
    assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
    if (race[0]!.status !== 201) {
      const { tag } = (await call(OTHER, M.editorCheck, "GET", `${at}/check`)).body as CourseCheckResponse;
      assert.equal((await remove(tag, OTHER)).status, 200);
      assert.equal((await start()).status, 201);
    }
    assert.deepEqual((await start()).body, { error: "you already have a course at this address", own: true });
    assert.deepEqual((await start(START, OTHER)).body, { error: "this address is taken" });

    // Nobody else learns of it.
    let v = await open();
    assert.deepEqual([v.published, v.pluginTitle, v.changed, v.fields], [null, "First steps", true, { teaches: "qtr", textLanguages: ["en", "fr"], title: { en: "First steps" }, lessons: [] }]);
    for (const [method, verb, path] of all) {
      const body = verb === "GET" ? undefined : { fields: v.fields, from: v.tag, tag: "x", revision: 1, lesson: { id: "1", title: {}, text: {} } };
      assert.equal((await call(OTHER, method, verb, path.replace("lxc-learning", "qtr-first"), body)).status, 404, `${verb} ${path}`);
    }
    assert.equal((await remove("x", OTHER)).status, 404);
    assert.deepEqual([(await own()).unpublished.map((c) => c.plugin), (await own(OTHER)).unpublished], [["qtr-first"], []]);

    // No version, no sentence, an empty course that cannot be published, one without a title either.
    assert.deepEqual(((await call(OWNER, M.editorVersions, "GET", `${at}/versions`)).body as CourseVersionsResponse).versions, []);
    assert.equal((await call(OWNER, M.editorRestore, "POST", `${at}/restore`, { revision: 1, tag: (await check()).tag })).status, 404);
    assert.deepEqual((await call(OWNER, M.editorSentences, "GET", `${at}/sentences`)).body, { language: "qtr", corpora: [] });
    assert.deepEqual(((await call(OWNER, M.editorPreview, "GET", `${at}/preview`)).body as { lessons: unknown[]; pluginTitle: string }).lessons, []);
    const publish = (tag: string) => call(OWNER, M.editorPublish, "POST", `${at}/publish`, { tag });
    let c = await check();
    assert.deepEqual(c.issues.map((i) => [i.severity, i.at, i.id]), [["error", "lessons", "lessons"]]);
    assert.equal((await publish(c.tag)).status, 422);
    assert.equal((await put({ title: { en: "" } })).status, 200);
    assert.ok((await check()).issues.some((i) => i.at === "title" && i.severity === "error"));
    assert.equal((await open()).pluginTitle, "qtr-first");
    assert.equal((await put({ title: { en: "First steps" }, lessons: ["1"] })).status, 200);
    const l = (await call(OWNER, M.editorLesson, "GET", `${at}/lessons/1`)).body as EditorLesson;
    const write = (text: string, from: string) => call(OWNER, M.editorSaveLesson, "PUT", `${at}/lessons/1`, { lesson: { id: "1", title: { en: "One" }, text: { en: text } }, from });
    const saved = (await write("Hello", l.tag)).body as { tag: string };
    assert.deepEqual(await publicly(), before, "nothing public, at any time");

    // Importers of the same name keep off, unless the plugin is the same person's.
    const named = { ...corpus!, manifest: { ...corpus!.manifest, id: "qtr-first", plugin: { ...corpus!.manifest.plugin, id: "qtr-first" } } };
    await assert.rejects(writeCorpus(db, named, { ownerDID: OTHER, now }), AddressHeld);
    assert.deepEqual(await publishCourse(db, { ...course, plugin: "qtr-first" }, { by: OTHER, source: "import", now }), { status: "kept", reason: "draft" });
    assert.deepEqual(await publicly(), before);

    // Its unpublished texts have a limit; shortening is always allowed.
    await db.query(aql`INSERT { _key: "qtr-first.big", plugin: "qtr-first", kind: "lesson", lesson: { id: "big", text: (FOR i IN 1..20 RETURN REPEAT("x", ${COURSE_LIMITS.drafts / 20})) } } INTO courseDrafts`);
    assert.equal((await write("Hello again", saved.tag)).status, 413);
    assert.equal((await write("Hi", saved.tag)).status, 200);
    await db.query(aql`REMOVE "qtr-first.big" IN courseDrafts`);

    // Deleted while never published: nothing is left, and the address is free.
    c = await check();
    assert.equal((await call(OWNER, M.editorDiscard, "POST", `${at}/discard`, { tag: c.tag })).status, 409);
    assert.equal((await remove("old")).status, 409);
    assert.equal((await remove(c.tag)).status, 200);
    assert.equal(await count(), 0);
    assert.equal((await call(OWNER, M.editorCourse, "GET", at)).status, 404);

    // How many.
    for (let i = 0; i < COURSE_LIMITS.unpublished; i++) assert.equal((await start({ ...START, plugin: `qtr-${i}` })).status, 201);
    assert.match(((await start()).body as { error: string }).error, /too many unpublished/);
    assert.equal((await remove((await check("/editor/qtr-0")).tag, OWNER, "/editor/qtr-0")).status, 200);

    // Published: the plugin appears, and the course is an ordinary one.
    assert.equal((await start()).status, 201);
    await put({ lessons: ["1"] });
    await write("Hello", l.tag);
    c = await check();
    const publishLater = async () => {
      const later = new Hono().route("/editor", editorRoutes(db, accounts, uploaders()));
      const token = await createServiceJwt({ iss: OWNER, aud: LEKSIS_SERVICE_DID, lxm: M.editorPublish, keypair: keys.get(OWNER)! } as Parameters<typeof createServiceJwt>[0]);
      return (await later.request(`${at}/publish`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ tag: c.tag }) })).status;
    };
    hosts.set(OWNER, "https://elsewhere.test");
    assert.equal(await publishLater(), 403, "no longer on the list");
    hosts.set(OWNER, "https://pds.leksis.eu");
    hosted.set(OWNER, false);
    assert.equal(await publishLater(), 403, "no longer hosted");
    hosted.delete(OWNER);
    assert.equal(await publishLater(), 503, "no answer, no right");
    hosted.set(OWNER, true);
    assert.deepEqual(await publicly(), before, "still nothing public");
    assert.deepEqual((await publish(c.tag)).body, { revision: 1, version: "1.0.0" });
    v = await open();
    assert.deepEqual([v.published?.revision, v.changed, v.pluginTitle], [1, false, "First steps"]);
    const shown = (await (await app.request("/corpora/plugins/qtr-first")).json()) as { ownerDID: string; course: unknown; corpora: unknown[] };
    assert.deepEqual([shown.ownerDID, shown.course, shown.corpora], [OWNER, { teaches: "qtr", lessons: 1 }, []]);
    assert.equal((await app.request("/courses/qtr-first/lessons/1")).status, 200);
    assert.equal((await remove((await check()).tag)).status, 409, "what was published stays");
    assert.equal((await call(OTHER, M.editorCourse, "GET", at)).status, 403);
    assert.ok(!(await own()).unpublished.some((x) => x.plugin === "qtr-first"));
    // Then it is among those published, with its learners: not its owner, a browser without an account, nor anybody else's courses.
    const listed = async (as = OWNER) => (await own(as)).published.filter((x) => x.plugin === "qtr-first");
    const asPublished = { plugin: "qtr-first", title: { en: "First steps" }, teaches: "qtr", textLanguages: ["en", "fr"], changed: false, learners: 0 };
    assert.deepEqual([await listed(), await listed(OTHER)], [[asPublished], []]);
    const courses = { "qtr-first": { addedAt: "2026-12-20T10:00:00.000Z", dismissedOn: null, lastLesson: null, lastOpenedAt: null, lessons: {} } };
    await db.query(aql`FOR l IN ${[{ _key: "own-1", did: OWNER }, { _key: "own-2", did: STRANGER }, { _key: "own-3", did: null }]} INSERT MERGE(l, { secretHash: l._key, languages: {}, courses: ${courses} }) INTO learners`);
    await put({ title: { en: "First steps", fr: "Premiers pas" } });
    assert.deepEqual(await listed(), [{ ...asPublished, title: { en: "First steps", fr: "Premiers pas" }, changed: true, learners: 1 }]);
    await db.query(aql`FOR k IN ["own-1", "own-2", "own-3"] REMOVE k IN learners`);
    await put({ title: { en: "First steps" } });
    // Its owner's sentences arrive later, under the same name.
    await writeCorpus(db, named, { ownerDID: OWNER, now });
    assert.equal((await open()).pluginTitle, "First steps");

    // A plugin of one's own that has no course may receive one, and stays public meanwhile.
    const bare = { ...corpus!, manifest: { ...corpus!.manifest, id: "qtr-corpus", plugin: { ...corpus!.manifest.plugin, id: "qtr-corpus", title: "Sentences" } } };
    await writeCorpus(db, bare, { ownerDID: OWNER, now });
    assert.equal((await start({ ...START, plugin: "qtr-corpus" }, OTHER)).status, 409);
    assert.equal((await start({ ...START, plugin: "qtr-corpus", teaches: "qtp" })).status, 201);
    const mine = (await call(OWNER, M.editorSentences, "GET", "/editor/qtr-corpus/sentences")).body as { corpora: { sentences: unknown[] }[] };
    assert.equal(mine.corpora[0]!.sentences.length, 10);
    assert.equal((await call(OTHER, M.editorCourse, "GET", "/editor/qtr-corpus")).status, 403);
    assert.equal(((await (await app.request("/corpora/plugins/qtr-corpus")).json()) as { course: unknown }).course, null);
    assert.equal((await remove((await check("/editor/qtr-corpus")).tag, OWNER, "/editor/qtr-corpus")).status, 200);
    assert.equal((await app.request("/corpora/plugins/qtr-corpus")).status, 200, "the plugin stays");
    // An address whose course is gone from the database was used all the same.
    await db.query(aql`REMOVE "qtr-first" IN courses`);
    await db.query(aql`REMOVE "qtr-first" IN plugins`);
    assert.deepEqual((await start({ ...START }, OTHER)).body, { error: "this address is taken" });
  });
});
