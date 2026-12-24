// The browsers' sessions an account is linked to, and what they hide.
//
// Three agreements link a session, each in its own field: `did` (votes, ADR-0027), `board` (leaderboards, ADR-0030) and
// `named` (owners of courses, ADR-0031). `leftAccount` stays when one of them is taken back, until everything is removed
// from the account: a language hidden on that device must not show again because its owner wanted to be known by less. It
// also keeps levels that weighed for an account from being lent to another one. It allows nothing else.

import { aql, type Database } from "arangojs";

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

/** No owner of a course sees this account's name any more, whatever the device. `did` is verified by the caller, or told by the network. */
export async function hideName(db: Database, did: string): Promise<void> {
  await db.query(aql`FOR l IN learners FILTER l.named == ${did} UPDATE l WITH { named: null, leftAccount: l.leftAccount || ${did} } IN learners OPTIONS { keepNull: false }`);
}

/** No session counts for this account in the leaderboards any more. `did`: as above. */
export async function unlinkBoards(db: Database, did: string): Promise<void> {
  await db.query(aql`FOR l IN learners FILTER l.board == ${did} UPDATE l WITH { board: null, leftAccount: l.leftAccount || ${did} } IN learners OPTIONS { keepNull: false }`);
}

/** The next votes of this account weigh 1, whatever the device. Nothing else changes. `did`: verified by the caller. */
export async function stopWeighing(db: Database, did: string): Promise<void> {
  await db.query(aql`FOR l IN learners FILTER l.did == ${did} UPDATE l WITH { did: null, leftAccount: ${did} } IN learners`);
}
