// Who appears in the leaderboards (ADR-0030): the accounts that asked to, and nobody else. `did` always comes
// from a token the caller verified, or from the network's own announcements. The browsers whose exercises count
// for an account carry its DID in `learners.board`, apart from `learners.did`, which is about votes.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import type { LeaderboardMemberDoc } from "@leksis/types";
import { hideName } from "../learning/names";

export const memberKey = (did: string): string => createHash("sha256").update(did).digest("hex").slice(0, 32);

/** The account asks to appear. Asked twice, nothing changes. */
export async function joinBoards(db: Database, did: string): Promise<void> {
  const member: LeaderboardMemberDoc = { _key: memberKey(did), did, since: new Date().toISOString() };
  await db.query(aql`INSERT ${member} INTO leaderboardMembers OPTIONS { overwriteMode: "ignore" }`);
}

/** It no longer does: from this moment no list holds it, and no browser is linked to it here. */
export async function leaveBoards(db: Database, did: string): Promise<void> {
  await db.query(aql`FOR m IN leaderboardMembers FILTER m._key == ${memberKey(did)} REMOVE m IN leaderboardMembers`);
  await db.query(aql`FOR l IN learners FILTER l.board == ${did} UPDATE l WITH { board: null } IN learners OPTIONS { keepNull: false }`);
}

/**
 * Whether the account asked to appear; the session it calls from then counts for it (`added`: from now on). A session
 * counts for one account at a time. Never makes anybody a member.
 */
export async function attachSession(db: Database, did: string, learner: string | null): Promise<{ listed: boolean; added: boolean }> {
  const all = async <T>(q: ReturnType<typeof aql>) => (await (await db.query(q)).all()) as T[];
  const listed = (await all(aql`FOR m IN leaderboardMembers FILTER m._key == ${memberKey(did)} RETURN 1`)).length > 0;
  if (!listed || !learner) return { listed, added: false };
  const added = await all(aql`FOR l IN learners FILTER l._key == ${learner} AND l.board != ${did} UPDATE l WITH { board: ${did} } IN learners RETURN 1`);
  return { listed, added: added.length > 0 };
}

/**
 * What the network says of an account. A deleted one leaves; one not in use now is not listed until it is again. In both
 * cases no owner of a course sees its name any more (ADR-0031): its learner is asked again.
 */
export async function accountChanged(db: Database, did: string, { active, status }: { active: boolean; status?: string }): Promise<void> {
  if (!active) await hideName(db, did);
  if (status === "deleted") return leaveBoards(db, did);
  await db.query(aql`
    FOR m IN leaderboardMembers FILTER m._key == ${memberKey(did)}
      UPDATE m WITH { inactive: ${active ? null : true} } IN leaderboardMembers OPTIONS { keepNull: false }`);
}
