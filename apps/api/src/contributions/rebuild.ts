// Building contributions again from the PDSs, after losing the database: ask a relay which accounts
// hold the two kinds of records, read them from each account's PDS, and index them like any other.
// Import the corpora first. What the firehose knew and a PDS does not is when a record was
// announced: here the time it gives itself is believed, so this is a repair, not a routine.

import type { Database } from "arangojs";
import { CONTRIBUTION_COLLECTIONS, ingestContribution } from "./ingest";

type Fetch = typeof fetch;
export const DEFAULT_RELAY = "https://relay1.us-east.bsky.network";

async function pages<T>(url: string, params: Record<string, string>, pick: (body: Record<string, unknown>) => T[], fetchFn: Fetch): Promise<T[]> {
  const out: T[] = [];
  for (let cursor: string | undefined; ; ) {
    const r = await fetchFn(`${url}?${new URLSearchParams({ ...params, ...(cursor ? { cursor } : {}) })}`, { signal: AbortSignal.timeout(30_000) });
    if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
    const body = (await r.json()) as Record<string, unknown>;
    const found = pick(body);
    out.push(...found);
    if (typeof body.cursor !== "string" || body.cursor === cursor || !found.length) return out;
    cursor = body.cursor;
  }
}

export async function accountsWithContributions(relay = DEFAULT_RELAY, fetchFn: Fetch = fetch): Promise<string[]> {
  const dids = new Set<string>();
  for (const collection of CONTRIBUTION_COLLECTIONS) {
    const found = await pages(`${relay}/xrpc/com.atproto.sync.listReposByCollection`, { collection, limit: "500" },
      (b) => (b.repos as { did: string }[]).map((x) => x.did), fetchFn);
    for (const did of found) dids.add(did);
  }
  return [...dids].sort();
}

/** Read one account's records again. Those already known are left as they are. */
export async function rebuildAccount(db: Database, did: string, pds: string, fetchFn: Fetch = fetch): Promise<{ read: number; refused: number }> {
  let read = 0;
  let refused = 0;
  for (const collection of CONTRIBUTION_COLLECTIONS) {
    const records = await pages(`${pds}/xrpc/com.atproto.repo.listRecords`, { repo: did, collection, limit: "100" },
      (b) => b.records as { uri: string; cid: string; value: { createdAt?: unknown } }[], fetchFn);
    for (const { uri, cid, value } of records) {
      const at = Math.min(Date.now(), Date.parse(String(value?.createdAt)) || Date.now());
      read++;
      if (await ingestContribution(db, { did, uri, cid, at, record: value })) refused++;
    }
  }
  return { read, refused };
}
