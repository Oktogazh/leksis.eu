// Publishing a course (ADR-0023): the one write path of the importer and of the editor.
//
// A publication is all or nothing (one transaction) and never deletes: lessons are
// content-addressed, a superseded one keeps `current: false`, and every revision is kept in
// `courseRevisions`. The caller has validated the course (`checkCourse`).

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import type { CourseContent, CourseDoc, CourseRevision, CourseSource, LessonContent, LessonDoc, PluginDoc } from "@leksis/types";
import { COURSE_COLLECTIONS } from "./schema";

export interface PublishContext {
  /** The verified account publishing. */
  by: string;
  source: CourseSource;
  now: string;
  /**
   * From the editor: the state it judged. The publication is refused when the course or a draft
   * changed since, and it takes the drafts with it.
   */
  editing?: { revision: number; drafts: { _key: string; _rev: string }[] };
}

/** JSON with sorted keys, so that the order an author writes fields in changes no hash. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (typeof v === "object" && v !== null) {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v);
}

export function lessonKey(plugin: string, l: LessonContent): string {
  const content = canonical({ title: l.title, text: l.text, media: l.media ?? null, practice: l.practice ?? null });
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
    description: r.description, rhythm: r.rhythm, lessons: r.lessons.map((l) => l.key),
  });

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
  const trx = await db.beginTransaction({ exclusive: ["plugins", ...COURSE_COLLECTIONS] });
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
      const same = before?.revision === ctx.editing.revision && canonical(drafts) === canonical(ctx.editing.drafts);
      if (!same) return await stop({ status: "changed" });
    }
    if (owner === null) {
      if (!c.title) return await stop({ status: "refused", reason: `plugin ${plugin} does not exist: import its corpus first, or give the course a title` });
      const title = c.title[c.textLanguages[0]!] ?? Object.values(c.title)[0]!;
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
    if (ctx.source === "app" && c.title) {
      // The store and the plugin's page show the plugin's title. An import must not undo this one.
      const title = c.title[c.textLanguages[0]!] ?? Object.values(c.title)[0]!;
      await query(aql`UPDATE ${plugin} WITH { title: ${title}, titleFromApp: true, updatedAt: ${ctx.now} } IN plugins`);
    }
    if (ctx.editing) await query(aql`FOR d IN courseDrafts FILTER d.plugin == ${plugin} REMOVE d IN courseDrafts`);
    await trx.commit();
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

/** The addresses each corpus has in the language taught, for `checkCourse`; null when it does not exist. */
export async function practiceCorpora(db: Database, c: CourseContent): Promise<Map<string, Set<number> | null>> {
  const ids = [...new Set(c.lessons.flatMap((l) => (l.practice ? [l.practice.corpus] : [])))];
  const cursor = await db.query(aql`
    FOR id IN ${ids}
      LET rows = DOCUMENT("editions", CONCAT(id, ":", ${c.teaches})).rows
      RETURN { id, exists: DOCUMENT("corpora", id) != null, addresses: ATTRIBUTES(rows || {}) }`);
  const found = (await cursor.all()) as { id: string; exists: boolean; addresses: string[] }[];
  return new Map(found.map((f) => [f.id, f.exists ? new Set(f.addresses.map(Number)) : null]));
}
