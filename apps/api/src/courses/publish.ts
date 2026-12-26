// Publishing a course (ADR-0023): the one write path of the importer and of the editor.
//
// A publication is all or nothing (one transaction) and never deletes: lessons are
// content-addressed, a superseded one keeps `current: false`, and every revision is kept in
// `courseRevisions`. The caller has validated the course (`checkCourse`).

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { canonical, lessonCorpusId, type CourseContent, type CourseDoc, type CourseRevision, type CourseSource, type LessonContent, type LessonDoc, type PluginDoc } from "@leksis/types";
import { COURSE_COLLECTIONS } from "./schema";
import { LESSON_CORPUS_COLLECTIONS, lessonCorpusAddresses, lessonCorpusState, resettle, writeLessonCorpus } from "./sentences";

export interface PublishContext {
  /** The verified account publishing. */
  by: string;
  source: CourseSource;
  now: string;
  /**
   * From the editor: the state it judged, `revision` 0 when nothing was published. The publication is refused when the course or a draft
   * changed since, and it takes the drafts with it.
   */
  editing?: { revision: number; drafts: { _key: string; _rev: string }[] };
}

export function lessonKey(plugin: string, l: LessonContent): string {
  const content = canonical({ title: l.title, text: l.text, media: l.media ?? null, practice: l.practice ?? null, ...(l.sentences ? { sentences: l.sentences } : {}) });
  return `${plugin}.${l.id}.${createHash("sha256").update(content).digest("hex").slice(0, 16)}`;
}

export interface CoursePlan {
  lessons: LessonDoc[];
  /** Everything of the revision but its number. */
  revision: Omit<CourseRevision, "revision">;
}

export function planCourse(c: CourseContent, ctx: PublishContext): CoursePlan {
  const lessons = c.lessons.map((l): LessonDoc => ({
    _key: lessonKey(c.plugin, l),
    plugin: c.plugin,
    lesson: l.id,
    title: l.title,
    text: l.text,
    media: l.media ?? null,
    practice: l.practice ?? null,
    ...(l.sentences ? { sentences: l.sentences } : {}),
    current: true,
    createdAt: ctx.now,
  }));
  return {
    lessons,
    revision: {
      plugin: c.plugin,
      version: c.version,
      teaches: c.teaches,
      textLanguages: c.textLanguages,
      title: c.title ?? null,
      description: c.description ?? null,
      rhythm: c.rhythm ?? null,
      ...(c.freeLessons === undefined ? {} : { freeLessons: c.freeLessons }),
      ...(c.chapters ? { chapters: c.chapters } : {}),
      lessons: lessons.map((l) => ({ id: l.lesson, key: l._key })),
      source: ctx.source,
      publishedBy: ctx.by,
      publishedAt: ctx.now,
    },
  };
}

/** What readers would see differently: everything but who published it, how and when. */
const comparable = (r: Omit<CourseRevision, "revision">) =>
  canonical({
    version: r.version, teaches: r.teaches, textLanguages: r.textLanguages, title: r.title,
    description: r.description, rhythm: r.rhythm, freeLessons: r.freeLessons ?? null, chapters: r.chapters ?? null, lessons: r.lessons.map((l) => l.key),
  });

/** The name a publication from the editor gives the plugin; undefined for a course without a title. */
export const titleFor = (c: Pick<CourseContent, "title" | "textLanguages">): string | undefined =>
  c.title && (c.title[c.textLanguages[0]!] ?? Object.values(c.title)[0]);

export type PublishResult =
  | { status: "published"; revision: number; lessonsCreated: number; lessonsArchived: number; removedLessons: string[] }
  /** Already the published state: nothing written. */
  | { status: "unchanged"; revision: number }
  /** An import met a course edited in the app, or a draft of it: nothing written. */
  | { status: "kept"; reason: "edited-in-app" | "draft" }
  /** The course or a draft changed since the editor judged it: nothing written. */
  | { status: "changed" }
  | { status: "refused"; reason: string };

