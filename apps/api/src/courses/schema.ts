// The course collections of the `leksis` database (ADR-0023). Shared by db:init and the importer.
//
// `courseDrafts` holds unpublished work. No public route may read it: drafts sit in their own
// collection so that a query on `courses` or `lessons` cannot return one by mistake.

import type { Database } from "arangojs";

export const COURSE_COLLECTIONS = ["courses", "courseRevisions", "lessons", "courseDrafts"] as const;

const INDEXES: { collection: string; name: string; fields: string[] }[] = [
  { collection: "lessons", name: "idx_lesson_plugin", fields: ["plugin", "lesson", "current"] },
  { collection: "courseRevisions", name: "idx_revision_plugin", fields: ["plugin", "revision"] },
  { collection: "courseDrafts", name: "idx_draft_plugin", fields: ["plugin"] },
  { collection: "courseDrafts", name: "idx_draft_owner", fields: ["owner"] },
  { collection: "courses", name: "idx_course_teaches", fields: ["teaches"] },
];

/** Create the course collections and indexes when missing. Idempotent. */
export async function ensureCourseCollections(db: Database, log: (m: string) => void = () => undefined): Promise<void> {
  for (const name of COURSE_COLLECTIONS) {
    const col = db.collection(name);
    if (!(await col.exists())) {
      await col.create();
      log(`created document collection "${name}"`);
    }
  }
  for (const { collection, name, fields } of INDEXES) {
    await db.collection(collection).ensureIndex({ type: "persistent", name, fields, unique: false });
  }
  log(`ensured ${INDEXES.length} course indexes`);
}
