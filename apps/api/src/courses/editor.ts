// `/editor/*` (ADR-0025): the only routes that read or write `courseDrafts`. Every one of them
// verifies the account, then compares it with the plugin's owner, before anything else is read. Of a
// course started here and never published, the draft names the owner, and nobody else learns of it.

import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { aql, type Database } from "arangojs";
import { checkCourse } from "@leksis/course";
import {
  ACCOUNT_METHODS,
  COURSE_ID_RE,
  LESSON_ID_RE,
  RESERVED_ID_RE,
  courseIssue,
  COURSE_LIMITS,
  LEARNER_SESSION_HEADER,
  LEARNING_SETTINGS,
  type AccountMethod,
  type CourseCheckResponse,
  type CourseContent,
  type CourseDraftDoc,
  type CourseEditorView,
  type CourseFields,
  type CourseIssue,
  type CourseLearnersResponse,
  type CoursePublishResponse,
  type CourseRevisionDoc,
  type CourseVersionsResponse,
  type EditorLesson,
  type EditorSentencesResponse,
  type FieldsConflict,
  type LessonConflict,
  type LessonContent,
  type OwnCoursesResponse,
  type PreviewExerciseRequest,
  type RefusedContent,
  type RestoreVersionRequest,
  type RestoreVersionResponse,
  type SaveFieldsRequest,
  type SaveLessonRequest,
  type SaveResponse,
  type StartCourseRequest,
  type StartCourseResponse,
  type StartRefused,
  type WorkingCopyRequest,
} from "@leksis/types";
import { AccountError, type AccountVerifier } from "../account/verify";
import { Uploaders } from "../corpus/uploaders";
import { clientIp, languageParam, Limiter } from "../learning/routes";
import { LearnError, LearningService } from "../learning/service";
import { practiceCorpora, publishCourse, titleFor } from "./publish";
import { lessonCorpusAddresses } from "./sentences";
import { countLearners, courseLearners } from "./learners";
import { lessonView } from "./read";
import { courseRenderer } from "./renderer";
import {
  assembleCourse,
  contentTag,
  currentFields,
  currentLesson,
  draftFieldsIssues,
  draftLessonIssues,
  draftsOf,
  hasChanges,
  neverPublished,
  previewCourse,
  publishedFields,
  publishedLesson,
  removedLessons,
  retiredLessons,
  versionChanges,
  type CourseState,
} from "./working-copy";
import { logError } from "../log";

/** Every text of the longest lesson allowed, in a few languages. */
const MAX_BODY = 4 * 1024 * 1024;

export class EditorError extends Error {
  constructor(
    public status: 400 | 403 | 404 | 409 | 413 | 422 | 503,
    message: string,
    /** Sent with the message. */
    public data: object = {},
  ) {
    super(message);
  }
}

type Query = <T>(q: ReturnType<typeof aql>) => Promise<T[]>;
type Draft = CourseDraftDoc & { _rev: string };
/** `named`: the plugin exists, and has a title of its own. */
type State = Omit<CourseState, "drafts"> & { drafts: Draft[]; named: boolean; pluginTitle: string; corpora: string[] };

const direct = (db: Database): Query => async <T>(q: ReturnType<typeof aql>) => (await db.query(q)).all() as Promise<T[]>;

/** The course and its drafts, for its owner. `lesson`: only that lesson's text. */
async function readState(query: Query, plugin: string, did: string, lesson: string | null = null): Promise<State> {
  const [of] = await query<{ owner: string | null; course: boolean; starter: string | null }>(aql`
    RETURN { owner: DOCUMENT("plugins", ${plugin}).ownerDID, course: DOCUMENT("courses", ${plugin}) != null, starter: DOCUMENT("courseDrafts", ${plugin}).owner }`);
  const { owner, course, starter } = of!;
  if (course || starter !== did || (owner !== null && owner !== did)) {
    if (owner === null) throw new EditorError(404, "plugin not found");
    if (owner !== did) throw new EditorError(403, "only the owner of this plugin can edit it");
    if (!course) throw new EditorError(404, "this plugin has no course");
  }
  const [found] = await query<Omit<State, "course" | "pluginTitle"> & { course: State["course"] | null; pluginTitle: string | null }>(aql`
    LET c = DOCUMENT("courses", ${plugin})
    LET p = DOCUMENT("plugins", ${plugin})
    RETURN {
      course: c,
      named: p != null,
      pluginTitle: p.title,
      corpora: p.corpora || [],
      lessons: (FOR ref IN c.lessons || [] FILTER ${lesson} == null OR ref.id == ${lesson}
        LET l = DOCUMENT("lessons", ref.key) FILTER l != null RETURN l),
      used: (FOR l IN lessons FILTER l.plugin == ${plugin} RETURN DISTINCT l.lesson),
      drafts: (FOR d IN courseDrafts FILTER d.plugin == ${plugin}
        FILTER ${lesson} == null OR d.kind == "course" OR d.restored == true OR d.lesson.id == ${lesson} SORT d._key RETURN d)
    }`);
  const state = { ...found!, course: found!.course ?? neverPublished(plugin, did) };
  return { ...state, pluginTitle: state.pluginTitle ?? (titleFor(currentFields(state)) || plugin) };
}

