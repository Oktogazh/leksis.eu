import { aql, type Database } from "arangojs";
import { errorLine } from "../log";

/** Conflicts, a lock not had in time, and a transaction the database forgot by starting again. */
const PASSING = new Set([18, 1200, 1650, 1651, 1652, 1653, 1654, 1655, 1656]);
const WAITS = [500, 2_000, 5_000, 15_000, 30_000];

/**
 * Write what the network announced once: it must not be lost, so this waits for the database as long as it does not
 * answer. `write` may run again after stopping half way. Throws when it keeps failing on a database that answers.
 */
export async function untilWritten<T>(db: Database, what: string, write: () => Promise<T>, waits: readonly number[] = WAITS): Promise<T> {
  const answers = () => db.query(aql`FOR c IN contributions LIMIT 1 RETURN 1`).then(() => true, () => false);
  for (let tries = 0, down = 0; ; ) {
    try {
      return await write();
    } catch (err) {
      let wait: number;
      if (await answers()) {
        // It answers, so what is written may be the trouble: the other events must not wait for ever.
        const num = (err as { errorNum?: number }).errorNum;
        const most = num === undefined || PASSING.has(num) ? waits.length : 2;
        if (tries >= most) throw err;
        wait = waits[tries++]!;
      } else wait = waits[Math.min(down++, waits.length - 1)]!;
      console.warn(`firehose: ${what} not written, trying again in ${wait} ms: ${errorLine(err)}`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
