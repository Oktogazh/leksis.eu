// Calls to the API made as the connected account (ADR-0025). The account's own PDS signs a token
// for one method, good for one request and one minute; the API checks it. It is never kept.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, LEKSIS_SERVICE_DID, type AccountMethod } from "@leksis/types";
import { forgetAccount, HttpError, localState, OfflineError, raw, setAccount } from "./learn-client";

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

/**
 * This browser's learner session is the account's: its votes then weigh by the levels its exercises
 * settled (ADR-0027). Only for those who agreed to it (`practice.ts`). Without an answer, the next save of
 * their progress tries again.
 */
export async function linkAccount(agent: Agent, did: string): Promise<void> {
  if (localState().me?.did === did) return;
  try {
    await setAccount(await authorization(agent, ACCOUNT_METHODS.linkLearner));
  } catch (err) {
    console.warn("learner session not attached to the account:", err);
  }
}

/** None of the account's sessions is its own any more, on any device. Throws when it could not be done. */
export async function unlinkAccount(agent: Agent): Promise<void> {
  await asAccount(agent, ACCOUNT_METHODS.unlinkLearner, "DELETE", "/learn/me/account");
  forgetAccount();
}
