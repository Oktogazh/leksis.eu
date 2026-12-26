// Courses (ADR-0023): the directory format a teacher writes, the documents of the `leksis`
// database, and the one validator that the importer, the server and the editor share.
//
// A course is data, never code. Its texts are Markdown with ordinary HTML and are stored exactly
// as written: whoever shows one renders it through `@leksis/course`, which removes whatever could
// run code or restyle the app and says what it removed.

import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";
import { cleanSegmentText, SEGMENT_MAX_GRAPHEMES, segmentTextProblem } from "./contribution.js";

/** Version of the directory format; bumped on any breaking change to `course.json`. */
export const COURSE_FORMAT_VERSION = 1;

/** Text language tag → text. */
export type Localized = Record<string, string>;

/** How often a new lesson is recommended. Never a lock: every lesson is always open. */
export type CourseRhythmUnit = "day" | "week" | "free";
export const COURSE_RHYTHM_UNITS: readonly CourseRhythmUnit[] = ["day", "week", "free"];

export interface CourseRhythm {
  every: CourseRhythmUnit;
}

/** A heading in the list of lessons, over those from `before` to the next chapter. It holds nothing else. */
export interface CourseChapter {
  /** The id of its first lesson. */
  before: string;
  title: Localized;
}

/** A recording: a file the app plays in its own player. There is no embedded player. */
export interface LessonMedia {
  kind: "file";
  /** Direct https link. The host must accept partial requests and allow other sites (CORS). */
  url: string;
  /** `audio/…` or `video/…`. */
  type: string;
  /** Seconds. Timecodes and "listened in full" depend on it. */
  duration: number;
}

/** The sentences a lesson introduces: addresses of a corpus, in the language taught. */
export interface LessonPractice {
  corpus: string;
  addresses: number[];
}

/**
 * A sentence heard in a lesson's recording, with the moment it is heard. A publication puts it in the
 * corpus of the course's lessons (`lessonCorpusId`), at an address of its own, and it is practised with the lesson.
 */
export interface LessonSentence {
  /** Its name in the course, for good: its address goes by it, whatever its words or its moment become. */
  id: string;
  /** Seconds of the recording. */
  start: number;
  end: number;
  /** In the language taught, on one line. */
  text: string;
  /** Per language. */
  translations?: Localized;
}

export interface LessonContent {
  /** Never changes once published, even if the order does: links and progress depend on it. */
  id: string;
  title: Localized;
  /** Markdown per text language. In `course.json`, the path of the Markdown file instead. */
  text: Localized;
  media?: LessonMedia;
  practice?: LessonPractice;
  /** Written from the recording. Left out when there are none. */
  sentences?: LessonSentence[];
}

/** A course in memory, its texts included: what the validator judges and the editor edits. */
export interface CourseContent {
  /** The id of the plugin it belongs to, the same as in the corpus manifest. */
  plugin: string;
  version: string;
  /** The language taught, a lowercase BCP 47 tag. */
  teaches: string;
  /** The languages of the lesson texts, the main one first. */
  textLanguages: string[];
  /** Defaults to the plugin's title. */
  title?: Localized;
  /** Markdown per text language. In `course.json`, the path of the Markdown file instead. */
  description?: Localized;
  rhythm?: CourseRhythm;
  /** How many of its first lessons are open to everybody; left out, `DEFAULT_FREE_LESSONS`. The others take an account that added the course. */
  freeLessons?: number;
  /** In any order: each one's place is that of its first lesson. */
  chapters?: CourseChapter[];
  /** In course order. */
  lessons: LessonContent[];
}

/** `course.json`: a `CourseContent` whose `text` and `description` values are file paths. */
export interface CourseManifest extends CourseContent {
  formatVersion: number;
}

// ---- What rendering a text tells the validator ------------------------------------------

/** Something the sanitiser took out of a text. Never silent: importer and editor list it. */
export interface RemovedMarkup {
  kind: "element" | "attribute" | "style" | "comment";
  /** Tag, attribute or CSS property name. */
  name: string;
  /** The element an attribute or a style was on. */
  on?: string;
  /** What was there, shortened. */
  excerpt: string;
}

