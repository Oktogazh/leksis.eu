// The leaderboards (ADR-0030). The lists are public. One's own places are told by one's session, one's account, or
// both; appearing in the lists is the account's word alone.

import type { Agent } from "@atproto/api";
import { ACCOUNT_METHODS, type Leaderboard, type LeaderboardPeriod, type LeaderboardResponse, type OwnPlacesResponse } from "@leksis/types";
import { asAccount } from "./account";
import { localState, raw } from "./learn-client";

const query = (period: LeaderboardPeriod, language: string | null): string => `period=${period}${language ? `&language=${encodeURIComponent(language)}` : ""}`;

export const fetchBoard = (list: Leaderboard, period: LeaderboardPeriod, language: string | null): Promise<LeaderboardResponse> =>
  raw("GET", `/leaderboards?list=${list}&${query(period, language)}`, undefined, false);

/** In every list. Null for somebody without an account who never played here. */
export async function fetchOwnPlaces(agent: Agent | null, period: LeaderboardPeriod, language: string | null): Promise<OwnPlacesResponse | null> {
  const path = `/leaderboards/me?${query(period, language)}`;
  if (agent) return asAccount(agent, ACCOUNT_METHODS.getOwnPlaces, "GET", path, undefined, undefined, true);
  return localState().secret ? raw("GET", path) : null;
}

/** Only ever called when they press the button beside what becomes public. */
export const joinLeaderboards = (agent: Agent): Promise<unknown> => asAccount(agent, ACCOUNT_METHODS.joinLeaderboards, "PUT", "/leaderboards/me", undefined, undefined, true);
export const leaveLeaderboards = (agent: Agent): Promise<unknown> => asAccount(agent, ACCOUNT_METHODS.leaveLeaderboards, "DELETE", "/leaderboards/me");
