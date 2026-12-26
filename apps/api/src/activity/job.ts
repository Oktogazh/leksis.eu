// Counting the activity once a night (ADR-0035) into one document. Nothing else is kept: it can be counted again from the
// logs at any time, and a deleted account is gone from the next count.

import { aql, type Database } from "arangojs";
import { LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION, UNFINISHED, type ActivityEvent, type ActivityResponse } from "@leksis/types";
import { logError } from "../log";
import { countActivity, dayOf, shiftDay, type Did } from "./count";

export const ACTIVITY_COLLECTION = "activity";
const KEY = "latest";
/** Raised when what is counted changes: the next look counts again. */
const VERSION = 2;
const LOOK_MS = 10 * 60_000;

export async function ensureActivityCollection(db: Database): Promise<void> {
  const col = db.collection(ACTIVITY_COLLECTION);
  if (!(await col.exists())) await col.create();
}

export async function readActivity(db: Database): Promise<ActivityResponse | null> {
  const [doc] = await (await db.query<ActivityResponse>(aql`FOR a IN ${db.collection(ACTIVITY_COLLECTION)} FILTER a._key == ${KEY} RETURN a.counted`)).all();
  return doc ?? null;
}

/** Everything done up to the end of `to`. */
async function whatWasDone(db: Database, to: string): Promise<Did[]> {
  const until = `${shiftDay(to, 1)}T00:00:00.000Z`;
  const played = await (await db.query<Did>(aql`
    FOR a IN attempts
      FILTER a.receivedAt < ${until} AND a.verdict NOT IN ${UNFINISHED}
      COLLECT learner = a.learner, day = SUBSTRING(a.receivedAt, 0, 10), language = a.language WITH COUNT INTO exercises
      LET did = DOCUMENT("learners", learner).did
      RETURN { who: did || learner, browser: did == null, day, language, exercises }`)).all();
  // As in the leaderboards: a sentence once, on the day it was first written, and nothing of a private plugin.
  const said = await (await db.query<Did>(aql`
    FOR c IN contributions
      FILTER c.at < ${Date.parse(until)} AND c.sentence != null AND c.record.$type IN ${[LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION]}
      LET corpus = DOCUMENT("corpora", c.record.renders.corpus)
      FILTER corpus != null AND DOCUMENT("plugins", corpus.plugin).visibility != "private"
      COLLECT who = c.did, sentence = c.sentence, language = c.language, written = c.record.$type == ${LEKSIS_SEGMENT_COLLECTION} AGGREGATE at = MIN(c.at)
      COLLECT w = who, day = SUBSTRING(DATE_ISO8601(at), 0, 10), l = language AGGREGATE sentences = SUM(written ? 1 : 0), votes = SUM(written ? 0 : 1)
      RETURN { who: w, day, language: l, sentences, votes }`)).all();
  return [...played, ...said];
}

async function whatHappened(db: Database): Promise<ActivityEvent[]> {
  return (await db.query<ActivityEvent>(aql`
    LET shown = (FOR p IN plugins FILTER p.visibility != "private" RETURN p)
    FOR e IN UNION(
      (FOR p IN shown RETURN { kind: "plugin", day: SUBSTRING(p.createdAt, 0, 10), key: p._key, title: p.title }),
      (FOR p IN shown FOR r IN courseRevisions FILTER r.plugin == p._key
        COLLECT plugin = p._key, title = p.title, day = SUBSTRING(r.publishedAt, 0, 10) AGGREGATE last = MAX([r.revision, r.version])
        RETURN { kind: "course", day, key: plugin, title, version: last[1] }))
      RETURN e`)).all();
}

/** Counts the days up to yesterday, unless it was done. */
export async function countWhenDue(db: Database, now = new Date()): Promise<boolean> {
  const to = shiftDay(dayOf(now), -1);
  const col = db.collection(ACTIVITY_COLLECTION);
  const done = (await col.document(KEY, { graceful: true })) as { version: number; counted: ActivityResponse } | null;
  if (done?.version === VERSION && done.counted.to === to) return false;
  const counted = countActivity(await whatWasDone(db, to), await whatHappened(db), to);
  await col.save({ _key: KEY, version: VERSION, counted, at: now.toISOString() }, { overwriteMode: "replace" });
  return true;
}

/** Looks now, then every ten minutes: just after midnight UTC, or as soon as the server is up again. */
export async function startActivity(db: Database): Promise<void> {
  await ensureActivityCollection(db);
  let busy = false;
  const look = async () => {
    if (busy) return;
    busy = true;
    await countWhenDue(db).catch((err) => logError("activity: not counted", err));
    busy = false;
  };
  await look();
  setInterval(() => void look(), LOOK_MS).unref();
}