export type LessonLink =
  | { kind: "time"; second: number; text: string }
  | { kind: "lesson"; lesson: string; second: number | null; text: string }
  | { kind: "anchor"; id: string; found: boolean; text: string }
  | { kind: "external"; url: string; text: string };

/** One rendered text of a course, as far as validation needs it. */
export interface CourseTextAnalysis {
  /** Null for the course description. */
  lesson: string | null;
  language: string;
  links: LessonLink[];
  removed: RemovedMarkup[];
}

// ---- Validation -------------------------------------------------------------------------

export type CourseIssueCode =
  | "shape"
  | "unknown-field"
  | "duplicate"
  | "missing-text"
  | "missing-title"
  | "unknown-lesson"
  | "retired-lesson"
  | "time-without-media"
  | "time-beyond-end"
  | "unknown-anchor"
  | "unknown-corpus"
  | "unknown-address"
  | "practice-unchecked"
  | "sentence-moment"
  | "sentence-overlap";

/**
 * What the checks say, in English. The app has the same texts under `courseCheck.messages`, where they
 * are translated: change both together (its tests compare them).
 */
export const COURSE_MESSAGES = {
  object: "must be an object",
  unknownField: "unknown field",
  exactly: "must be {{value}}",
  id: "must be lowercase letters, digits and hyphens",
  version: "must look like 1.0.0",
  tag: "must be a lowercase BCP 47 tag",
  textLanguages: "must list at least one lowercase BCP 47 tag",
  languageTwice: "{{language}} is listed twice",
  notWritten: "is not written in any language yet",
  localized: 'must give a text per language, as in { "fr": "…" }',
  otherLanguage: "is not one of textLanguages",
  notText: "must be a text",
  empty: "is empty",
  tooLong: "is longer than {{max}} characters",
  every: "must be day, week or free",
  lessons: "must list 1 to {{max}} lessons",
  lessonTwice: "{{lesson}} is used by another lesson",
  freeLessons: "must be a whole number from 0 to {{max}}",
  chapters: "must list 1 to {{max}} chapters",
  chapterLesson: "{{lesson}} is not a lesson of the course",
  chapterTwice: "another chapter begins at lesson {{lesson}}",
  noTitle: "no title in {{language}}, although the text exists",
  mediaKind: "must be file: a recording is a link to a file",
  mediaUrl: "must be a direct https link",
  mediaType: "must be audio/… or video/…",
  mediaDuration: "must be the length in seconds",
  corpusId: "must be a corpus id",
  addresses: "must list 1 to {{max}} addresses, whole numbers from 1",
  addressTwice: "lists an address twice",
  noRecording: "second {{second}}: lesson {{lesson}} has no recording",
  afterEnd: "second {{second}} is after the end of lesson {{lesson}} ({{duration}} s)",
  descriptionMoment: "second {{second}}: a description has no recording",
  unknownLesson: '"{{text}}" links to lesson {{lesson}}, which does not exist',
  unknownAnchor: '"{{text}}" links to #{{anchor}}, which is not in the text',
  noText: "no text in {{language}}",
  unknownCorpus: "corpus {{corpus}} does not exist",
  unknownAddress: "corpus {{corpus}} has no {{language}} sentence at {{addresses}}",
  unchecked: "the addresses in corpus {{corpus}} were not checked",
  retired: '"{{lesson}}" was the name of a lesson deleted earlier: remove this lesson, then add it under another name',
  sentences: "must list 1 to {{max}} sentences",
  seconds: "must be a number of seconds, 0 or more",
  oneLine: "must be a single line, without control characters",
  sentenceId: "{{id}} is the name of two sentences",
  sentenceReversed: 'the sentence "{{text}}" ends before it starts',
  sentenceOverlap: 'the sentence "{{text}}" starts before "{{other}}" ends',
  sentenceTwice: 'the sentence "{{text}}" is written twice in the course (lesson {{lesson}})',
  sentenceLanguage: 'the sentence "{{text}}" has a translation in {{language}}, the language taught',
  thisLesson: "must be lesson {{lesson}}",
  courseFields: "must be the fields of a course",
} as const;
export type CourseMessageId = keyof typeof COURSE_MESSAGES;
export type CourseMessageValues = Record<string, string | number>;

