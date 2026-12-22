// Tests for the course directory, the recording check, the publication plan and the practice
// record. Pure: no database (publishCourse is verified by running the importer locally, see
// apps/api/corpora/README.md).

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
