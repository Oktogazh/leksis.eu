// Calls to the API made as the connected account (ADR-0025). The account's own PDS signs a token
// for one method, good for one request and one minute; the API checks it. It is never kept.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, LEKSIS_SERVICE_DID, type AccountMethod } from "@leksis/types";
import { HttpError, localState, OfflineError, raw, setAccount } from "./learn-client";

async function authorization(agent: Agent, method: AccountMethod): Promise<string> {
  try {
    const { data } = await agent.com.atproto.server.getServiceAuth({ aud: LEKSIS_SERVICE_DID, lxm: method });
    return `Bearer ${data.token}`;
  } catch (err) {
    // An XRPC error has a status; without one, or with 1 (no answer), the PDS was not reached.
    const status = (err as { status?: number }).status ?? 0;
    if (status < 400 || status >= 500) throw new OfflineError("the account's server cannot be reached");
    throw new HttpError(401, err instanceof Error ? err.message : String(err));
  }
}

export async function asAccount<T>(agent: Agent, method: AccountMethod, verb: string, path: string, body?: unknown): Promise<T> {
  return raw<T>(verb, path, body, false, { authorization: await authorization(agent, method) });
}

/**
 * This browser's learner session is the account's: its votes then weigh by the levels its exercises
 * settled (ADR-0027). Only for those who agreed to save their progress on their account. Without an
 * answer, the next exchange of progress tries again.
 */
export async function linkAccount(agent: Agent, did: string): Promise<void> {
  if (localState().me?.did === did) return;
  try {
    await setAccount(await authorization(agent, ACCOUNT_METHODS.linkLearner));
  } catch (err) {
    console.warn("learner session not attached to the account:", err);
  }
}

export async function unlinkAccount(): Promise<void> {
  if (localState().me?.did) await setAccount(null);
}
