// Tests for the course directory, the recording check, the publication plan and the practice
// record. Pure: no database (publishCourse is verified by running the importer locally, see
// apps/api/corpora/README.md).

import assert from "node:assert/strict";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkCourse } from "@leksis/course";
import { isPracticeDate, parsePracticeRecord, practiceDate, LEKSIS_PRACTICE_COLLECTION } from "@leksis/types";
import { loadCourseDir } from "./load";
import { mediaProblem } from "./media";
import { lessonKey, planCourse } from "./publish";
import { courseRenderer } from "./renderer";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const fixture = join(root, "scripts/fixtures/courses/lxc-learning");

test("the fixture course loads, is valid, and lists what is removed", async () => {
  const { course, issues } = await loadCourseDir(fixture);
  assert.deepEqual(issues, []);
  const report = checkCourse(course, courseRenderer(), new Map([["lxc-learning", new Set([1, 2, 3, 4, 5])]]));
  assert.deepEqual(report.issues.filter((i) => i.severity === "error"), []);
  assert.deepEqual(
    report.texts.flatMap((t) => t.removed.map((r) => `${t.lesson}.${t.language} ${r.kind} ${r.name}`)).sort(),
    ["1.en attribute onclick", "1.en element script", "1.en style position"],
  );
});

test("a directory without course.json is refused", async () => {
  const { course, issues } = await loadCourseDir(join(fixture, "lessons"));
  assert.equal(course, null);
  assert.equal(issues.length, 1);
});

test("a lesson's key follows its content, not the order of its fields", async () => {
  const { course } = await loadCourseDir(fixture);
  const l = course!.lessons[0]!;
  const reordered = Object.fromEntries(Object.entries(l).reverse()) as unknown as typeof l;
  assert.equal(lessonKey("p", reordered), lessonKey("p", l));
  assert.notEqual(lessonKey("p", { ...l, text: { ...l.text, en: "other" } }), lessonKey("p", l));
  const plan = planCourse(course!, { by: "did:plc:test", source: "import", now: "2026-12-22T00:00:00.000Z" });
  assert.deepEqual(plan.revision.lessons.map((x) => x.id), ["1", "2", "3"]);
  assert.deepEqual(plan.revision.lessons.map((x) => x.key), plan.lessons.map((x) => x._key));
});

test("sentences from a recording: their shape, their moments, and what is only a warning", async () => {
  const { course } = await loadCourseDir(fixture);
  const one = { id: "a", start: 0.2, end: 0.9, text: "Rurr a ra.", translations: { fr: "Il rugit." } };
  const issues = (sentences: unknown, lesson = 0) => {
    const lessons = course!.lessons.map((l, i) => (i === lesson ? { ...l, sentences } : l));
    return checkCourse({ ...course, lessons }, courseRenderer(), new Map([["lxc-learning", new Set([1, 2, 3, 4, 5])]])).issues.filter((i) => i.id !== "noText" && i.id !== "unknownAnchor").map((i) => [i.severity, i.id]);
  };
  assert.deepEqual(issues([one, { ...one, id: "b", start: 0.9, end: 2.07, text: "Adarre." }]), []);
  for (const bad of [[], "x", [{ ...one, id: "A b" }], [{ ...one, start: "1" }], [{ ...one, end: -1 }], [{ ...one, end: Infinity }], [{ ...one, text: " " }], [{ ...one, text: "a\nb" }],
    [{ ...one, text: "x".repeat(2001) }], [{ ...one, translations: { French: "x" } }], [{ ...one, translations: { fr: "" } }], [{ ...one, adress: 3 }], Array.from({ length: 301 }, (_, i) => ({ ...one, id: `s${i}` }))]) {
    assert.equal(issues(bad)[0]?.[0], "error", JSON.stringify(bad).slice(0, 80));
  }
  assert.deepEqual(issues([{ ...one, start: 0.9, end: 0.2 }]), [["error", "sentenceReversed"]]);
  assert.deepEqual(issues([{ ...one, end: 2.5 }]), [["error", "afterEnd"]]);
  assert.deepEqual(issues([one], 1), [["error", "noRecording"]]);
  assert.deepEqual(issues([one, { ...one, start: 1, end: 2, text: "Adarre." }]), [["error", "sentenceId"]]);
  assert.deepEqual(issues([{ ...one, translations: { qtp: "x" } }]), [["error", "sentenceLanguage"]]);
  assert.deepEqual(issues([one, { ...one, id: "b", start: 0.8, end: 2, text: "rurr a ra. " }]), [["warning", "sentenceOverlap"], ["warning", "sentenceTwice"]]);
});

test("sentences in a directory are cleaned as in the app, so that both write the same text", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "leksis-course-"));
  t.after(() => rm(dir, { recursive: true }));
  await cp(fixture, dir, { recursive: true });
  const manifest = JSON.parse(await readFile(join(dir, "course.json"), "utf-8"));
  manifest.lessons[0].sentences = [{ id: "a", start: 0, end: 1, text: " De\u0301mat ", translations: { fr: "Bonjour " } }];
  await writeFile(join(dir, "course.json"), JSON.stringify(manifest));
  const { course, issues } = await loadCourseDir(dir);
  assert.deepEqual([issues, course!.lessons[0]!.sentences], [[], [{ id: "a", start: 0, end: 1, text: "D\u00e9mat", translations: { fr: "Bonjour" } }]]);
});

test("a lesson without sentences keeps the key it had before they existed", () => {
  const l = { id: "1", title: { en: "One" }, text: { en: "Text" } };
  assert.equal(lessonKey("p", l), "p.1.386eb203661df411");
  assert.notEqual(lessonKey("p", { ...l, sentences: [{ id: "a", start: 0, end: 1, text: "x" }] }), lessonKey("p", l));
});

test("a recording needs partial requests and CORS", async () => {
  const host = (status: number, headers: Record<string, string>) =>
    (async () => new Response("x", { status, headers })) as unknown as typeof fetch;
  const cors = { "access-control-allow-origin": "*" };
  assert.equal(await mediaProblem("https://e.org/a", host(206, cors)), null);
  assert.match((await mediaProblem("https://e.org/a", host(200, cors)))!, /partial/);
  assert.match((await mediaProblem("https://e.org/a", host(206, {})))!, /CORS/);
  assert.match((await mediaProblem("https://e.org/a", host(404, cors)))!, /404/);
  assert.match((await mediaProblem("https://e.org/a", (async () => { throw new Error("down"); }) as unknown as typeof fetch))!, /down/);
});

test("the practice record: reading, dates, and the lexicon's own limits", async () => {
  const ok = {
    $type: LEKSIS_PRACTICE_COLLECTION, date: "2026-12-24", rounds: 3,
    lessons: [{ plugin: "fluens", lesson: "1", listened: true }], createdAt: "2026-12-24T10:00:00.000Z",
  };
  assert.deepEqual(parsePracticeRecord(ok), ok);
  for (const bad of [null, { ...ok, date: "2026-02-30" }, { ...ok, rounds: -1 }, { ...ok, lessons: [{}] }, { ...ok, $type: "x" }]) {
    assert.equal(parsePracticeRecord(bad), null);
  }
  assert.ok(isPracticeDate(practiceDate(new Date())));
  assert.equal(practiceDate(new Date(2026, 0, 5, 23, 59)), "2026-01-05");
  const lexicon = JSON.parse(await readFile(join(root, "lexicons/eu.leksis.practice.json"), "utf-8"));
  assert.deepEqual(Object.keys(lexicon.defs.main.record.properties), Object.keys(ok).filter((k) => k !== "$type"));
});
