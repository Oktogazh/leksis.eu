// The sentences of a corpus, for the pages where people translate (`/corpora/…`, ADR-0026).

import type { Agent } from "@atproto/api";
import {
  ACCOUNT_METHODS, CONTRIBUTIONS_LIMIT,
  type LevelRange, type CorpusLevelsRequest, type MaintainersRequest, type MaintainersResponse,
  type EditSentencesResponse, type EditView, type DeleteCorpusResponse, type ImportCorpusResponse, type ImportTranslationsResponse, type AddSentenceRequest, type AddSentenceResponse, type OwnCorporaResponse, type CommentsResponse, type JudgeOrder, type JudgeResponse, type SentenceLanguagesResponse, type WorkResponse, type WriteResponse, type WrittenResponse, type ContributionsResponse, type ContributionStatus, type SentenceFilter, type SentenceResponse, type SentencesResponse,
} from "@leksis/types";
import { asAccount } from "./account";
import { HttpError, raw } from "./learn-client";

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

/** The account's server is given this long to vouch for them; the sentence is then read without the weights. */
const VOUCH_MS = 5_000;

/** `from`: null for the corpus's own. `others`: languages to show it in too. `voter`: whose votes to say. `atLeast`: other languages to show, even if not among `others`. `self`: the voter's own agent, to be told what their votes weigh, which is told to nobody else. */
export const fetchSentence = async (corpus: string, language: string, address: number, from: string | null, others: readonly string[] = [], voter: string | null = null, atLeast = 0, self: Agent | null = null): Promise<SentenceResponse> => {
  const query = new URLSearchParams({ language, ...(from && { from }), ...(others.length && { with: others.slice(0, 10).join(",") }), ...(voter && { voter }), ...(atLeast && { atLeast: String(atLeast) }) });
  const path = `/corpora/${encodeURIComponent(corpus)}/sentences/${address}?${query}`;
  if (self && voter) {
    try {
      return await asAccount(self, ACCOUNT_METHODS.getOwnVotes, "GET", path, undefined, AbortSignal.timeout(VOUCH_MS));
    } catch (err) {
      // A login that is over, or a server that does not answer, does not hide the sentence.
      if (err instanceof HttpError && err.status === 404) throw err;
    }
  }
  return raw("GET", path, undefined, false);
};

/** The sentence in every other language that has it. */
export const fetchSentenceLanguages = (corpus: string, language: string, address: number): Promise<SentenceLanguagesResponse> =>
  raw("GET", `/corpora/${encodeURIComponent(corpus)}/sentences/${address}/languages?${new URLSearchParams({ language })}`, undefined, false);

export const fetchWork = (language: string, voter: string | null): Promise<WorkResponse> =>
  raw("GET", `/corpora/work?${new URLSearchParams({ language, ...(voter && { voter }) })}`, undefined, false);

/** Which sentences come next, to write or to judge. Null `corpus`: from any; null `level`: of any difficulty. */
export interface NextQuery {
  language: string;
  corpus: string | null;
  voter: string | null;
  level: number | null;
  order: JudgeOrder;
  after: string | null;
  not: readonly string[];
}
const nextQuery = ({ language, corpus, voter, level, order, after, not }: NextQuery) => ({
  language, order, ...(corpus && { corpus }), ...(voter && { voter }), ...(level !== null && { level: String(level) }), ...(after && { after }), ...(not.length && { not: not.join(",") }),
});
export const fetchJudge = (q: NextQuery): Promise<JudgeResponse> => raw("GET", `/corpora/judge?${new URLSearchParams(nextQuery(q))}`, undefined, false);
export const fetchWrite = (q: NextQuery & { help: readonly string[]; limit: number }): Promise<WriteResponse> =>
  raw("GET", `/corpora/write?${new URLSearchParams({ ...nextQuery(q), limit: String(q.limit), ...(q.help.length && { with: q.help.slice(0, 10).join(",") }) })}`, undefined, false);

/** `help`: the languages to give each sentence in, the first that has it. */
export const fetchWritten = (q: { author: string; language: string; corpus: string | null; help: readonly string[]; before: number | null }): Promise<WrittenResponse> =>
  raw("GET", `/corpora/written?${new URLSearchParams({ author: q.author, language: q.language, ...(q.corpus && { corpus: q.corpus }), ...(q.help.length && { with: q.help.slice(0, 10).join(",") }), ...(q.before !== null && { before: String(q.before) }) })}`, undefined, false);

export async function fetchStatuses(uris: string[]): Promise<ContributionStatus[]> {
  const query = new URLSearchParams(uris.slice(0, CONTRIBUTIONS_LIMIT).map((uri) => ["uri", uri]));
  return (await raw<ContributionsResponse>("GET", `/corpora/contributions?${query}`, undefined, false)).contributions;
}

