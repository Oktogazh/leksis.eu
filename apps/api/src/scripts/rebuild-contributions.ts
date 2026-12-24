// Read the translations, corrections, votes and comments again from their authors' PDSs (ADR-0026), after the
// database was lost, or for one account whose records the firehose missed:
//
//   npm run contributions:rebuild -- [--did <did>] [--relay <url>] [--allow-remote]
//
// After `db:init` and the corpus imports. Safe to run again: what is already known is left alone.

import { parseArgs } from "node:util";
import { accountsWithContributions, DEFAULT_RELAY, rebuildAccount } from "../contributions/rebuild";
import { ensureCorpusCollections } from "../corpus/schema";
import { resolveUploader } from "../corpus/uploaders";
import { db } from "../db";
import { endOnError } from "../log";

endOnError("rebuild failed");

const { values } = parseArgs({ options: { did: { type: "string" }, relay: { type: "string" }, "allow-remote": { type: "boolean", default: false } } });
const host = new URL(process.env.ARANGO_URL ?? "http://127.0.0.1:8529").hostname;
if (!["127.0.0.1", "localhost", "[::1]", "arangodb"].includes(host) && !values["allow-remote"]) {
  console.error(`refusing to write to ${host}: not a local database (pass --allow-remote)`);
  process.exit(1);
}
await ensureCorpusCollections(db);
const dids = values.did ? [values.did] : await accountsWithContributions(values.relay ?? DEFAULT_RELAY);
console.log(`${dids.length} accounts`);
let failed = 0;
for (const did of dids) {
  try {
    const { pds } = await resolveUploader(did);
    if (!pds) throw new Error("no PDS in its DID document");
    const { read, refused } = await rebuildAccount(db, did, pds);
    console.log(`${did}: ${read} records read, ${refused} refused`);
  } catch (err) {
    failed++;
    console.error(`${did}: ${(err as Error).message}`);
  }
}
process.exit(failed ? 1 : 0);
