// The name the owners of the courses somebody follows may see (ADR-0031), in `learners.named`: only of those who
// agreed to that, and to nothing less. Apart from `did` (votes) and `board` (leaderboards).

import { aql, type Database } from "arangojs";

/** No owner sees this account's name any more, whatever the device. `did` is verified by the caller, or told by the network. */
export async function hideName(db: Database, did: string): Promise<void> {
  await db.query(aql`FOR l IN learners FILTER l.named == ${did} UPDATE l WITH { named: null } IN learners OPTIONS { keepNull: false }`);
}
