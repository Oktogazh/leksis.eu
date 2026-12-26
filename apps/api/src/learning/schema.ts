// The learning collections of the `leksis` database (ADR-0022 §2): exercise documents, the
// append-only attempts log and the learners. Shared by db:init and the API's start-up.

import type { Database } from "arangojs";

// `itemExclusions`: items taken out of play by contests (one document per exercise key).
// `leaderboardMembers`: the accounts that are not in use now, as the network said (ADR-0032).
export const LEARNING_COLLECTIONS = ["exercises", "attempts", "learners", "itemExclusions", "leaderboardMembers"] as const;

const INDEXES: { collection: string; name: string; fields: string[]; unique?: boolean; sparse?: boolean }[] = [
  // The exercises of a language. The draw no longer uses it: it starts from the segments (draw.ts).
  { collection: "exercises", name: "idx_exercise_language_rating", fields: ["language", "rating"] },
  { collection: "attempts", name: "idx_attempt_learner", fields: ["learner", "receivedAt"] },
  { collection: "attempts", name: "idx_attempt_exercise", fields: ["exercise", "mask"] },
  { collection: "learners", name: "idx_learner_secret", fields: ["secretHash"], unique: true },
  { collection: "learners", name: "idx_learner_did", fields: ["did"], sparse: true },
  { collection: "learners", name: "idx_learner_board", fields: ["board"] },
  { collection: "learners", name: "idx_learner_named", fields: ["named"], sparse: true },
  { collection: "learners", name: "idx_learner_left", fields: ["leftAccount"], sparse: true },
];

/** Create the learning collections and indexes when missing. Idempotent. */
export async function ensureLearningCollections(db: Database, log: (m: string) => void = () => undefined): Promise<void> {
  for (const name of LEARNING_COLLECTIONS) {
    const col = db.collection(name);
    if (!(await col.exists())) {
      await col.create();
      log(`created document collection "${name}"`);
    }
  }
  for (const { collection, name, fields, unique, sparse } of INDEXES) {
    await db.collection(collection).ensureIndex({ type: "persistent", name, fields, unique: unique ?? false, sparse: sparse ?? false });
  }
  log(`ensured ${INDEXES.length} learning indexes`);
}

/**
 * Learners without an account had a number, kept in `courseLearnerNumbers`, until ADR-0039: these documents are erased, and
 * nothing else. Alan's word of 26 December 2026. Returns how many there were.
 */
export async function eraseLearnerNumbers(db: Database): Promise<number> {
  const col = db.collection("courseLearnerNumbers");
  if (!(await col.exists())) return 0;
  const { count } = await col.count();
  if (count) await col.truncate();
  return count;
}
