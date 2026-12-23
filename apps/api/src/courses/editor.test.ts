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
import { ACCOUNT_METHODS, courseDirectory, LEKSIS_SERVICE_DID, type AccountMethod, type CourseContent, type CourseDoc, type CourseEditorView, type EditorLesson, type LessonContent, type NextItemResponse, type RefusedContent } from "@leksis/types";
import { aql, Database } from "arangojs";
import { Hono } from "hono";
import { AccountVerifier } from "../account/verify";
import { loadCorpusDir } from "../corpus/format";
import { writeCorpus } from "../corpus/import";
import { corpusRoutes } from "../corpus/routes";
import { ensureLearningCollections } from "../learning/schema";
import { editorRoutes } from "./editor";
import { loadCourseDir } from "./load";
import { planCourse, publishCourse } from "./publish";
import { courseRoutes } from "./routes";
import { ensureCourseCollections } from "./schema";
import { assembleCourse, contentTag, currentFields, draftFieldsIssues, draftLessonIssues, hasChanges, publishedFields, publishedLesson, removedLessons, retiredLessons, type CourseState } from "./working-copy";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "../../../../scripts/fixtures");
const { course } = (await loadCourseDir(join(fixtures, "courses/lxc-learning"))) as { course: CourseContent };
const OWNER = "did:plc:aaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER = "did:plc:bbbbbbbbbbbbbbbbbbbbbbbb";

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
  const importCorpus = () => writeCorpus(db, corpus!, { ownerDID: OWNER, certified: true, now });
  const importCourse = (c = course) => publishCourse(db, c, { by: OWNER, source: "import", now });
  await importCorpus();
  assert.equal((await importCourse()).status, "published");

  const keys = new Map([[OWNER, await Secp256k1Keypair.create()], [OTHER, await Secp256k1Keypair.create()]]);
  const accounts = new AccountVerifier({ resolveAtprotoKey: async (did) => keys.get(did)!.did() });
  const app = new Hono();
  app.route("/editor", editorRoutes(db, accounts));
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
  ] as const;

  const view = async () => (await call(OWNER, M.editorCourse, "GET", base)).body as CourseEditorView;
  const lesson = async (id: string) => (await call(OWNER, M.editorLesson, "GET", `${base}/lessons/${id}`)).body as EditorLesson;
  const save = (id: string, content: LessonContent, from: string) => call(OWNER, M.editorSaveLesson, "PUT", `${base}/lessons/${id}`, { lesson: content, from });

  await t.test("nobody but the owner, on any route", async () => {
    const v = await view();
    const l = await lesson("1");
    for (const [method, verb, path] of all) {
      const body = verb === "GET" ? undefined : { fields: v.fields, lesson: { ...l.lesson, text: { en: "stolen" } }, from: path === base ? v.tag : l.tag, tag: "x" };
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
      const { item, learner, lately } = r.body as NextItemResponse;
      assert.ok([6, 7].includes(item.origin!.address));
      assert.deepEqual([learner.rating.r, learner.plays, lately], [300, 0, []]);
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
    assert.equal(after.published.source, "app");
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
});
