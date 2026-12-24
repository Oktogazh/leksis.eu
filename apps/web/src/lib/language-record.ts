// Rewriting the record of a language (its names, its grammar, its keyboards): each editor changes its own part and must
// lose nothing of the others, nor of what was published meanwhile.
//
// The AppView names the current record, but hears of a new one only some time after it was written. So the editor's own
// record is read too, from their server, and the later of the two is the one to start from and to change.

import type { Agent } from "@atproto/api";
import { grammarIssues, isValidGrammar, LEKSIS_LANGUAGE_COLLECTION, migrateGrammar, type LeksisLanguageRecord } from "@leksis/types";
import { fetchCurrentLanguageRecord } from "./api";
import { fetchLanguageRecord, parseLanguageRecord } from "./atproto-record";

export type Repo = { agent: Agent; did: string };

const DAY_MS = 24 * 3_600_000;
const time = (record: LeksisLanguageRecord): number => Date.parse(record.createdAt) || 0;
const errorName = (err: unknown): unknown => (err as { error?: unknown } | null)?.error;

/** Not one the AppView refused for its grammar: a change of it would be refused too, unheard. */
const accepted = ({ grammar }: LeksisLanguageRecord): boolean => {
  const now = migrateGrammar(grammar);
  return grammar === undefined || (isValidGrammar(now) && grammarIssues(now).length === 0);
};

/** The editor's own record as it is at this moment; null when they have none. */
async function ownRecord({ agent, did }: Repo, tag: string): Promise<{ cid: string | null; record: LeksisLanguageRecord | null } | null> {
  try {
    const { data } = await agent.com.atproto.repo.getRecord({ repo: did, collection: LEKSIS_LANGUAGE_COLLECTION, rkey: tag });
    return { cid: data.cid ?? null, record: parseLanguageRecord(data.value, data.uri) };
  } catch (err) {
    if (errorName(err) === "RecordNotFound") return null;
    throw err;
  }
}

/** `cid`: the editor's own version, to be replaced only if it is still that one; null when they have none. */
async function latest(repo: Repo | null, tag: string): Promise<{ record: LeksisLanguageRecord; cid: string | null } | null> {
  const [reference, own] = await Promise.all([fetchCurrentLanguageRecord(tag), repo && ownRecord(repo, tag)]);
  const cid = own?.cid ?? null;
  if (repo && reference?.recordURI === `at://${repo.did}/${LEKSIS_LANGUAGE_COLLECTION}/${tag}`) return own?.record ? { record: own.record, cid } : null;
  const theirs = reference && (await fetchLanguageRecord(reference.recordURI));
  if (reference && !theirs) return null;
  const record = own?.record && (!theirs || (time(own.record) > time(theirs) && accepted(own.record))) ? own.record : theirs;
  return record && { record, cid };
}

/** The latest version of a language's record, or null when it cannot be read. Without an account, the one the AppView names. */
export async function latestLanguageRecord(repo: Repo | null, tag: string): Promise<LeksisLanguageRecord | null> {
  return (await latest(repo, tag))?.record ?? null;
}

/**
 * Write a new version on the editor's server: the latest one, read again now, as `change` makes it. `change` returns null
 * when somebody changed the same part meanwhile: nothing is written then, and null is returned. Otherwise the record's
 * address. Throws when it could not be read or written.
 */
export async function publishLanguageRecord(repo: Repo, tag: string, change: (now: LeksisLanguageRecord) => LeksisLanguageRecord | null): Promise<string | null> {
  for (let turn = 0; turn < 4; turn++) {
    const found = await latest(repo, tag);
    if (!found) throw new Error("the record can no longer be read");
    const changed = change(found.record);
    if (!changed) return null;
    // Later than the version it replaces, even if this device's clock is behind: `latest` compares them.
    const [now, before] = [Date.now(), time(found.record)];
    const record: LeksisLanguageRecord = {
      ...changed, $type: LEKSIS_LANGUAGE_COLLECTION, tag: found.record.tag,
      createdAt: new Date(before < now + DAY_MS ? Math.max(now, before + 1) : now).toISOString(),
    };
    // A grammar in a former shape is brought up to date, or the AppView would refuse the whole record (ADR-0020).
    const grammar = migrateGrammar(record.grammar);
    if (record.grammar !== undefined && isValidGrammar(grammar)) record.grammar = grammar;
    try {
      const { data } = await repo.agent.com.atproto.repo.putRecord({
        repo: repo.did, collection: LEKSIS_LANGUAGE_COLLECTION, rkey: tag, record: { ...record }, swapRecord: found.cid,
      });
      return data.uri;
    } catch (err) {
      // Another tab or device of theirs wrote in between.
      if (errorName(err) !== "InvalidSwap") throw err;
    }
  }
  throw new Error("the record keeps changing");
}
