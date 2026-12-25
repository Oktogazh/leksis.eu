// Rewriting the record of a language (its names, its grammar, its keyboards): each editor changes its own part and must
// lose nothing of the others, nor of what was published meanwhile.
//
// The AppView names the current record, but hears of a new one only some time after it was written. So the editor's own
// record is read too, from their server, and the later of the two is the one to start from and to change.
//
// Later as the AppView counts, which keeps the last one received: dates are declared by their authors, and a bot may give
// an old one. So the editor's own is later only if written after the AppView received the current one (`indexedAt`). It is
// dated here by the server's clock, so that a device's wrong one does not matter.

import type { Agent } from "@atproto/api";
import { grammarIssues, isValidGrammar, isValidKeyboards, isValidSpelling, LEKSIS_LANGUAGE_COLLECTION, migrateGrammar, type LeksisLanguageRecord } from "@leksis/types";
import { fetchCurrentLanguageRecord } from "./api";
import { fetchLanguageRecord, parseLanguageRecord } from "./atproto-record";

export type Repo = { agent: Agent; did: string };

const [MINUTE_MS, DAY_MS] = [60_000, 24 * 3_600_000];
const time = (record: LeksisLanguageRecord): number => Date.parse(record.createdAt) || 0;
const errorName = (err: unknown): unknown => (err as { error?: unknown } | null)?.error;

/** Not one the AppView refuses (`parseRecord` in its `ingest-language.ts`): a change of it would be refused too, unheard. */
const accepted = ({ tag, translations, grammar, keyboards, spelling }: LeksisLanguageRecord): boolean => {
  const now = migrateGrammar(grammar);
  return (
    translations.some((name) => name.languageID === tag && name.translation.trim() !== "") &&
    (keyboards === undefined || isValidKeyboards(keyboards)) &&
    (spelling === undefined || isValidSpelling(spelling)) &&
    (grammar === undefined || (isValidGrammar(now) && grammarIssues(now).length === 0))
  );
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

interface Latest {
  record: LeksisLanguageRecord;
  /** The editor's own version, to be replaced only if it is still that one; null when they have none. */
  cid: string | null;
  /** The date of the version that replaces it. */
  next: string;
}

async function latest(repo: Repo | null, tag: string): Promise<Latest | null> {
  const [reference, own] = await Promise.all([fetchCurrentLanguageRecord(tag), repo && ownRecord(repo, tag)]);
  const received = Date.parse(reference?.indexedAt ?? "");
  const now = reference?.now ?? Date.now();
  const found = (record: LeksisLanguageRecord): Latest => {
    // An API that does not say when it received the current version: declared dates are compared, as before.
    const before = Number.isNaN(received) ? time(record) : received;
    return { record, cid: own?.cid ?? null, next: new Date(before < now + DAY_MS ? Math.max(now, before + 1) : now).toISOString() };
  };
  if (repo && reference?.recordURI === `at://${repo.did}/${LEKSIS_LANGUAGE_COLLECTION}/${tag}`) return own?.record ? found(own.record) : null;
  const theirs = reference && (await fetchLanguageRecord(reference.recordURI));
  if (reference && !theirs) return null;
  // One dated in the future comes from a wrong clock, and says nothing.
  const later = (mine: LeksisLanguageRecord, current: LeksisLanguageRecord): boolean =>
    Number.isNaN(received) ? time(mine) > time(current) : time(mine) > received && time(mine) <= now + MINUTE_MS;
  const record = own?.record && (!theirs || (later(own.record, theirs) && accepted(own.record))) ? own.record : theirs;
  return record && found(record);
}

/** The latest version of a language's record, or null when it cannot be read. Without an account, the one the AppView names. */
export async function latestLanguageRecord(repo: Repo | null, tag: string): Promise<LeksisLanguageRecord | null> {
  return (await latest(repo, tag))?.record ?? null;
}

/**
 * Write a new version on the editor's server: the latest one, read again now, as `change` makes it. `change` returns null
 * when somebody changed the same part meanwhile: nothing is written then, and null is returned. Otherwise the record's
 * address. Throws when it could not be read or written, or when the AppView would refuse it.
 */
export async function publishLanguageRecord(repo: Repo, tag: string, change: (now: LeksisLanguageRecord) => LeksisLanguageRecord | null): Promise<string | null> {
  for (let turn = 0; turn < 4; turn++) {
    const found = await latest(repo, tag);
    if (!found) throw new Error("the record can no longer be read");
    const changed = change(found.record);
    if (!changed) return null;
    const record: LeksisLanguageRecord = { ...changed, $type: LEKSIS_LANGUAGE_COLLECTION, tag: found.record.tag, createdAt: found.next };
    // A grammar in a former shape is brought up to date, or the AppView would refuse the whole record (ADR-0020).
    const grammar = migrateGrammar(record.grammar);
    if (record.grammar !== undefined && isValidGrammar(grammar)) record.grammar = grammar;
    if (!accepted(record)) throw new Error("the AppView would refuse this record");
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
