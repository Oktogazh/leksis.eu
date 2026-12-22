// Import a course directory into the `leksis` database (ADR-0023).
//
//   npm run import-course -- <course-dir> --uploader <handle|did> [--dry-run]
//                            [--corpus <corpus-dir>]… [--skip-media]
//
// <course-dir> holds course.json and the Markdown files it names. The whole course is checked
// before anything is written, and every element the sanitiser would remove from a text is listed.
// --dry-run stops there, without connecting to the database; name the directories of the corpora
// the lessons practise with --corpus, so that their addresses are checked too.
// --skip-media does not contact the hosts of the recordings (for the deploy, which must not fail
// because a file host is down).
//
// A course edited in the app, or with a draft there, is never overwritten: the import says so and
// ends normally. Requires ARANGO_URL / ARANGO_DB / ARANGO_USER / ARANGO_PASSWORD, as db:init does.

import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { checkCourse } from "@leksis/course";
import { Database } from "arangojs";
import { loadCorpusDir, validateCorpus } from "../corpus/format";
import { ensureCorpusCollections } from "../corpus/schema";
import { allowedBecause, parseAllowList, resolveUploader } from "../corpus/uploaders";
import { loadCourseDir } from "../courses/load";
import { mediaProblems } from "../courses/media";
import { practiceCorpora, publishCourse } from "../courses/publish";
import { courseRenderer } from "../courses/renderer";
import { ensureCourseCollections } from "../courses/schema";

/** Hosts written to without --allow-remote: this machine, or the compose stack's internal service. */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "arangodb"]);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    uploader: { type: "string" },
    corpus: { type: "string", multiple: true, default: [] },
    "dry-run": { type: "boolean", default: false },
    "skip-media": { type: "boolean", default: false },
    "allow-remote": { type: "boolean", default: false },
  },
});

function fail(msg: string): never {
  console.error(msg);
  process.exit(1);
}

const dir = positionals[0]
  ? resolve(positionals[0])
  : fail("usage: import-course <course-dir> --uploader <handle|did> [--dry-run] [--corpus dir]… [--skip-media]");
if (!values.uploader && !values["dry-run"]) fail("--uploader <handle|did> is required: only allow-listed accounts may upload courses");

// 1. Load.
const loaded = await loadCourseDir(dir);
if (!loaded.course) fail(`cannot load ${dir}:\n  ${loaded.issues.map((i) => `${i.at}: ${i.message}`).join("\n  ")}`);
const course = loaded.course;

// 2. The corpora the lessons practise: from directories, or from the database when writing.
let db: Database | null = null;
let corpora = new Map<string, Set<number> | null>();
if (!values["dry-run"]) {
  const url = process.env.ARANGO_URL ?? "http://127.0.0.1:8529";
  const dbName = process.env.ARANGO_DB ?? "leksis";
  if (!LOCAL_HOSTS.has(new URL(url).hostname) && !values["allow-remote"]) {
    fail(`refusing to write to ${url}: not a local database (pass --allow-remote)`);
  }
  console.log(`database: ${url}, "${dbName}"`);
  db = new Database({
    url,
    databaseName: dbName,
    auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" },
  });
  await ensureCorpusCollections(db);
  await ensureCourseCollections(db);
  corpora = await practiceCorpora(db, course);
}
for (const d of values.corpus) {
  const r = await loadCorpusDir(resolve(d));
  if (!r.corpus || r.errors.length) fail(`cannot load corpus ${d}:\n  ${r.errors.join("\n  ")}`);
  const errors = validateCorpus(r.corpus).errors;
  if (errors.length) fail(`corpus ${d} is not valid:\n  ${errors.slice(0, 30).join("\n  ")}`);
  const id = r.corpus.manifest.id;
  // What the database holds is what learners will be served, so it wins.
  if (!db) corpora.set(id, new Set((r.corpus.lines.get(course.teaches) ?? []).map((l) => l.address)));
}

// 3. Check everything, and say everything.
const report = checkCourse(course, courseRenderer(), corpora);
const removed = report.texts.flatMap((t) =>
  t.removed.map((r) => {
    const where = t.lesson === null ? `description (${t.language})` : `lesson ${t.lesson} (${t.language})`;
    return `${where}: ${r.kind} ${r.name}${r.on ? ` on <${r.on}>` : ""}: ${r.excerpt}`;
  }),
);
console.log(`removed when shown: ${removed.length || "nothing"}`);
for (const r of removed) console.log(`  ${r}`);
for (const i of report.issues) if (i.severity === "warning") console.warn(`warning: ${i.at}: ${i.message}`);
const errors = report.issues.filter((i) => i.severity === "error").map((i) => `${i.at}: ${i.message}`);
const withMedia = course.lessons.filter((l) => l.media).length;
if (values["skip-media"]) console.log(`recordings: ${withMedia}, not contacted (--skip-media)`);
else {
  const problems = await mediaProblems(course);
  console.log(`recordings: ${withMedia}, of which ${problems.length} cannot be used`);
  errors.push(...problems);
}
if (errors.length) fail(`${errors.length} errors, nothing written:\n  ${errors.join("\n  ")}`);
console.log(`valid: ${course.plugin} v${course.version}, ${course.lessons.length} lessons, texts in ${course.textLanguages.join(", ")}`);

// 4. The uploader: resolved, verified, and on the allow-list.
let by: string | null = null;
if (values.uploader) {
  const identity = await resolveUploader(values.uploader).catch((e: Error) => fail(`uploader: ${e.message}`));
  const because = allowedBecause(identity, parseAllowList());
  if (!because) fail(`uploader ${values.uploader} (${identity.did}, PDS ${identity.pds}) is not on the allow-list`);
  console.log(`uploader ${identity.handle ?? identity.did} (${identity.did}) allowed: ${because}`);
  by = identity.did;
}
if (!db || !by) {
  console.log("dry run: nothing written");
  process.exit(0);
}

// 5. Publish.
const result = await publishCourse(db, course, { by, source: "import", now: new Date().toISOString() });
if (result.status === "refused") fail(`refused: ${result.reason}`);
if (result.status === "kept") {
  const why = result.reason === "draft" ? "it has an unpublished draft in the app" : "it was edited in the app, which holds the master copy";
  console.log(`left untouched: ${course.plugin}: ${why}`);
} else if (result.status === "changed") fail("the course changed meanwhile, nothing written: run the import again");
else if (result.status === "unchanged") console.log(`unchanged: revision ${result.revision} is already this course`);
else {
  console.log(`published revision ${result.revision}: ${result.lessonsCreated} lessons created, ${result.lessonsArchived} archived`);
  if (result.removedLessons.length) {
    console.warn(`warning: no longer in the course (links and progress may depend on them): ${result.removedLessons.join(", ")}`);
  }
}
process.exit(0);