export interface CourseIssue {
  /** An `error` stops publication. */
  severity: "error" | "warning";
  code: CourseIssueCode;
  /** Where: `lessons[2].media.url`, or `lesson 13 (fr)`. */
  at: string;
  /** In English. */
  message: string;
  /** The same message for another language: which one, and what fills it. Absent from an older API, and from what only the importer says. */
  id?: CourseMessageId;
  values?: CourseMessageValues;
}

export function courseIssue(
  severity: CourseIssue["severity"],
  code: CourseIssueCode,
  at: string,
  id: CourseMessageId,
  values: CourseMessageValues = {},
): CourseIssue {
  const message = COURSE_MESSAGES[id].replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name]));
  return { severity, code, at, message, id, ...(Object.keys(values).length ? { values } : {}) };
}

export const COURSE_LIMITS = {
  lessons: 1000,
  chapters: 200,
  textLanguages: 50,
  /** Addresses one lesson may introduce. */
  addresses: 1000,
  /** Sentences one lesson may take from its recording. */
  sentences: 300,
  /** Characters of one title. */
  title: 300,
  /** Characters of one Markdown text. */
  text: 200_000,
  /** Courses one account may have started and not published. */
  unpublished: 5,
  /** Courses one account may have, once it starts one in the app. */
  perOwner: 20,
  /** Characters of all the unpublished texts of one course. */
  drafts: 20_000_000,
} as const;

/** How many first lessons of a course are open to everybody when its author has not said (ADR-0039). The others take an account that added the course. */
export const DEFAULT_FREE_LESSONS = 7;
export const freeLessonsOf = (c: { freeLessons?: number | null }): number => c.freeLessons ?? DEFAULT_FREE_LESSONS;

/** Also a corpus and plugin id. Contains no dot: the database keys are joined with dots. */
export const COURSE_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** Addresses kept for the project's own plugins: nobody starts a course there. */
export const RESERVED_ID_RE = /^leksis(-|$)/;
export const LESSON_ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** The corpus holding the sentences written in the lessons of a course. The importer leaves it alone. */
export const lessonCorpusId = (plugin: string): string => `${plugin.slice(0, 56)}-lessons`;
const VERSION_RE = /^\d+\.\d+\.\d+$/;
const MEDIA_TYPE_RE = /^(audio|video)\/[a-z0-9][a-z0-9.+-]*$/;

/** True for a direct https link without credentials in it. */
export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value !== value.trim()) return false;
  try {
    const u = new URL(value);
    return u.protocol === "https:" && u.username === "" && u.password === "";
  } catch {
    return false;
  }
}

/** `#59`, `#215.5` → seconds; anything else → null. */
export function parseTimecode(href: string): number | null {
  const m = /^#(\d{1,7}(?:\.\d{1,3})?)$/.exec(href);
  return m ? Number(m[1]) : null;
}