/** One change of the drafts at a time, and none while a publication runs. */
async function change<T>(db: Database, f: (query: Query) => Promise<T>, exclusive = ["courseDrafts"]): Promise<T> {
  const read = ["plugins", "courses", "lessons", "courseRevisions"].filter((c) => !exclusive.includes(c));
  const trx = await db.beginTransaction({ exclusive, read });
  try {
    const result = await f(async <R>(q: ReturnType<typeof aql>) => {
      const cursor = await trx.step(() => db.query(q));
      return trx.step(() => cursor.all()) as Promise<R[]>;
    });
    await trx.commit();
    return result;
  } catch (err) {
    await trx.abort().catch(() => undefined);
    throw err;
  }
}

const refuse = (issues: CourseIssue[]) => {
  const first = issues.slice(0, 3);
  if (first.length) throw new EditorError(400, first.map((i) => `${i.at}: ${i.message}`).join("; "), { issues: first } satisfies RefusedContent);
};

const retired = (id: string) => courseIssue("error", "retired-lesson", `lesson ${id}`, "retired", { lesson: id });

const same = (a: unknown, b: unknown) => contentTag(a) === contentTag(b);

/** Keep a draft, or drop it when it says what is already published. */
async function writeDraft(query: Query, doc: CourseDraftDoc, asPublished: boolean): Promise<void> {
  if (asPublished) return void (await query(aql`FOR d IN courseDrafts FILTER d._key == ${doc._key} REMOVE d IN courseDrafts`));
  // So that one course cannot fill the database. A text made shorter is always taken.
  const [size] = await query<{ before: number; others: number }>(aql`
    LET sizes = (FOR d IN courseDrafts FILTER d.plugin == ${doc.plugin} RETURN { own: d._key == ${doc._key}, n: LENGTH(JSON_STRINGIFY(d.lesson || d.course)) })
    RETURN { before: SUM(sizes[* FILTER CURRENT.own].n), others: SUM(sizes[* FILTER !CURRENT.own].n) }`);
  const now = JSON.stringify(doc.kind === "lesson" ? doc.lesson : doc.course).length;
  if (now > size!.before && now + size!.others > COURSE_LIMITS.drafts) throw new EditorError(413, "the unpublished texts of this course are too long");
  await query(aql`UPSERT { _key: ${doc._key} } INSERT ${doc} REPLACE ${doc} IN courseDrafts`);
}

export async function saveFields(db: Database, plugin: string, did: string, { fields, from }: SaveFieldsRequest): Promise<SaveResponse> {
  refuse(draftFieldsIssues(fields));
  return change(db, async (query) => {
    const s = await readState(query, plugin, did, "");
    const now = currentFields(s);
    const tag = contentTag(fields);
    // Already there: a save whose answer was lost, or two tabs that agree.
    if (tag === contentTag(now)) return { tag };
    if (contentTag(now) !== from) {
      throw new EditorError(409, "the course was changed elsewhere", { current: { fields: now, tag: contentTag(now) } } satisfies Omit<FieldsConflict, "error">);
    }
    const { lessons, ...course } = fields;
    const [before, gone] = [new Set(now.lessons), new Set(retiredLessons(s))];
    const taken = lessons.find((id) => gone.has(id) && !before.has(id));
    if (taken !== undefined) {
      const issue = retired(taken);
      throw new EditorError(400, issue.message, { issues: [issue] } satisfies RefusedContent);
    }
    const doc: CourseDraftDoc = {
      _key: plugin, plugin, kind: "course", course, lessons, ...(s.course.revision === 0 ? { owner: did } : {}),
      baseRevision: s.course.revision, updatedBy: did, updatedAt: new Date().toISOString(),
    };
    await writeDraft(query, doc, same(fields, publishedFields(s.course)));
    return { tag };
  });
}

