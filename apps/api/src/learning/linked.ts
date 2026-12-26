// The browsers' sessions an account is linked to (ADR-0032). One link, `learners.did`, made when somebody logs in: their
// votes weigh by their levels, they are in the leaderboards, and the owners of the courses they follow see their name.
//
// Before ADR-0032 there were three, each agreed to apart: `did`, `board` and `named`, and `leftAccount` once one was
// taken back. Sessions not opened since may still carry the others. They allow nothing any more, but what was hidden on
// such a device stays hidden, and levels that weighed for an account are not lent to another one.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { LEARNING_SETTINGS, type LearnerDoc } from "@leksis/types";

/** The key of an account in `leaderboardMembers`, which says which accounts are not in use now. */
export const memberKey = (did: string): string => createHash("sha256").update(did).digest("hex").slice(0, 32);

/** Languages hidden on any session linked to these accounts, now or before. A session linked in no way is unknown here. */
export async function hiddenByAccount(db: Database, dids: readonly string[]): Promise<Map<string, string[]>> {
  if (!dids.length) return new Map();
  // `!= null`: without it, the sparse indexes are not used.
  const rows = (await (await db.query(aql`
    FOR did IN ${[...new Set(dids)]}
      LET hidden = UNIQUE(FLATTEN(
        FOR l IN learners
          FILTER l.board == did OR (l.did != null AND l.did == did) OR (l.named != null AND l.named == did) OR (l.leftAccount != null AND l.leftAccount == did)
          RETURN l.hidden || []))
      FILTER LENGTH(hidden) > 0
      RETURN [did, hidden]`)).all()) as [string, string[]][];
  return new Map(rows);
}

/**
 * Which of these accounts the owner of this course may not name: they had hidden their name, or never agreed to show it, before
 * ADR-0032, and have not added the course since they are told that its owner sees it (ADR-0039).
 */
export async function nameHidden(db: Database, dids: readonly string[], plugin: string): Promise<Set<string>> {
  if (!dids.length) return new Set();
  return new Set((await (await db.query(aql`
    FOR did IN ${[...new Set(dids)]}
      LET sessions = (
        FOR l IN learners
          FILTER l.board == did OR (l.did != null AND l.did == did) OR (l.named != null AND l.named == did) OR (l.leftAccount != null AND l.leftAccount == did)
          RETURN l)
      FILTER LENGTH(FOR l IN sessions FILTER l.did == did AND l.courses[${plugin}].nameShown == true RETURN 1) == 0
      FILTER LENGTH(FOR l IN sessions FILTER l.did == did ? l.nameHidden == true : (l.did == null AND (l.leftAccount == did OR l.named != did)) RETURN 1) > 0
      RETURN did`)).all()) as string[]);
}

/** Whether a session's links of before ADR-0032 say that `did` hid its name, or never agreed to show it. */
export const hidName = (l: Pick<LearnerDoc, "board" | "named" | "leftAccount">, did: string): boolean =>
  l.leftAccount === did || (l.board === did && l.named !== did);

/** Which of these accounts are not in use now, as their servers said. */
export async function notInUse(db: Database, dids: readonly string[]): Promise<Set<string>> {
  if (!dids.length) return new Set();
  return new Set((await (await db.query(aql`
    FOR m IN leaderboardMembers FILTER m._key IN ${[...new Set(dids)].map(memberKey)} AND m.inactive == true RETURN m.did`)).all()) as string[]);
}

/**
 * The sessions chosen by `which` (on `x`) leave the account they had, for `did` or for nobody. Their levels are to be confirmed again
 * before they weigh in votes: one strong session cannot be lent to several accounts.
 */
export async function moveSessions(db: Database, which: ReturnType<typeof aql>, did: string | null): Promise<void> {
  await db.query(aql`
    FOR x IN learners
      FILTER ${which}
      LET played = (FOR k IN ATTRIBUTES(x.languages) FILTER x.languages[k].plays > 0 RETURN k)
      UPDATE x WITH { did: ${did}, board: null, named: null, leftAccount: null, nameHidden: null, languages: ZIP(played, (FOR k IN played RETURN { unconfirmed: ${LEARNING_SETTINGS.confirmRounds} })) } IN learners`);
}

/** Every session of an account, however it was linked. Not those that another account has now. */
const sessionsOf = (did: string) => aql`x.did == ${did} OR (x.did == null AND (x.board == ${did} OR x.named == ${did} OR x.leftAccount == ${did}))`;

/** The account is gone from the network: its sessions are nobody's. */
export const unlinkAccount = (db: Database, did: string): Promise<void> => moveSessions(db, sessionsOf(did), null);

/**
 * "Delete my Leksis data" (ADR-0032): all the server holds of an account's learning, on every device. `did` is verified by the
 * caller. What the account published on its own server leaves with its records there (the firehose). All of it or nothing.
 */
export async function deleteLearnerData(db: Database, did: string): Promise<void> {
  const trx = await db.beginTransaction({ write: ["learners", "attempts", "leaderboardMembers", "editions"] });
  try {
    const run = (q: ReturnType<typeof aql>) => trx.step(() => db.query(q));
    const cursor = await run(aql`FOR x IN learners FILTER ${sessionsOf(did)} REMOVE x IN learners RETURN OLD._key`);
    const keys = (await trx.step(() => cursor.all())) as string[];
    // A session that another account has now stays with that one.
    await run(aql`
      FOR x IN learners
        FILTER x.board == ${did} OR x.named == ${did} OR x.leftAccount == ${did}
        UPDATE x WITH { board: x.board == ${did} ? null : x.board, named: x.named == ${did} ? null : x.named, leftAccount: x.leftAccount == ${did} ? null : x.leftAccount } IN learners`);
    await run(aql`FOR a IN attempts FILTER a.learner IN ${keys} REMOVE a IN attempts`);
    await run(aql`FOR m IN leaderboardMembers FILTER m._key == ${memberKey(did)} REMOVE m IN leaderboardMembers`);
    // The language stays in the corpus, for those who translate into it: only who added it is forgotten.
    await run(aql`FOR e IN editions FILTER e.addedBy == ${did} UPDATE e WITH { addedBy: "" } IN editions`);
    await trx.commit();
  } catch (err) {
    await trx.abort().catch(() => undefined);
    throw err;
  }
}
