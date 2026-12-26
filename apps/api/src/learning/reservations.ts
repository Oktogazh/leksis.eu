// A gap given to a learner is kept from the others for a minute (ADR-0047): two people who play at the same time each get their
// own, and so more gaps are made. It only guides the draw: an answer counts whenever it comes, reserved or not.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import { LEARNING_SETTINGS, type ReservationDoc } from "@leksis/types";
import { latelyKey } from "./draw";

const seconds = () => Date.now() / 1000;
const keyOf = (exercise: string, mask: string) => createHash("sha256").update(latelyKey(exercise, mask)).digest("hex");

/** The gaps of a language that the others are playing (`latelyKey`). */
export async function reservedByOthers(db: Database, learner: string, language: string): Promise<string[]> {
  const cursor = await db.query(aql`
    FOR r IN reservations
      FILTER r.language == ${language} AND r.until > ${seconds()} AND r.learner != ${learner}
      RETURN { exercise: r.exercise, mask: r.mask }`);
  return ((await cursor.all()) as Pick<ReservationDoc, "exercise" | "mask">[]).map((r) => latelyKey(r.exercise, r.mask));
}

/** Reserve a gap. False when somebody else did a moment before. */
export async function reserve(db: Database, r: Pick<ReservationDoc, "exercise" | "mask" | "language" | "learner">): Promise<boolean> {
  const until = seconds() + LEARNING_SETTINGS.reserveSeconds;
  const _key = keyOf(r.exercise, r.mask);
  try {
    const cursor = await db.query(aql`
      LET old = DOCUMENT("reservations", ${_key})
      FILTER old == null OR old.until <= ${seconds()} OR old.learner == ${r.learner}
      UPSERT { _key: ${_key} } INSERT ${{ _key, ...r, until }} UPDATE ${{ ...r, until }} IN reservations
      RETURN 1`);
    return (await cursor.all()).length > 0;
  } catch (err) {
    // 1200, 1210: another learner reserved it at the same instant.
    if ([1200, 1210].includes((err as { errorNum?: number }).errorNum ?? 0)) return false;
    throw err;
  }
}

/** The round is over. */
export async function release(db: Database, learner: string, exercise: string, mask: string): Promise<void> {
  await db.query(aql`FOR r IN reservations FILTER r._key == ${keyOf(exercise, mask)} AND r.learner == ${learner} REMOVE r IN reservations OPTIONS { ignoreErrors: true }`);
}