/** `lesson:13`, `lesson:13#215.5` → the lesson and second; anything else → null. */
export function parseLessonHref(href: string): { lesson: string; second: number | null } | null {
  const m = /^lesson:([a-z0-9-]+)(#.*)?$/.exec(href);
  if (!m || !LESSON_ID_RE.test(m[1]!)) return null;
  const second = m[2] ? parseTimecode(m[2]) : null;
  return m[2] && second === null ? null : { lesson: m[1]!, second };
}

/** 59 → `0:59`, 3723.5 → `1:02:03`. */
export function formatTimecode(second: number): string {
  const s = Math.floor(second);
  const mm = Math.floor(s / 60) % 60;
  const h = Math.floor(s / 3600);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isTag = (v: unknown): v is string => typeof v === "string" && isValidLanguageTag(v) && normalizeLanguageTag(v) === v;
const has = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/**
 * Shape-check a course, or a `course.json` (`manifest: true`, which also requires
 * `formatVersion`). An empty list means the value can be read as one. A field the format does not
 * know is an error, so that a misspelt one is never ignored in silence.
 */
export function courseShapeIssues(v: unknown, { manifest = false }: { manifest?: boolean } = {}): CourseIssue[] {
  const issues: CourseIssue[] = [];
  const bad = (at: string, id: CourseMessageId, values?: CourseMessageValues, code: CourseIssueCode = "shape") =>
    issues.push(courseIssue("error", code, at, id, values));
  const fields = (o: Record<string, unknown>, at: string, known: string[]) => {
    for (const k of Object.keys(o)) if (!known.includes(k)) bad(at ? `${at}.${k}` : k, "unknownField", {}, "unknown-field");
  };
  if (!isObj(v)) {
    bad("course", "object");
    return issues;
  }
  fields(v, "", [
    ...(manifest ? ["formatVersion"] : []),
    "plugin", "version", "teaches", "textLanguages", "title", "description", "rhythm", "freeLessons", "chapters", "lessons",
  ]);
  if (manifest && v.formatVersion !== COURSE_FORMAT_VERSION) bad("formatVersion", "exactly", { value: COURSE_FORMAT_VERSION });
  if (typeof v.plugin !== "string" || !COURSE_ID_RE.test(v.plugin)) bad("plugin", "id");
  if (typeof v.version !== "string" || !VERSION_RE.test(v.version)) bad("version", "version");
  if (!isTag(v.teaches)) bad("teaches", "tag");

  const langs = v.textLanguages;
  const known = new Set<string>();
  if (!Array.isArray(langs) || langs.length === 0 || langs.length > COURSE_LIMITS.textLanguages || !langs.every(isTag)) {
    bad("textLanguages", "textLanguages");
  } else {
    for (const l of langs as string[]) {
      if (known.has(l)) bad("textLanguages", "languageTwice", { language: l }, "duplicate");
      known.add(l);
    }
  }

  const localized = (x: unknown, at: string, max: number, required: boolean): string[] => {
    if (x === undefined && !required) return [];
    if (isObj(x) && required && Object.keys(x).length === 0) {
      bad(at, "notWritten");
      return [];
    }
    if (!isObj(x)) {
      bad(at, "localized");
      return [];
    }
    for (const [tag, text] of Object.entries(x)) {
      if (!known.has(tag)) bad(`${at}.${tag}`, "otherLanguage");
      if (typeof text !== "string") bad(`${at}.${tag}`, "notText");
      else if (text.trim() === "") bad(`${at}.${tag}`, "empty", {}, "missing-text");
      else if (text.length > max) bad(`${at}.${tag}`, "tooLong", { max });
    }
    return Object.keys(x);
  };
  localized(v.title, "title", COURSE_LIMITS.title, false);
  localized(v.description, "description", COURSE_LIMITS.text, false);

  if (v.rhythm !== undefined) {
    const r = v.rhythm;
    if (!isObj(r)) bad("rhythm", "object");
    else {
      fields(r, "rhythm", ["every"]);
      if (!COURSE_RHYTHM_UNITS.includes(r.every as CourseRhythmUnit)) bad("rhythm.every", "every");
    }
  }

  if (!Array.isArray(v.lessons) || v.lessons.length === 0 || v.lessons.length > COURSE_LIMITS.lessons) {
    bad("lessons", "lessons", { max: COURSE_LIMITS.lessons });
    return issues;
  }
  const ids = new Set<string>();
  v.lessons.forEach((l: unknown, i) => {
    const at = `lessons[${i}]`;
    if (!isObj(l)) return bad(at, "object");
    fields(l, at, ["id", "title", "text", "media", "practice", "sentences"]);
    if (typeof l.id !== "string" || !LESSON_ID_RE.test(l.id)) bad(`${at}.id`, "id");
    else if (ids.has(l.id)) bad(`${at}.id`, "lessonTwice", { lesson: l.id }, "duplicate");
    else ids.add(l.id);
    const titles = localized(l.title, `${at}.title`, COURSE_LIMITS.title, true);
    for (const tag of localized(l.text, `${at}.text`, COURSE_LIMITS.text, true)) {
      if (!titles.includes(tag)) bad(`${at}.title`, "noTitle", { language: tag }, "missing-title");
    }
    if (l.media !== undefined) {
      const m = l.media;
      if (!isObj(m)) bad(`${at}.media`, "object");
      else {
        fields(m, `${at}.media`, ["kind", "url", "type", "duration"]);
        if (m.kind !== "file") bad(`${at}.media.kind`, "mediaKind");
        if (!isHttpsUrl(m.url)) bad(`${at}.media.url`, "mediaUrl");
        if (typeof m.type !== "string" || !MEDIA_TYPE_RE.test(m.type)) bad(`${at}.media.type`, "mediaType");
        if (!(typeof m.duration === "number" && Number.isFinite(m.duration) && m.duration > 0)) {
          bad(`${at}.media.duration`, "mediaDuration");
        }
      }
    }
    if (l.practice !== undefined) {
      const p = l.practice;
      if (!isObj(p)) bad(`${at}.practice`, "object");
      else {
        fields(p, `${at}.practice`, ["corpus", "addresses"]);
        if (typeof p.corpus !== "string" || !COURSE_ID_RE.test(p.corpus)) bad(`${at}.practice.corpus`, "corpusId");
        const a = p.addresses;
        if (
          !Array.isArray(a) || a.length === 0 || a.length > COURSE_LIMITS.addresses ||
          !a.every((n) => Number.isInteger(n) && n >= 1)
        ) {
          bad(`${at}.practice.addresses`, "addresses", { max: COURSE_LIMITS.addresses });
        } else if (new Set(a).size !== a.length) bad(`${at}.practice.addresses`, "addressTwice", {}, "duplicate");
      }
    }
    if (l.sentences !== undefined) {
      const all = l.sentences;
      if (!Array.isArray(all) || all.length === 0 || all.length > COURSE_LIMITS.sentences) {
        return bad(`${at}.sentences`, "sentences", { max: COURSE_LIMITS.sentences });
      }
      const line = (x: unknown, where: string) => {
        if (typeof x !== "string") return bad(where, "notText");
        const problem = segmentTextProblem(cleanSegmentText(x));
        if (problem === "empty") bad(where, "empty", {}, "missing-text");
        else if (problem === "too-long") bad(where, "tooLong", { max: SEGMENT_MAX_GRAPHEMES });
        else if (problem) bad(where, "oneLine");
      };
      all.forEach((s: unknown, j) => {
        const here = `${at}.sentences[${j}]`;
        if (!isObj(s)) return bad(here, "object");
        fields(s, here, ["id", "start", "end", "text", "translations"]);
        if (typeof s.id !== "string" || !LESSON_ID_RE.test(s.id)) bad(`${here}.id`, "id");
        for (const k of ["start", "end"] as const) {
          if (!(typeof s[k] === "number" && Number.isFinite(s[k]) && s[k] >= 0)) bad(`${here}.${k}`, "seconds");
        }
        line(s.text, `${here}.text`);
        if (s.translations === undefined) return;
        if (!isObj(s.translations)) return bad(`${here}.translations`, "localized");
        for (const [tag, text] of Object.entries(s.translations)) {
          if (!isTag(tag)) bad(`${here}.translations.${tag}`, "tag");
          line(text, `${here}.translations.${tag}`);
        }
      });
    }
  });

  if (v.freeLessons !== undefined && !(Number.isInteger(v.freeLessons) && Number(v.freeLessons) >= 0 && Number(v.freeLessons) <= COURSE_LIMITS.lessons)) {
    bad("freeLessons", "freeLessons", { max: COURSE_LIMITS.lessons });
  }
  if (v.chapters !== undefined) {
    const all = v.chapters;
    if (!Array.isArray(all) || all.length === 0 || all.length > COURSE_LIMITS.chapters) {
      bad("chapters", "chapters", { max: COURSE_LIMITS.chapters });
      return issues;
    }
    const begun = new Set<unknown>();
    all.forEach((c: unknown, i) => {
      const at = `chapters[${i}]`;
      if (!isObj(c)) return bad(at, "object");
      fields(c, at, ["before", "title"]);
      if (typeof c.before !== "string" || !ids.has(c.before)) bad(`${at}.before`, "chapterLesson", { lesson: String(c.before) }, "unknown-lesson");
      else if (begun.has(c.before)) bad(`${at}.before`, "chapterTwice", { lesson: c.before }, "duplicate");
      begun.add(c.before);
      localized(c.title, `${at}.title`, COURSE_LIMITS.title, true);
    });
  }
  return issues;
}

/**
 * Judge a well-shaped course against its rendered texts and the corpora it practises.
 * `corpora` maps a corpus id to the addresses it has in the language taught, or to null when the
 * corpus does not exist; an id absent from the map was not looked up, which is a warning.
 */
export function courseContentIssues(
  course: CourseContent,
  texts: readonly CourseTextAnalysis[],
  corpora: ReadonlyMap<string, ReadonlySet<number> | null>,
): CourseIssue[] {
  const issues: CourseIssue[] = [];
  const add = (severity: CourseIssue["severity"], code: CourseIssueCode, at: string, id: CourseMessageId, values?: CourseMessageValues) =>
    issues.push(courseIssue(severity, code, at, id, values));
  const lessons = new Map(course.lessons.map((l) => [l.id, l]));

  const checkTime = (at: string, target: LessonContent, second: number) => {
    if (!target.media) add("error", "time-without-media", at, "noRecording", { second, lesson: target.id });
    else if (second > target.media.duration) {
      add("error", "time-beyond-end", at, "afterEnd", { second, lesson: target.id, duration: target.media.duration });
    }
  };

  for (const t of texts) {
    const own = t.lesson === null ? null : lessons.get(t.lesson);
    const at = t.lesson === null ? `description (${t.language})` : `lesson ${t.lesson} (${t.language})`;
    for (const link of t.links) {
      if (link.kind === "time") {
        if (own) checkTime(at, own, link.second);
        else add("error", "time-without-media", at, "descriptionMoment", { second: link.second });
      } else if (link.kind === "lesson") {
        const target = lessons.get(link.lesson);
        if (!target) add("error", "unknown-lesson", at, "unknownLesson", { text: link.text, lesson: link.lesson });
        else if (link.second !== null) checkTime(at, target, link.second);
      } else if (link.kind === "anchor" && !link.found) {
        add("warning", "unknown-anchor", at, "unknownAnchor", { text: link.text, anchor: link.id });
      }
    }
  }

  const unchecked = new Set<string>();
  const ids = new Set<string>();
  const said = new Map<string, string>();
  for (const l of course.lessons) {
    const at = `lesson ${l.id}`;
    const inOrder = [...(l.sentences ?? [])].sort((a, b) => a.start - b.start);
    inOrder.forEach((s, i) => {
      const text = cleanSegmentText(s.text);
      if (ids.has(s.id)) add("error", "duplicate", at, "sentenceId", { id: s.id });
      ids.add(s.id);
      if (s.end <= s.start) add("error", "sentence-moment", at, "sentenceReversed", { text });
      if (!l.media) checkTime(at, l, s.start);
      else if (Math.max(s.start, s.end) > l.media.duration) checkTime(at, l, Math.max(s.start, s.end));
      const before = inOrder[i - 1];
      if (before && s.start < before.end) add("warning", "sentence-overlap", at, "sentenceOverlap", { text, other: cleanSegmentText(before.text) });
      if (s.translations && has(s.translations, course.teaches)) add("error", "shape", at, "sentenceLanguage", { text, language: course.teaches });
      const same = text.toLowerCase();
      if (!text) return;
      if (said.has(same)) add("warning", "duplicate", at, "sentenceTwice", { text, lesson: said.get(same)! });
      else said.set(same, l.id);
    });
    for (const tag of course.textLanguages) {
      if (!has(l.text, tag)) add("warning", "missing-text", at, "noText", { language: tag });
    }
    if (!l.practice) continue;
    const addresses = corpora.get(l.practice.corpus);
    if (addresses === undefined) unchecked.add(l.practice.corpus);
    else if (addresses === null) add("error", "unknown-corpus", at, "unknownCorpus", { corpus: l.practice.corpus });
    else {
      const missing = l.practice.addresses.filter((n) => !addresses.has(n));
      if (missing.length) {
        add("error", "unknown-address", at, "unknownAddress", { corpus: l.practice.corpus, language: course.teaches, addresses: missing.join(", ") });
      }
    }
  }
  for (const id of unchecked) add("warning", "practice-unchecked", "practice", "unchecked", { corpus: id });
  return issues;
}

/**
 * The directory of a course (`course.json` and its Markdown files): path → content. The reverse of
 * the importer's reading, so that a course written in the app can leave it.
 */
export function courseDirectory(c: CourseContent): Record<string, string> {
  const files: Record<string, string> = {};
  const write = (texts: Localized, path: (tag: string) => string): Localized =>
    Object.fromEntries(
      Object.entries(texts).map(([tag, text]) => {
        files[path(tag)] = text;
        return [tag, path(tag)];
      }),
    );
  const manifest: CourseManifest = {
    formatVersion: COURSE_FORMAT_VERSION,
    plugin: c.plugin,
    version: c.version,
    teaches: c.teaches,
    textLanguages: c.textLanguages,
    ...(c.title ? { title: c.title } : {}),
    ...(c.description ? { description: write(c.description, (tag) => `description.${tag}.md`) } : {}),
    ...(c.rhythm ? { rhythm: c.rhythm } : {}),
    ...(c.freeLessons === undefined ? {} : { freeLessons: c.freeLessons }),
    ...(c.chapters ? { chapters: c.chapters } : {}),
    lessons: c.lessons.map((l) => ({
      id: l.id,
      title: l.title,
      text: write(l.text, (tag) => `lessons/${l.id}.${tag}.md`),
      ...(l.media ? { media: l.media } : {}),
      ...(l.practice ? { practice: l.practice } : {}),
      ...(l.sentences ? { sentences: l.sentences } : {}),
    })),
  };
  return { "course.json": `${JSON.stringify(manifest, null, 2)}\n`, ...files };
}

// ---- Documents --------------------------------------------------------------------------

/** What published a revision: a directory import, or the editor in the app. */
export type CourseSource = "import" | "app";

/** One published state of a course. Its lessons are named by key, so a revision is small. */
export interface CourseRevision {
  plugin: string;
  /** 1, 2, 3…: counts publications, whatever `version` the author writes. */
  revision: number;
  version: string;
  teaches: string;
  textLanguages: string[];
  title: Localized | null;
  description: Localized | null;
  /** Published before chapters existed, it may still have a `reviewEvery`, which nothing reads. */
  rhythm: CourseRhythm | null;
  /** Left out when the author has not said: `DEFAULT_FREE_LESSONS`. */
  freeLessons?: number;
  /** Left out when there are none, as before they existed. */
  chapters?: CourseChapter[];
  /** In course order: the lesson's id and its `lessons` key. */
  lessons: { id: string; key: string }[];
  /** Once `app`, the database is the master copy and an import leaves the course alone. */
  source: CourseSource;
  publishedBy: string;
  publishedAt: string;
}

/** `courses` document: the published course of a plugin. */
export interface CourseDoc extends CourseRevision {
  /** The plugin id. */
  _key: string;
}

/** `courseRevisions` document: every publication, the current one included. Never rewritten. */
export interface CourseRevisionDoc extends CourseRevision {
  /** `{plugin}.{revision}` */
  _key: string;
}

/** `lessons` document. Versioned: a superseded text keeps `current: false`. */
export interface LessonDoc {
  /** `{plugin}.{lesson}.{sha256(content) first 16 hex}`: content-addressed. */
  _key: string;
  plugin: string;
  lesson: string;
  title: Localized;
  /** Markdown as written. Render it through `@leksis/course`, never directly. */
  text: Localized;
  media: LessonMedia | null;
  practice: LessonPractice | null;
  /** Left out when there are none, as before they existed. */
  sentences?: LessonSentence[];
  /** Where the publication put `sentences`. */
  recorded?: LessonPractice;
  current: boolean;
  createdAt: string;
}

/**
 * `courseDrafts` document: unpublished work, in a collection of its own that no public route
 * reads. A draft may be incomplete; it is validated when published. One document for the course
 * (its fields and lesson order) and one per lesson being edited, so that saving stays small.
 */
export type CourseDraftDoc = {
  plugin: string;
  /** The published revision the draft started from, 0 for a new course. */
  baseRevision: number;
  updatedBy: string;
  updatedAt: string;
} & (
  | {
      /** `{plugin}` */
      _key: string;
      kind: "course";
      course: Partial<Omit<CourseContent, "plugin" | "lessons">>;
      /** Lesson ids in order. */
      lessons: string[];
      /** Of a course never published: who started it. It has no plugin yet to say so. */
      owner?: string;
    }
  | {
      /** `{plugin}.{lesson}` */
      _key: string;
      kind: "lesson";
      lesson: Partial<LessonContent> & { id: string };
      /** Deleted by an earlier publication and brought back with a version: the same lesson, not a new one of its name. */
      restored?: true;
    }
);

// ---- Reading a course -------------------------------------------------------------------

/** One lesson in a course's list: no text, no link to its recording. */
export interface LessonSummary {
  id: string;
  title: Localized;
  /** Seconds of its recording; null when it has none. */
  duration: number | null;
  /** How many sentences it introduces. */
  sentences: number;
}

/** GET /courses/:plugin: the published course. */
export interface CourseView {
  plugin: string;
  /** Falls back to `pluginTitle`. */
  title: Localized | null;
  pluginTitle: string;
  /** Markdown as written. Render it through `@leksis/course`, never directly. */
  description: Localized | null;
  teaches: string;
  textLanguages: string[];
  rhythm: CourseRhythm | null;
  /** Null when there are none; absent from an older API. */
  chapters?: CourseChapter[] | null;
  version: string;
  revision: number;
  /** How many of its first lessons are open to everybody. Absent from an older API: all of them. */
  freeLessons?: number;
  /** In course order. */
  lessons: LessonSummary[];
}

/** GET /courses/:plugin/lessons/:lesson: one published lesson, with what its page shows around it. */
export interface LessonView {
  id: string;
  title: Localized;
  /** Markdown as written. Render it through `@leksis/course`, never directly. */
  text: Localized;
  media: LessonMedia | null;
  practice: LessonPractice | null;
  /** How many sentences are practised with it, those of its recording included. Absent from an older API. */
  sentences?: number;
  /** 1 for the first lesson. */
  position: number;
  previous: LessonSummary | null;
  next: LessonSummary | null;
  course: Pick<CourseView, "plugin" | "title" | "pluginTitle" | "teaches" | "textLanguages" | "rhythm"> & { lessons: number };
}

/** 403 to a lesson that takes an account, or the course added: what its page shows of it all the same. */
export interface ClosedLesson {
  error: string;
  /** `account`: nobody known asks; `add`: this account has not added the course. */
  why: "account" | "add";
  lesson: Omit<LessonView, "text" | "media" | "practice" | "sentences"> & { duration: number | null };
}