/** `owner`: the agent of the corpus's owner, who is told of the hidden comments too. */
export const fetchComments = (corpus: string, language: string, address: number, owner: Agent | null): Promise<CommentsResponse> => {
  const path = `/corpora/${encodeURIComponent(corpus)}/sentences/${address}/comments?${new URLSearchParams({ language })}`;
  return owner ? asAccount(owner, ACCOUNT_METHODS.getComments, "GET", path) : raw("GET", path, undefined, false);
};

export const addLanguage = (agent: Agent, corpus: string, language: string): Promise<unknown> =>
  asAccount(agent, ACCOUNT_METHODS.addCorpusLanguage, "PUT", `/corpora/${encodeURIComponent(corpus)}/languages/${encodeURIComponent(language)}`);

export const setClosed = (agent: Agent, corpus: string, closed: boolean): Promise<unknown> =>
  asAccount(agent, ACCOUNT_METHODS.closeCorpus, "PUT", `/corpora/${encodeURIComponent(corpus)}/closed`, { closed });
/** The levels a corpus is for; null for everybody (ADR-0050). */
export const setCorpusLevels = (agent: Agent, corpus: string, levels: LevelRange | null): Promise<CorpusLevelsRequest> =>
  asAccount(agent, ACCOUNT_METHODS.setCorpusLevels, "PUT", `/corpora/${encodeURIComponent(corpus)}/levels`, { levels } satisfies CorpusLevelsRequest);
/** Who may edit the sentences of a plugin besides its owner: all of them, by handle or DID. */
export const setMaintainers = (agent: Agent, plugin: string, maintainers: string[]): Promise<MaintainersResponse> =>
  asAccount(agent, ACCOUNT_METHODS.setMaintainers, "PUT", `/corpora/plugins/${encodeURIComponent(plugin)}/maintainers`, { maintainers } satisfies MaintainersRequest);
export const setCommentHidden = (agent: Agent, corpus: string, uri: string, hidden: boolean): Promise<unknown> =>
  asAccount(agent, ACCOUNT_METHODS.hideComment, "PUT", `/corpora/${encodeURIComponent(corpus)}/comments/hidden`, { uri, hidden });

// ---- the sentences one adds to a corpus of one's own (ADR-0038)

const addedPath = (corpus: string) => `/corpora/${encodeURIComponent(corpus)}/added`;
export const fetchOwnCorpora = (agent: Agent): Promise<OwnCorporaResponse> => asAccount(agent, ACCOUNT_METHODS.getOwnCorpora, "GET", "/corpora/own");
export const addSentence = (agent: Agent, corpus: string, sentence: AddSentenceRequest): Promise<AddSentenceResponse> => asAccount(agent, ACCOUNT_METHODS.addSentence, "POST", addedPath(corpus), sentence);

// ---- the sentences of a corpus of one's own, taken out and put back (ADR-0041)

const editPath = (corpus: string) => `/corpora/${encodeURIComponent(corpus)}/edit`;
/** `languages`: those to read the translations in. */
export const fetchEditSentences = (agent: Agent, corpus: string, { view, search, after, languages }: { view: EditView; search: string; after: number; languages: string[] }): Promise<EditSentencesResponse> =>
  asAccount(agent, ACCOUNT_METHODS.editSentences, "GET", `${editPath(corpus)}?${new URLSearchParams({ view, after: String(after), ...(search && { q: search }), ...(languages.length && { with: languages.join(",") }) })}`);
export const removeSentence = (agent: Agent, corpus: string, address: number): Promise<object> => asAccount(agent, ACCOUNT_METHODS.removeSentence, "DELETE", `${editPath(corpus)}/${address}`);
export const putSentenceBack = (agent: Agent, corpus: string, address: number): Promise<object> => asAccount(agent, ACCOUNT_METHODS.putSentenceBack, "PUT", `${editPath(corpus)}/${address}`);

/** The files of a corpus, by name (ADR-0042): checked only, or written. */
export const importCorpus = (agent: Agent, files: Record<string, string>, check: boolean): Promise<ImportCorpusResponse> =>
  asAccount(agent, ACCOUNT_METHODS.importCorpus, "POST", "/corpora/import", { files, check });

/** Translations for a corpus that is there, one file for each language, by name (ADR-0046): checked only, or written. */
export const importTranslations = (agent: Agent, corpus: string, files: Record<string, string>, check: boolean): Promise<ImportTranslationsResponse> =>
  asAccount(agent, ACCOUNT_METHODS.importTranslations, "POST", `/corpora/${encodeURIComponent(corpus)}/files`, { files, check });

/** A corpus, or a plugin with all it holds. */
export type Deletable = { corpus: string } | { plugin: string };
/** `check`: only what goes with it. */
export const deleteCorpus = (agent: Agent, what: Deletable, check: boolean): Promise<DeleteCorpusResponse> =>
  asAccount(agent, ACCOUNT_METHODS.deleteCorpus, "POST", `/corpora/${"corpus" in what ? encodeURIComponent(what.corpus) : `plugins/${encodeURIComponent(what.plugin)}`}/delete`, { check });