export async function saveLesson(db: Database, plugin: string, id: string, did: string, { lesson, from }: SaveLessonRequest): Promise<SaveResponse> {
  refuse(draftLessonIssues(id, lesson));
  return change(db, async (query) => {
    const s = await readState(query, plugin, did, id);
    const now = currentLesson(s, id);
    const tag = contentTag(lesson);
    if (tag === contentTag(now)) return { tag };
    if (contentTag(now) !== from) {
      throw new EditorError(409, "the lesson was changed elsewhere", { current: { lesson: now, tag: contentTag(now) } } satisfies Omit<LessonConflict, "error">);
    }
    if (!currentFields(s).lessons.includes(id)) throw new EditorError(404, "this lesson is no longer in the course");
    const back = s.drafts.some((d) => d.kind === "lesson" && d.lesson.id === id && d.restored);
    const doc: CourseDraftDoc = {
      _key: `${plugin}.${id}`, plugin, kind: "lesson", lesson, ...(back ? { restored: true } : {}),
      baseRevision: s.course.revision, updatedBy: did, updatedAt: new Date().toISOString(),
    };
    await writeDraft(query, doc, !back && same(lesson, publishedLesson(s, id)));
    return { tag };
  });
}

async function judge(db: Database, s: State): Promise<{ course: CourseContent; check: CourseCheckResponse }> {
  const course = assembleCourse(s);
  const report = checkCourse(course, courseRenderer(), await practiceCorpora(db, course));
  const kept = new Set(course.lessons.map((l) => l.id));
  // One added before `saveFields` refused it.
  const taken = retiredLessons(s).filter((id) => kept.has(id)).map(retired);
  // The first publication names the plugin.
  if (!s.named && !titleFor(course)) taken.push(courseIssue("error", "missing-title", "title", "notWritten"));
  return {
    course,
    check: {
      tag: contentTag(course),
      changed: hasChanges(s),
      issues: [...taken, ...report.issues],
      removed: report.texts.flatMap((t) => (t.removed.length ? [{ lesson: t.lesson, language: t.language, items: t.removed }] : [])),
      withdrawn: s.course.lessons.map((l) => l.id).filter((id) => !kept.has(id)),
    },
  };
}

export async function publishWorkingCopy(db: Database, plugin: string, did: string, tag: string): Promise<CoursePublishResponse> {
  const changed = () => new EditorError(409, "the course changed since it was checked");
  const s = await readState(direct(db), plugin, did);
  const { course, check } = await judge(db, s);
  if (check.tag !== tag) throw changed();
  if (!check.changed) throw new EditorError(409, "nothing to publish");
  if (check.issues.some((i) => i.severity === "error")) throw new EditorError(422, "the course has errors", { check });
  const result = await publishCourse(db, course, {
    by: did,
    source: "app",
    now: new Date().toISOString(),
    editing: { revision: s.course.revision, drafts: s.drafts.map(({ _key, _rev }) => ({ _key, _rev })) },
  });
  if (result.status === "changed") throw changed();
  if (result.status !== "published") throw new EditorError(409, "reason" in result ? result.reason : "nothing to publish");
  return { revision: result.revision, version: course.version };
}

/** Give up every draft. `whole`: of a course never published, which goes with them; its address is then free. */
async function discard(db: Database, plugin: string, did: string, tag: string, whole: boolean): Promise<void> {
  await change(db, async (query) => {
    const s = await readState(query, plugin, did);
    if ((s.course.revision === 0) !== whole) throw new EditorError(409, whole ? "a published course cannot be deleted" : "this course was never published");
    if (contentTag(assembleCourse(s)) !== tag) throw new EditorError(409, "the course changed since it was checked");
    await query(aql`FOR d IN courseDrafts FILTER d.plugin == ${plugin} REMOVE d IN courseDrafts`);
  });
}

