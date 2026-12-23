// Read a course directory (ADR-0023): `course.json` plus the Markdown files it names. The result
// is a `CourseContent`, the same shape the editor works on; judging it is `checkCourse`.

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { courseShapeIssues, type CourseContent, type CourseIssue, type CourseManifest, type Localized } from "@leksis/types";
import { cleanSentences } from "./working-copy";

/** A relative .md path that stays inside the directory. */
const MD_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9._-]*\/)*[A-Za-z0-9_-][A-Za-z0-9._-]*\.md$/;

export async function loadCourseDir(dir: string): Promise<{ course: CourseContent | null; issues: CourseIssue[] }> {
  const issues: CourseIssue[] = [];
  const bad = (at: string, message: string, code: CourseIssue["code"] = "shape") =>
    issues.push({ severity: "error", code, at, message });
  let raw: unknown;
  try {
    raw = JSON.parse(await readFile(join(dir, "course.json"), "utf-8"));
  } catch (err) {
    bad("course.json", (err as Error).message);
    return { course: null, issues };
  }
  issues.push(...courseShapeIssues(raw, { manifest: true }));
  if (issues.length) return { course: null, issues };

  const { formatVersion: _formatVersion, ...manifest } = raw as CourseManifest;
  void _formatVersion;
  const read = async (files: Localized, at: string): Promise<Localized> => {
    const out: Localized = {};
    for (const [tag, file] of Object.entries(files)) {
      if (!MD_PATH.test(file)) {
        bad(`${at}.${tag}`, `"${file}" must be the path of a .md file in the directory`);
        continue;
      }
      try {
        out[tag] = (await readFile(join(dir, file), "utf-8")).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
      } catch (err) {
        bad(`${at}.${tag}`, (err as Error).message, "missing-text");
      }
    }
    return out;
  };
  const course: CourseContent = { ...manifest, lessons: [] };
  if (manifest.description) course.description = await read(manifest.description, "description");
  for (const [i, l] of manifest.lessons.entries()) {
    course.lessons.push({ ...l, ...(l.sentences && { sentences: cleanSentences(l.sentences) }), text: await read(l.text, `lessons[${i}].text`) });
  }
  return issues.length ? { course: null, issues } : { course, issues };
}
