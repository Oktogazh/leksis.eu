// The learning collections of the `leksis` database (ADR-0022 §2): exercise documents, the
// append-only attempts log and the learners. Shared by db:init and the API's start-up.

import { aql, type Database } from "arangojs";

// `itemExclusions`: items taken out of play by contests (one document per exercise key).
// `reservations`: the gaps given to somebody in the last minute (ADR-0047).
// `noticeDevices`: the devices that accept notifications (ADR-0043).
// `leaderboardMembers`: the accounts that are not in use now, as the network said (ADR-0032).
export const LEARNING_COLLECTIONS = ["exercises", "attempts", "learners", "itemExclusions", "leaderboardMembers", "noticeDevices", "reservations"] as const;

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
  { collection: "noticeDevices", name: "idx_notice_learner", fields: ["learner"] },
  { collection: "reservations", name: "idx_reservation_language", fields: ["language", "until"] },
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
  await db.collection("reservations").ensureIndex({ type: "ttl", name: "idx_reservation_end", fields: ["until"], expireAfter: 0 });
  log(`ensured ${INDEXES.length} learning indexes`);
}

/**
 * Courses added without an account, as was possible until ADR-0039, are no longer added: a learner is an account. The progress
 * in their lessons stays. Nothing is left of the addition, so that a later login takes up what the account itself says.
 */
export async function removeCoursesWithoutAccount(db: Database): Promise<number> {
  const cursor = await db.query(aql`
    FOR l IN learners
      FILTER l.did == null AND l.named == null AND l.board == null AND l.leftAccount == null
      LET added = (FOR p IN ATTRIBUTES(l.courses || {}) FILTER l.courses[p].addedAt != null RETURN p)
      FILTER LENGTH(added) > 0
      UPDATE l WITH { courses: ZIP(added, (FOR p IN added RETURN { addedAt: null, changedAt: null })) } IN learners OPTIONS { keepNull: false, mergeObjects: true }
      RETURN 1`);
  return (await cursor.all()).length;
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