/** What an account started and never published. */
async function unpublished(db: Database, did: string): Promise<OwnCoursesResponse["unpublished"]> {
  return direct(db)(aql`
    FOR d IN courseDrafts FILTER d.owner == ${did} SORT d.updatedAt DESC
      RETURN { plugin: d.plugin, title: d.course.title || {}, teaches: d.course.teaches, textLanguages: d.course.textLanguages }`);
}

/** Those it published. `session`: as for `learners`. */
async function publishedCourses(db: Database, did: string, session: string | undefined): Promise<OwnCoursesResponse["published"]> {
  const plugins = await direct(db)<string>(aql`
    FOR p IN plugins FILTER p.ownerDID == ${did} AND DOCUMENT("courses", p._key) != null SORT p._key RETURN p._key`);
  const learners = await countLearners(db, plugins, { owner: did, session });
  return Promise.all(plugins.map(async (plugin) => {
    const s = await readState(direct(db), plugin, did);
    const { title, textLanguages } = currentFields(s);
    const { teaches } = s.course;
    return {
      plugin, title: title && Object.keys(title).length ? title : { [textLanguages[0]!]: s.pluginTitle }, teaches, textLanguages, changed: hasChanges(s),
      learners: learners.get(plugin) ?? 0,
    };
  }));
}

/**
 * A new course: an empty draft at an address nobody else can then take. No plugin is written before
 * the first publication, so no public route can show it. Whether the account may is asked before.
 */
export async function startCourse(db: Database, did: string, b: Partial<StartCourseRequest>): Promise<StartCourseResponse> {
  const { plugin, title, teaches, textLanguages } = b;
  if (typeof plugin !== "string" || !COURSE_ID_RE.test(plugin)) throw new EditorError(400, "invalid plugin key");
  const main: unknown = Array.isArray(textLanguages) ? textLanguages[0] : undefined;
  if (typeof title !== "string" || !title.trim() || typeof main !== "string") throw new EditorError(400, "a course needs a title and a language for its texts");
  const course = { teaches, textLanguages, title: { [main]: title.trim() } } as Omit<CourseFields, "lessons">;
  refuse(draftFieldsIssues({ ...course, lessons: [] }));
  // `plugins` too: an import must not create it meanwhile.
  return change(db, async (query) => {
    const [at] = await query<{ owner: string | null; course: boolean; starter: string | null; used: boolean; corpusOwner: string | null; unpublished: number; published: number }>(aql`
      RETURN {
        owner: DOCUMENT("plugins", ${plugin}).ownerDID,
        course: DOCUMENT("courses", ${plugin}) != null,
        starter: DOCUMENT("courseDrafts", ${plugin}).owner,
        used: LENGTH(FOR d IN courseDrafts FILTER d.plugin == ${plugin} LIMIT 1 RETURN 1) > 0
          OR LENGTH(FOR l IN lessons FILTER l.plugin == ${plugin} LIMIT 1 RETURN 1) > 0
          OR LENGTH(FOR r IN courseRevisions FILTER r.plugin == ${plugin} LIMIT 1 RETURN 1) > 0,
        corpusOwner: FIRST(FOR p IN plugins FILTER ${plugin} IN p.corpora RETURN p.ownerDID),
        unpublished: LENGTH(FOR d IN courseDrafts FILTER d.owner == ${did} RETURN 1),
        published: LENGTH(FOR p IN plugins FILTER p.ownerDID == ${did} AND DOCUMENT("courses", p._key) != null RETURN 1)
      }`);
    const { owner, starter, corpusOwner } = at!;
    if (at!.course ? owner === did : starter === did) throw new EditorError(409, "you already have a course at this address", { own: true } satisfies Omit<StartRefused, "error">);
    // One's own plugin without a course may receive one: its sentences are then there to practise.
    const others = (x: string | null) => x !== null && x !== did;
    if (RESERVED_ID_RE.test(plugin) || at!.course || at!.used || others(owner) || others(corpusOwner)) throw new EditorError(409, "this address is taken");
    if (at!.unpublished >= COURSE_LIMITS.unpublished) throw new EditorError(409, "you have too many unpublished courses: publish or delete one first");
    if (at!.unpublished + at!.published >= COURSE_LIMITS.perOwner) throw new EditorError(409, "you have as many courses as an account may have");
    const doc: CourseDraftDoc = {
      _key: plugin, plugin, kind: "course", course, lessons: [], owner: did,
      baseRevision: 0, updatedBy: did, updatedAt: new Date().toISOString(),
    };
    await query(aql`INSERT ${doc} INTO courseDrafts`);
    return { plugin };
  }, ["courseDrafts", "plugins"]);
}

