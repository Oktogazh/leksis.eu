// Who is in the leaderboards (ADR-0030, ADR-0032): every account with a session linked to it (`learners.did`), but those
// that are not in use now. `leaderboardMembers` holds what the network says of the latter, and nothing about anybody's wishes.

import { aql, type Database } from "arangojs";
import { untilWritten } from "../firehose/retry";
import { memberKey, unlinkAccount } from "../learning/linked";

/**
 * Whether the account is in the lists. It is asking for itself, with a token its server signed: whatever was heard before, it is in
 * use.
 */
export async function isListed(db: Database, did: string): Promise<boolean> {
  await db.query(aql`FOR m IN leaderboardMembers FILTER m._key == ${memberKey(did)} AND m.inactive == true UPDATE m WITH { inactive: null } IN leaderboardMembers OPTIONS { keepNull: false }`);
  return (await (await db.query(aql`FOR l IN learners FILTER l.did == ${did} LIMIT 1 RETURN 1`)).all()).length > 0;
}

/**
 * What the network says of an account. One not in use now is not listed, and no owner of a course sees its name, until it is again. The
 * sessions of a deleted one are nobody's. Most accounts of the network were never here: nothing is kept of them.
 */
export async function accountChanged(db: Database, did: string, { active, status }: { active: boolean; status?: string }): Promise<void> {
  const _key = memberKey(did);
  if (!active && status === "deleted") {
    await unlinkAccount(db, did);
    await db.query(aql`FOR m IN leaderboardMembers FILTER m._key == ${_key} REMOVE m IN leaderboardMembers`);
  } else if (active) {
    await db.query(aql`FOR m IN leaderboardMembers FILTER m._key == ${_key} UPDATE m WITH { inactive: null } IN leaderboardMembers OPTIONS { keepNull: false }`);
  } else {
    await db.query(aql`
      FOR known IN (FOR l IN learners FILTER l.did == ${did} LIMIT 1 RETURN 1)
        UPSERT { _key: ${_key} } INSERT { _key: ${_key}, did: ${did}, inactive: true } UPDATE { inactive: true } IN leaderboardMembers`);
  }
}

/** The same, for an announcement of the network: it is made once, so it waits for the database, and is tried again. */
export const accountEvent = (db: Database, did: string, account: { active: boolean; status?: string }, waits?: readonly number[]): Promise<void> =>
  untilWritten(db, `the state of ${did}`, () => accountChanged(db, did, account), waits);
