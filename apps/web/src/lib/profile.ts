import { Agent, XRPCError } from "@atproto/api";
import {
  isValidLanguageTag,
  normalizeLanguageTag,
  LEKSIS_PROFILE_COLLECTION,
  LEKSIS_PROFILE_RKEY,
  type LeksisProfileRecord,
} from "@leksis/types";
import { fetchRepoRecord } from "./atproto-record";

// Read/write of the user's own eu.leksis.profile record. This record is
// client-side configuration, not dictionary content: the AppView never indexes
// it, so the browser goes straight to the user's PDS through their
// authenticated agent — getRecord to load it, putRecord to save it.

/**
 * Narrow an unknown PDS payload to the profile contract. Lenient: unknown or
 * malformed language tags are dropped rather than failing the whole record, so
 * an older or partially-written profile still loads. A missing/blank
 * interfaceLanguage yields "" (the caller falls back to its default).
 */
function parseProfileRecord(value: unknown): LeksisProfileRecord | null {
  if (typeof value !== "object" || value === null) return null;
  const r = value as Record<string, unknown>;

  const interfaceLanguage =
    typeof r.interfaceLanguage === "string" ? normalizeLanguageTag(r.interfaceLanguage) : "";

  const languages = Array.isArray(r.languages)
    ? Array.from(
        new Set(
          r.languages
            .filter((l): l is string => typeof l === "string")
            .map((l) => normalizeLanguageTag(l))
            .filter((l) => isValidLanguageTag(l)),
        ),
      )
    : [];

  return {
    $type: LEKSIS_PROFILE_COLLECTION,
    interfaceLanguage,
    languages,
    createdAt: typeof r.createdAt === "string" ? r.createdAt : "",
  };
}

/**
 * Fetch the user's profile from their own PDS. Returns null when no profile
 * record exists yet (→ onboarding). Throws on unexpected network failure so
 * the caller can distinguish "no profile" from "couldn't reach the PDS".
 */
export async function fetchProfile(agent: Agent, did: string): Promise<LeksisProfileRecord | null> {
  try {
    const res = await agent.com.atproto.repo.getRecord({
      repo: did,
      collection: LEKSIS_PROFILE_COLLECTION,
      rkey: LEKSIS_PROFILE_RKEY,
    });
    return parseProfileRecord(res.data.value);
  } catch (err) {
    // A missing record surfaces as XRPC error "RecordNotFound" — that's the
    // onboarding signal, not a failure. Anything else is a real error.
    if (err instanceof XRPCError && err.error === "RecordNotFound") {
      return null;
    }
    throw err;
  }
}

/**
 * Fetch **any** user's profile from their PDS, without a session: getRecord is
 * public, so a visitor reads a contributor's languages of interest the same way
 * the app already reads their entries. Returns null when there is no profile
 * record (or it does not parse); throws only when the PDS cannot be reached.
 *
 * The authenticated `fetchProfile` above stays separate on purpose: it is the
 * onboarding gate for one's own repo, and it must distinguish a missing record
 * from an unreachable PDS.
 */
export async function fetchPublicProfile(did: string): Promise<LeksisProfileRecord | null> {
  const value = await fetchRepoRecord(did, LEKSIS_PROFILE_COLLECTION, LEKSIS_PROFILE_RKEY);
  return value === null ? null : parseProfileRecord(value);
}

type Raw = Record<string, unknown>;

/**
 * Change the user's profile record on their own PDS, or create it. `change` gets the record as it is there (null: none), whole:
 * the languages and the settings are saved apart, and neither may undo the other. Null: nothing to write.
 */
export async function changeProfile(agent: Agent, did: string, change: (now: Raw | null) => Raw | null): Promise<void> {
  const where = { repo: did, collection: LEKSIS_PROFILE_COLLECTION, rkey: LEKSIS_PROFILE_RKEY };
  for (let turn = 0; ; turn++) {
    const found = await agent.com.atproto.repo.getRecord(where).then(
      ({ data }) => ({ cid: data.cid ?? null, value: data.value as Raw }),
      (err: unknown) => {
        if ((err as { error?: unknown } | null)?.error === "RecordNotFound") return null;
        throw err;
      },
    );
    const record = change(found?.value ?? null);
    if (!record) return;
    try {
      await agent.com.atproto.repo.putRecord({ ...where, record, swapRecord: found?.cid ?? null });
      return;
    } catch (err) {
      // Another device wrote in between.
      if ((err as { error?: unknown } | null)?.error !== "InvalidSwap" || turn === 5) throw err;
    }
  }
}

/** Write the interface language and the languages of interest. */
export async function putProfile(agent: Agent, did: string, record: LeksisProfileRecord): Promise<void> {
  await changeProfile(agent, did, (now) => ({ ...now, ...record }));
}