/** A publication of the past, as a course without drafts. Whose it is was checked by `readState`. */
async function readVersion(query: Query, plugin: string, revision: number): Promise<CourseState> {
  const [version] = await query<CourseState>(aql`
    LET c = DOCUMENT("courseRevisions", ${`${plugin}.${revision}`}) FILTER c != null
    RETURN { course: c, drafts: [], used: [],
      lessons: (FOR ref IN c.lessons LET l = DOCUMENT("lessons", ref.key) FILTER l != null RETURN l) }`);
  if (!version) throw new EditorError(404, "version not found");
  // Texts are never deleted. If one were, the version must not come back with an empty lesson.
  if (version.lessons.length !== version.course.lessons.length) throw new EditorError(409, "a lesson of this version is missing");
  return version;
}

async function versions(db: Database, plugin: string, did: string): Promise<CourseVersionsResponse> {
  const s = await readState(direct(db), plugin, did);
  const all = await direct(db)<CourseRevisionDoc>(aql`FOR r IN courseRevisions FILTER r.plugin == ${plugin} SORT r.revision DESC RETURN r`);
  return {
    pluginTitle: s.pluginTitle,
    versions: all.map((r, i) => ({
      revision: r.revision,
      version: r.version,
      publishedAt: r.publishedAt,
      changes: all[i + 1] ? versionChanges(all[i + 1]!, r) : null,
    })),
    changed: hasChanges(s),
    tag: contentTag(assembleCourse(s)),
  };
}

/** Of the course as published: learners know nothing of the draft. `session`: the browser that asks, which is the owner's. */
async function learners(db: Database, plugin: string, did: string, session: string | undefined): Promise<CourseLearnersResponse> {
  const { course, pluginTitle } = await readState(direct(db), plugin, did, "");
  const lessons = course.lessons.map((l) => l.id);
  return { pluginTitle, lessons: lessons.length, ...(await courseLearners(db, { plugin, teaches: course.teaches, lessons, owner: did, session })) };
}

/** Put an earlier version in the draft. What is published, and every version, stays as it is. */
async function restore(db: Database, plugin: string, did: string, { revision, tag }: RestoreVersionRequest): Promise<RestoreVersionResponse> {
  return change(db, async (query) => {
    const s = await readState(query, plugin, did);
    if (contentTag(assembleCourse(s)) !== tag) throw new EditorError(409, "the course changed since this page was read");
    const drafts = draftsOf(await readVersion(query, plugin, revision), s, did, new Date().toISOString());
    await query(aql`FOR d IN courseDrafts FILTER d.plugin == ${plugin} REMOVE d IN courseDrafts`);
    await query(aql`FOR d IN ${drafts} INSERT d INTO courseDrafts`);
    return { changed: drafts.length > 0 };
  });
}

export function editorView(plugin: string, s: State): CourseEditorView {
  const fields = currentFields(s);
  return {
    plugin,
    pluginTitle: s.pluginTitle,
    published: s.course.revision === 0 ? null : { revision: s.course.revision, version: s.course.version, publishedAt: s.course.publishedAt, source: s.course.source },
    fields,
    tag: contentTag(fields),
    lessons: fields.lessons.map((id) => {
      const l = currentLesson(s, id);
      return {
        id,
        title: l.title,
        languages: Object.keys(l.text).filter((tag) => l.text[tag]!.trim() !== ""),
        duration: l.media?.duration ?? null,
        practice: l.practice ?? null,
        changed: !s.lessons.some((x) => x.lesson === id) || !same(l, publishedLesson(s, id)),
      };
    }),
    removed: removedLessons(s),
    retired: retiredLessons(s),
    changed: hasChanges(s),
  };
}

