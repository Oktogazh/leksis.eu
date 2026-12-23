// The corpus collections of the `leksis` database (ADR-0022 §2, ADR-0026) and their indexes. Shared
// by db:init, the importer and the API's start, so an import also works on a database db:init never saw.
//
// `contributions` copies the records people keep on their PDSs, one document each. `sentenceVersions`
// (one per sentence and language somebody wrote or voted on) and `standings` are computed from them.
// `comments` copies the comments on a sentence, apart: nothing is computed from them.

import type { Database } from "arangojs";
import { CollectionType } from "arangojs/collection";

export const CORPUS_DOCUMENT_COLLECTIONS = ["plugins", "corpora", "editions", "segments", "contributions", "sentenceVersions", "standings", "comments"] as const;
export const CORPUS_EDGE_COLLECTIONS = ["translations"] as const;

const INDEXES: { collection: string; name: string; fields: string[] }[] = [
  // Normal play draws current segments by language.
  { collection: "segments", name: "idx_segment_language_current", fields: ["language", "current"] },
  // The importer's archival pass and the corpus viewer: one edition's segments.
  { collection: "segments", name: "idx_segment_corpus_language", fields: ["origin.corpus", "language", "origin.address"] },
  { collection: "translations", name: "idx_translation_corpus", fields: ["corpus", "current"] },
  { collection: "editions", name: "idx_edition_corpus", fields: ["corpus"] },
  { collection: "editions", name: "idx_edition_language", fields: ["language"] },
  { collection: "editions", name: "idx_edition_added_by", fields: ["addedBy"] },
  { collection: "contributions", name: "idx_contribution_sentence", fields: ["sentence"] },
  { collection: "contributions", name: "idx_contribution_author", fields: ["did", "at"] },
  { collection: "sentenceVersions", name: "idx_versions_language", fields: ["language", "weighed"] },
  { collection: "sentenceVersions", name: "idx_versions_corpus", fields: ["corpus", "language", "address"] },
  { collection: "standings", name: "idx_standing_language", fields: ["language"] },
  { collection: "comments", name: "idx_comment_sentence", fields: ["sentence", "first"] },
  { collection: "comments", name: "idx_comment_author", fields: ["did", "first"] },
  { collection: "corpora", name: "idx_corpus_plugin", fields: ["plugin"] },
];

/** Create the corpus collections and indexes when missing. Idempotent. */
export async function ensureCorpusCollections(db: Database, log: (m: string) => void = () => undefined): Promise<void> {
  for (const name of CORPUS_DOCUMENT_COLLECTIONS) {
    const col = db.collection(name);
    if (!(await col.exists())) {
      await col.create();
      log(`created document collection "${name}"`);
    }
  }
  for (const name of CORPUS_EDGE_COLLECTIONS) {
    const col = db.collection(name);
    if (!(await col.exists())) {
      await col.create({ type: CollectionType.EDGE_COLLECTION });
      log(`created edge collection "${name}"`);
    }
  }
  for (const { collection, name, fields } of INDEXES) {
    await db.collection(collection).ensureIndex({ type: "persistent", name, fields, unique: false });
  }
  log(`ensured ${INDEXES.length} corpus indexes`);
}
