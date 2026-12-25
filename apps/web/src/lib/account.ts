// Calls to the API made as the connected account (ADR-0025). The account's own PDS signs a token
// for one method, good for one request and one minute; the API checks it. It is never kept.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, LEKSIS_SERVICE_DID, type AccountMethod } from "@leksis/types";
import { HttpError, localState, OfflineError, raw, setAccount, undecidedLearner } from "./learn-client";

async function authorization(agent: Agent, method: AccountMethod, signal?: AbortSignal): Promise<string> {
  try {
    const { data } = await agent.com.atproto.server.getServiceAuth({ aud: LEKSIS_SERVICE_DID, lxm: method }, { signal });
    return `Bearer ${data.token}`;
  } catch (err) {
    // An XRPC error has a status; without one, or with 1 (no answer), the PDS was not reached.
    const status = (err as { status?: number }).status ?? 0;
    if (status < 400 || status >= 500) throw new OfflineError("the account's server cannot be reached");
    throw new HttpError(401, err instanceof Error ? err.message : String(err));
  }
}

/** `withSession`: the call is also about what this browser's learner session did. */
export async function asAccount<T>(agent: Agent, method: AccountMethod, verb: string, path: string, body?: unknown, signal?: AbortSignal, withSession = false): Promise<T> {
  return raw<T>(verb, path, body, withSession, { authorization: await authorization(agent, method, signal) });
}

/** As `linkAccount`, before their data is deleted: a session that is not linked would be left behind. Throws. */
export async function linkAll(agent: Agent, did: string): Promise<void> {
  if (localState().me?.did !== did) await setAccount(await authorization(agent, ACCOUNT_METHODS.linkLearner));
}

/**
 * This browser's learner session is the account's (ADR-0032): its votes weigh by the levels its exercises settled, it is
 * in the leaderboards, and the owners of the courses followed here see its name. Never throws: said again with the next
 * save when it could not be.
 */
export async function linkAccount(agent: Agent, did: string): Promise<void> {
  try {
    if (!undecidedLearner()) await linkAll(agent, did);
  } catch (err) {
    console.warn("learner session not attached to the account:", err);
  }
}