async function sentences(db: Database, s: State): Promise<EditorSentencesResponse> {
  const language = currentFields(s).teaches;
  // Of the sentences of the lessons, those there will be once this draft is published: the check refuses the others.
  const kept = [...(await lessonCorpusAddresses(db, assembleCourse(s)))];
  const corpora = await direct(db)<EditorSentencesResponse["corpora"][number]>(aql`
    FOR id IN ${s.corpora}
      LET c = DOCUMENT("corpora", id) FILTER c != null
      LET rows = DOCUMENT("editions", CONCAT(id, ":", ${language})).rows || {}
      LET ids = c.fromLessons == true ? MERGE(FOR s IN segments FILTER s.origin.corpus == id AND s.origin.sentence != null RETURN { [s.origin.address]: s.origin.sentence }) : {}
      RETURN { key: id, title: c.title, sentences: (
        FOR a IN ATTRIBUTES(rows)
          FILTER c.fromLessons != true OR TO_NUMBER(a) IN ${kept}
          LET text = DOCUMENT("segments", rows[a].segment).text FILTER text != null
          SORT TO_NUMBER(a) RETURN MERGE({ address: TO_NUMBER(a), text }, ids[a] == null ? {} : { id: ids[a] })) }`);
  return { language, corpora };
}

export function editorRoutes(db: Database, accounts: AccountVerifier, uploaders = new Uploaders()): Hono {
  const app = new Hono();
  // Before the token is looked at: checking one may ask another server for a key.
  const requests = new Limiter(4_000);
  const learning = new LearningService(db);

  app.onError((err, c) => {
    if (err instanceof EditorError) return c.json({ error: err.message, ...err.data }, err.status);
    if (err instanceof AccountError || err instanceof LearnError) return c.json({ error: err.message }, err.status);
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });
  app.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    await next();
  });
  app.use("*", bodyLimit({ maxSize: MAX_BODY, onError: (c) => c.json({ error: "too long" }, 413) }));

  /** The plugin asked for, and the verified account asking. Whether it is the owner's is `readState`'s to say. */
  const caller = async (c: Context, method: AccountMethod): Promise<{ plugin: string; did: string }> => {
    requests.check(clientIp(c));
    const did = await accounts.verify(c.req.header("authorization"), method);
    const plugin = c.req.param("plugin") ?? "";
    if (!COURSE_ID_RE.test(plugin)) throw new EditorError(400, "invalid plugin key");
    return { plugin, did };
  };
  const lessonParam = (c: Context): string => {
    const id = c.req.param("lesson") ?? "";
    if (!LESSON_ID_RE.test(id)) throw new EditorError(400, "invalid lesson");
    return id;
  };
  const body = async <T extends object>(c: Context): Promise<Partial<T>> => {
    const b: unknown = await c.req.json().catch(() => null);
    if (typeof b !== "object" || b === null) throw new EditorError(400, "invalid JSON body");
    return b as Partial<T>;
  };
  const text = (v: unknown): string => (typeof v === "string" ? v : "");

  /** Whether an account is on the list of those that may upload (ADR-0022 §10). */
  const mayStart = (did: string): Promise<boolean> =>
    uploaders.may(did).catch(() => {
      throw new EditorError(503, "the account's identity cannot be read now, try again");
    });
  const onlyUploaders = async (did: string) => {
    if (!(await mayStart(did))) throw new EditorError(403, "this account cannot start a course");
  };

  app.get("/", async (c) => {
    requests.check(clientIp(c));
    const did = await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.editorOwnCourses);
    return c.json({ mayStart: await mayStart(did), unpublished: await unpublished(db, did), published: await publishedCourses(db, did, c.req.header(LEARNER_SESSION_HEADER)) } satisfies OwnCoursesResponse);
  });
  app.post("/", async (c) => {
    requests.check(clientIp(c));
    const did = await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.editorStart);
    await onlyUploaders(did);
    return c.json(await startCourse(db, did, await body<StartCourseRequest>(c)), 201);
  });
  app.get("/:plugin", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorCourse);
    return c.json(editorView(plugin, await readState(direct(db), plugin, did)));
  });
  app.put("/:plugin", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorSaveCourse);
    const b = await body<SaveFieldsRequest>(c);
    return c.json(await saveFields(db, plugin, did, { fields: b.fields as CourseFields, from: text(b.from) }));
  });
  app.get("/:plugin/lessons/:lesson", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorLesson);
    const id = lessonParam(c);
    const s = await readState(direct(db), plugin, did, id);
    if (!currentFields(s).lessons.includes(id)) throw new EditorError(404, "lesson not found");
    const lesson = currentLesson(s, id);
    return c.json({ lesson, tag: contentTag(lesson) } satisfies EditorLesson);
  });
  app.put("/:plugin/lessons/:lesson", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorSaveLesson);
    const id = lessonParam(c);
    const b = await body<SaveLessonRequest>(c);
    return c.json(await saveLesson(db, plugin, id, did, { lesson: b.lesson as LessonContent, from: text(b.from) }));
  });
  const revisionOf = (v: unknown): number => {
    if (!Number.isSafeInteger(v) || (v as number) < 1) throw new EditorError(400, "invalid version");
    return v as number;
  };
  // The learners' view: the working copy, or an earlier version, in the shape of the published course.
  // Nothing is written.
  const preview = async (c: Context, plugin: string, did: string) => {
    const asked = c.req.query("revision");
    const s = await readState(direct(db), plugin, did, asked === undefined ? null : "");
    const shown = asked === undefined ? s : await readVersion(direct(db), plugin, revisionOf(Number(asked)));
    const content = assembleCourse(shown);
    return { content, course: previewCourse(content, shown.course.revision, s.pluginTitle) };
  };
  app.get("/:plugin/preview", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorPreview);
    return c.json((await preview(c, plugin, did)).course);
  });
  app.get("/:plugin/preview/lessons/:lesson", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorPreviewLesson);
    const id = lessonParam(c);
    const { content, course } = await preview(c, plugin, did);
    const i = content.lessons.findIndex((l) => l.id === id);
    if (i < 0) throw new EditorError(404, "lesson not found");
    return c.json(lessonView(course, i, content.lessons[i]!));
  });
  app.post("/:plugin/preview/next", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorPreviewNext);
    const { content } = await preview(c, plugin, did);
    const b = await body<PreviewExerciseRequest>(c);
    const list = (v: unknown, max: number): string[] => {
      if (!Array.isArray(v) || v.length > max || !v.every((x) => typeof x === "string" && x.length <= 254)) throw new EditorError(400, "invalid lesson");
      return v as string[];
    };
    const done = new Set(list(b.lessons, COURSE_LIMITS.lessons));
    const seen = list(b.seen, LEARNING_SETTINGS.recentWindow);
    const hints = list(b.hints, 21).map((tag) => languageParam(tag, "hint"));
    const finished = content.lessons.filter((l) => done.has(l.id));
    const practices = finished.flatMap((l) => (l.practice ? [l.practice] : []));
    // Those of the recordings as this copy says them, published or not.
    const written = finished.flatMap((l) => (l.sentences ?? []).filter((s) => s.text));
    const next = await learning.preview(content.teaches, practices, seen, hints, written);
    return next ? c.json(next) : c.json({ error: "no playable item in this language" }, 404);
  });
  app.get("/:plugin/sentences", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorSentences);
    return c.json(await sentences(db, await readState(direct(db), plugin, did)));
  });
  app.get("/:plugin/check", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorCheck);
    return c.json((await judge(db, await readState(direct(db), plugin, did))).check);
  });
  app.post("/:plugin/publish", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorPublish);
    // The first publication makes a plugin, certified as everything these accounts upload.
    if ((await readState(direct(db), plugin, did, "")).course.revision === 0) await onlyUploaders(did);
    return c.json(await publishWorkingCopy(db, plugin, did, text((await body<WorkingCopyRequest>(c)).tag)));
  });
  app.post("/:plugin/discard", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorDiscard);
    await discard(db, plugin, did, text((await body<WorkingCopyRequest>(c)).tag), false);
    return c.json({});
  });
  app.post("/:plugin/delete", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorDelete);
    await discard(db, plugin, did, text((await body<WorkingCopyRequest>(c)).tag), true);
    return c.json({});
  });
  app.get("/:plugin/versions", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorVersions);
    return c.json(await versions(db, plugin, did));
  });
  app.get("/:plugin/learners", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorLearners);
    return c.json(await learners(db, plugin, did, c.req.header(LEARNER_SESSION_HEADER)));
  });
  app.post("/:plugin/restore", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorRestore);
    const b = await body<RestoreVersionRequest>(c);
    return c.json(await restore(db, plugin, did, { revision: revisionOf(b.revision), tag: text(b.tag) }));
  });
  // The whole working copy: the browser makes the directory of it (`courseDirectory`).
  app.get("/:plugin/export", async (c) => {
    const { plugin, did } = await caller(c, ACCOUNT_METHODS.editorExport);
    return c.json(assembleCourse(await readState(direct(db), plugin, did)));
  });

  return app;
}
