// The sentences of a corpus, for the pages where people translate (`/corpora/…`, ADR-0026).

import type { Agent } from "@atproto/api";
import {
  ACCOUNT_METHODS, CONTRIBUTIONS_LIMIT,
  type ContributionsResponse, type ContributionStatus, type SentenceFilter, type SentenceResponse, type SentencesResponse,
} from "@leksis/types";
import { asAccount } from "./account";
import { raw } from "./learn-client";

export interface SentencesQuery {
  corpus: string;
  language: string;
  /** The language read; the corpus's own when it is not there. */
  from: string;
  filter: SentenceFilter;
  after: number;
  limit: number;
}

export function fetchSentences({ corpus, ...q }: SentencesQuery): Promise<SentencesResponse> {
  const query = new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]));
  return raw("GET", `/corpora/${encodeURIComponent(corpus)}/sentences?${query}`, undefined, false);
}

export const fetchSentence = (corpus: string, language: string, address: number, from: string): Promise<SentenceResponse> =>
  raw("GET", `/corpora/${encodeURIComponent(corpus)}/sentences/${address}?${new URLSearchParams({ language, from })}`, undefined, false);

export async function fetchStatuses(uris: string[]): Promise<ContributionStatus[]> {
  const query = new URLSearchParams(uris.slice(0, CONTRIBUTIONS_LIMIT).map((uri) => ["uri", uri]));
  return (await raw<ContributionsResponse>("GET", `/corpora/contributions?${query}`, undefined, false)).contributions;
}

export const addLanguage = (agent: Agent, corpus: string, language: string): Promise<unknown> =>
  asAccount(agent, ACCOUNT_METHODS.addCorpusLanguage, "PUT", `/corpora/${encodeURIComponent(corpus)}/languages/${encodeURIComponent(language)}`);
