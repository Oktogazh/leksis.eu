// The stars of a course (`eu.leksis.rating`, ADR-0049): copied from the network like the other records. Whether
// one counts is worked out when it is read, not when it arrives: the lesson finished may be heard of later.

import { aql, type Database } from "arangojs";
import { LEKSIS_RATING_COLLECTION, parseRatingRecord, RATINGS, type ContributionRefusal, type RatingDoc } from "@leksis/types";
import type { ContributionEvent } from "../contributions/ingest";
import { contributionKey } from "../contributions/settle";

/** Take one event about a rating into account. Returns why it is refused, null when it is kept. */
export async function ingestRating(db: Database, e: ContributionEvent): Promise<ContributionRefusal | null> {
  const [, , did, collection, plugin] = e.uri.split("/");
  const record = e.record === undefined ? null : parseRatingRecord(e.record);
  const valid = did === e.did && collection === LEKSIS_RATING_COLLECTION && !!plugin && (e.record === undefined || record?.plugin === plugin);
  // Nothing is kept about a course that is not there: an account holds one document for each course at most.
  const course = plugin && (await (await db.query(aql`FOR c IN courses FILTER c._key == ${plugin} RETURN 1`)).next());
  if (!course) return e.record === undefined ? null : "invalid";
  const _key = contributionKey(e.uri);
  const doc: RatingDoc = { _key, uri: e.uri, did: e.did, plugin, at: e.at, ...(valid && record && { cid: e.cid, stars: record.stars }) };
  await db.query(aql`UPSERT { _key: ${_key} } INSERT ${doc} REPLACE OLD.at > ${e.at} ? OLD : ${doc} INTO ratings`);
  return valid ? null : "invalid";
}

/** In AQL, `[number, sum]` of the ratings of plugin `p` that count: from accounts in use that added the course and finished a lesson, its owner left out. */
export const RATINGS_OF_P = `FIRST(FOR r IN ratings
  FILTER r.plugin == p._key AND r.stars != null AND r.did != p.ownerDID
  FILTER LENGTH(FOR m IN leaderboardMembers FILTER m.did == r.did AND m.inactive == true LIMIT 1 RETURN 1) == 0
  FILTER LENGTH(FOR l IN learners
    FILTER l.did == r.did AND l.did != null
    LET c = l.courses[p._key]
    FILTER c.addedAt != null OR c.changedAt != null
    FILTER LENGTH(FOR x IN VALUES(c.lessons || {}) FILTER x.doneAt != null LIMIT ${RATINGS.lessons} RETURN 1) >= ${RATINGS.lessons}
    LIMIT 1 RETURN 1) > 0
  COLLECT AGGREGATE n = COUNT(r), sum = SUM(r.stars)
  RETURN [n, sum])`;
