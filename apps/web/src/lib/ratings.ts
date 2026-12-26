// One's own stars for a course (`eu.leksis.rating`, ADR-0049): one public record on the account, whose key is the
// course's. What everybody gave comes with the plugin, from the API.

import type { Agent } from "@atproto/api";
import { LEKSIS_RATING_COLLECTION, parseRatingRecord, ratingRecord } from "@leksis/types";

const where = (did: string, plugin: string) => ({ repo: did, collection: LEKSIS_RATING_COLLECTION, rkey: plugin });

/** Null: none given. Throws when the account's server does not answer. */
export async function ownStars(agent: Agent, did: string, plugin: string): Promise<number | null> {
  try {
    const { data } = await agent.com.atproto.repo.getRecord(where(did, plugin));
    return parseRatingRecord(data.value)?.stars ?? null;
  } catch (err) {
    if ((err as { error?: unknown } | null)?.error === "RecordNotFound") return null;
    throw err;
  }
}

/** `null` takes them back. */
export async function giveStars(agent: Agent, did: string, plugin: string, stars: number | null): Promise<void> {
  if (stars === null) await agent.com.atproto.repo.deleteRecord(where(did, plugin));
  else await agent.com.atproto.repo.putRecord({ ...where(did, plugin), record: { ...ratingRecord(plugin, stars) } });
}