/** Write a validated course. Safe against a concurrent publication: the checks are in the transaction. */
export async function publishCourse(db: Database, c: CourseContent, ctx: PublishContext): Promise<PublishResult> {
  const plan = planCourse(c, ctx);
  const plugin = c.plugin;
  // Sentences written in the lessons, now or before: their corpus is written with the course, or neither.
  const spoken = c.lessons.some((l) => l.sentences) || (await lessonCorpusState(db, plugin)) === "own";
  const trx = await db.beginTransaction({ exclusive: ["plugins", ...COURSE_COLLECTIONS, ...(spoken ? LESSON_CORPUS_COLLECTIONS : [])], read: spoken ? ["sentenceVersions"] : [] });
  try {
    const query = async <T>(q: ReturnType<typeof aql>): Promise<T[]> => {
      const cursor = await trx.step(() => db.query(q));
      return trx.step(() => cursor.all()) as Promise<T[]>;
    };
    const stop = async (r: PublishResult): Promise<PublishResult> => {
      await trx.abort();
      return r;
    };

    const [state] = await query<{ owner: string | null; course: CourseDoc | null; drafts: { _key: string; _rev: string }[] }>(aql`
      RETURN {
        owner: DOCUMENT("plugins", ${plugin}).ownerDID,
        course: DOCUMENT("courses", ${plugin}),
        drafts: (FOR d IN courseDrafts FILTER d.plugin == ${plugin} SORT d._key RETURN { _key: d._key, _rev: d._rev })
      }`);
    const { owner, course: before, drafts } = state!;
    if (owner !== null && owner !== ctx.by) return await stop({ status: "refused", reason: `plugin ${plugin} belongs to ${owner}` });
    if (ctx.source === "import") {
      if (before?.source === "app") return await stop({ status: "kept", reason: "edited-in-app" });
      if (drafts.length) return await stop({ status: "kept", reason: "draft" });
    }
    if (ctx.editing) {
      const same = (before?.revision ?? 0) === ctx.editing.revision && canonical(drafts) === canonical(ctx.editing.drafts);
      if (!same) return await stop({ status: "changed" });
    }
    if (owner === null) {
      const title = titleFor(c);
      if (!title) return await stop({ status: "refused", reason: `plugin ${plugin} does not exist: import its corpus first, or give the course a title` });
      const doc: PluginDoc = {
        _key: plugin, title, summary: "", ownerDID: ctx.by, visibility: "public", price: null,
        certified: true, corpora: [], createdAt: ctx.now, updatedAt: ctx.now,
      };
      await query(aql`INSERT ${doc} INTO plugins`);
    }
    // The editor taking over an unchanged import is a publication: from then on imports keep off.
    if (before && before.source === ctx.source && comparable(before) === comparable(plan.revision)) {
      return await stop({ status: "unchanged", revision: before.revision });
    }

    const title = titleFor(c);
    if (ctx.source === "app" && title) {
      // The store and the plugin's page show the plugin's title. An import must not undo this one.
      await query(aql`UPDATE ${plugin} WITH { title: ${title}, titleFromApp: true, updatedAt: ${ctx.now} } IN plugins`);
    }
    const written = spoken ? await writeLessonCorpus(query, c, ctx) : null;
    if (written && "refused" in written) return await stop({ status: "refused", reason: written.refused });
    for (const l of plan.lessons) {
      if (l.sentences && written) l.recorded = { corpus: written.corpus.manifest.id, addresses: l.sentences.map((s) => written.addresses.get(s.id)!) };
    }

    const created = await query<number>(aql`
      FOR l IN ${plan.lessons}
        FILTER DOCUMENT("lessons", l._key) == null
        INSERT l INTO lessons
        RETURN 1`);
    const keys = plan.lessons.map((l) => l._key);
    // Archive what this publication supersedes; revive a text that came back.
    const changed = await query<boolean>(aql`
      FOR l IN lessons
        FILTER l.plugin == ${plugin}
        LET want = l._key IN ${keys}
        FILTER l.current != want
        UPDATE l WITH { current: want } IN lessons
        RETURN NEW.current`);
    const revision = { ...plan.revision, revision: (before?.revision ?? 0) + 1 };
    await query(aql`INSERT MERGE(${revision}, { _key: ${`${plugin}.${revision.revision}`} }) INTO courseRevisions`);
    await query(aql`
      LET doc = MERGE(${revision}, { _key: ${plugin} })
      UPSERT { _key: ${plugin} } INSERT doc REPLACE doc IN courses`);
    if (ctx.editing) await query(aql`FOR d IN courseDrafts FILTER d.plugin == ${plugin} REMOVE d IN courseDrafts`);
    await trx.commit();
    if (written) await resettle(db, written.corpus);
    const ids = new Set(c.lessons.map((l) => l.id));
    return {
      status: "published",
      revision: revision.revision,
      lessonsCreated: created.length,
      lessonsArchived: changed.filter((v) => !v).length,
      removedLessons: (before?.lessons ?? []).map((l) => l.id).filter((id) => !ids.has(id)),
    };
  } catch (err) {
    await trx.abort().catch(() => undefined);
    throw err;
  }
}

/**
 * The addresses each corpus has in the language taught, for `checkCourse`; null when it does not exist. Those its owner took out
 * too (ADR-0041): a lesson that names one is still good, and plays the others.
 */
export async function practiceCorpora(db: Database, c: CourseContent): Promise<Map<string, Set<number> | null>> {
  const ids = [...new Set(c.lessons.flatMap((l) => (l.practice ? [l.practice.corpus] : [])))];
  const cursor = await db.query(aql`
    FOR id IN ${ids}
      LET rows = DOCUMENT("editions", CONCAT(id, ":", ${c.teaches})).rows
      RETURN { id, exists: DOCUMENT("corpora", id) != null, addresses: APPEND(ATTRIBUTES(rows || {}), ATTRIBUTES(DOCUMENT("corpora", id).removed || {})) }`);
  const found = (await cursor.all()) as { id: string; exists: boolean; addresses: string[] }[];
  const corpora = new Map(found.map((f) => [f.id, f.exists ? new Set(f.addresses.map(Number)) : null]));
  // The sentences of the lessons themselves: those there will be once this course is published.
  const own = lessonCorpusId(c.plugin);
  if (corpora.get(own) && (await lessonCorpusState(db, c.plugin)) === "own") corpora.set(own, await lessonCorpusAddresses(db, c));
  return corpora;
}
