// What people write about a corpus, on their own PDS (ADR-0026, ADR-0027): a sentence (`eu.leksis.segment`:
// a translation, or a correction when it is in the sentence's own language), a vote for or against one
// version of it (`eu.leksis.vote`), and comments on a sentence (`eu.leksis.comment`). Shared by the browser, which
// writes them, and the API, which indexes them. Lexicons: lexicons/eu.leksis.{segment,vote,comment}.json.
//
// A version is named by its text, never by a link: a text changed after a vote does not keep it.

import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";
import type { EditionState, LevelRange } from "./corpus.js";

export const LEKSIS_SEGMENT_COLLECTION = "eu.leksis.segment";
export const LEKSIS_VOTE_COLLECTION = "eu.leksis.vote";
export const LEKSIS_COMMENT_COLLECTION = "eu.leksis.comment";

/** Longest text, as in the lexicon. The longest sentence of FLORES has 597 characters. */
export const SEGMENT_MAX_GRAPHEMES = 2000;
export const SEGMENT_MAX_BYTES = 20_000;
export const COMMENT_MAX_GRAPHEMES = 1000;
export const COMMENT_MAX_BYTES = 10_000;

/** The sentence a text renders: its place in a corpus, and the text that was read there. */
export interface SentenceRef {
  /** Corpus id, `flores200`. */
  corpus: string;
  /** The sentence's number in the corpus, the same in every language. */
  address: number;
  /** The language it was read in. */
  language: string;
  /** What was read. Once the sentence says something else, the translation is to verify again. */
  text: string;
  /** For readers outside Leksis: the corpus's page, and the sentence's own name upstream (`dev 12`). */
  url?: string;
  label?: string;
}

export interface LeksisSegmentRecord {
  $type: typeof LEKSIS_SEGMENT_COLLECTION;
  text: string;
  language: string;
  renders: SentenceRef;
  /** The text shown in `language` when this one was written, if there was one. */
  replaces?: string;
  createdAt: string;
}

/** For or against one version of a sentence. */
export type VoteSide = "for" | "against";

export interface LeksisVoteRecord {
  $type: typeof LEKSIS_VOTE_COLLECTION;
  /** The language of the version. */
  language: string;
  renders: SentenceRef;
  /** The version voted on, by its text. */
  text: string;
  vote: VoteSide;
  createdAt: string;
}

/**
 * A vote as written up to v0.40.0: one text over another, or alone to say that it is right. It counts as
 * a vote for the text preferred, and says nothing against the other one (ADR-0027). Never written any more.
 */
export interface FormerVoteRecord extends Omit<LeksisVoteRecord, "text" | "vote"> {
  preferred: string;
  over?: string;
}

/** What someone says about a sentence and its versions in one language. Plain text, never interpreted. */
export interface LeksisCommentRecord {
  $type: typeof LEKSIS_COMMENT_COLLECTION;
  text: string;
  /** The language discussed. */
  language: string;
  about: SentenceRef;
  createdAt: string;
}

// ---- checking -----------------------------------------------------------------------------------

/** Why a text cannot be a segment. */
export type SegmentTextProblem = "empty" | "too-long" | "not-one-line" | "forbidden-characters";

/** A typed text as it is stored: no space around, one form for each accented letter. */
export const cleanSegmentText = (text: string): string => text.normalize("NFC").trim();

const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const tooLong = (text: string, maxGraphemes = SEGMENT_MAX_GRAPHEMES, maxBytes = SEGMENT_MAX_BYTES): boolean => {
  if (text.length <= maxGraphemes) return false;
  if (text.length > maxBytes || new TextEncoder().encode(text).length > maxBytes) return true;
  return [...graphemes.segment(text)].length > maxGraphemes;
};

/** Check a text someone wrote. Null when it can be stored. */
export function segmentTextProblem(text: string): SegmentTextProblem | null {
  if (tooLong(text)) return "too-long";
  if (/[\n\r\u2028\u2029]/.test(text)) return "not-one-line";
  // Control characters, and the marks that reorder what is around them.
  if (/[\p{Cc}\p{Cs}\p{Co}\p{Cn}\u202A-\u202E\u2066-\u2069]/u.test(text)) return "forbidden-characters";
  if (!/[^\p{Z}\p{Cf}\p{M}]/u.test(text)) return "empty";
  return null;
}

/** A typed comment as it is stored: one empty line at most between two others. */
export const cleanCommentText = (text: string): string => text.normalize("NFC").replace(/\r\n?|[\u2028\u2029]/g, "\n").replaceAll("\t", " ").replace(/\n\s*\n/g, "\n\n").trim();

/** Check a cleaned comment. Null when it can be stored. */
export function commentTextProblem(text: string): Exclude<SegmentTextProblem, "not-one-line"> | null {
  if (tooLong(text, COMMENT_MAX_GRAPHEMES, COMMENT_MAX_BYTES)) return "too-long";
  // Its lines are looked at as one: only the line break is allowed besides what a sentence may hold.
  return segmentTextProblem(text.replaceAll("\n", " ")) as Exclude<SegmentTextProblem, "not-one-line"> | null;
}

const CORPUS_ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

/** A text quoted as it was read: imported ones may hold what nobody could write today. */
const quote = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" && !/\p{Cs}/u.test(v) && !tooLong(v) ? v : null);

/** A language a sentence can be in: a well-formed tag that names one. */
export function isContributionLanguage(tag: string): boolean {
  return tag.length <= 35 && isValidLanguageTag(tag) && !/^(?:und|mul|mis|zxx)(?:-|$)/.test(normalizeLanguageTag(tag));
}

const language = (v: unknown): string | null => (typeof v === "string" && isContributionLanguage(v) ? normalizeLanguageTag(v) : null);

function parseRef(v: unknown): SentenceRef | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const lang = language(r.language);
  const text = quote(r.text);
  if (typeof r.corpus !== "string" || !CORPUS_ID_RE.test(r.corpus) || !lang || !text) return null;
  if (typeof r.address !== "number" || !Number.isSafeInteger(r.address) || r.address < 1) return null;
  return { corpus: r.corpus, address: r.address, language: lang, text };
}

const date = (v: unknown): string | null => (typeof v === "string" && v.length <= 64 && !Number.isNaN(Date.parse(v)) ? v : null);

/** Read a record from a PDS, where anything may be stored; null when it is not one. */
export function parseSegmentRecord(v: unknown): LeksisSegmentRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const [lang, renders, createdAt] = [language(r.language), parseRef(r.renders), date(r.createdAt)];
  if (r.$type !== LEKSIS_SEGMENT_COLLECTION || !lang || !renders || !createdAt) return null;
  if (typeof r.text !== "string" || r.text !== r.text.trim() || segmentTextProblem(r.text)) return null;
  const replaces = r.replaces === undefined ? undefined : quote(r.replaces);
  if (replaces === null) return null;
  return { $type: LEKSIS_SEGMENT_COLLECTION, text: r.text, language: lang, renders, ...(replaces !== undefined && { replaces }), createdAt };
}

/** Read a vote, whichever way it was written: a former one is given as a vote for the text it preferred. */
export function parseVoteRecord(v: unknown): LeksisVoteRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const former = r.text === undefined && r.vote === undefined;
  const [lang, renders, createdAt, text] = [language(r.language), parseRef(r.renders), date(r.createdAt), quote(former ? r.preferred : r.text)];
  if (r.$type !== LEKSIS_VOTE_COLLECTION || !lang || !renders || !createdAt || !text) return null;
  const vote = former ? "for" : r.vote;
  if (vote !== "for" && vote !== "against") return null;
  if (former && r.over !== undefined && (quote(r.over) === null || r.over === text)) return null;
  return { $type: LEKSIS_VOTE_COLLECTION, language: lang, renders, text, vote, createdAt };
}

export function parseCommentRecord(v: unknown): LeksisCommentRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const [lang, about, createdAt] = [language(r.language), parseRef(r.about), date(r.createdAt)];
  if (r.$type !== LEKSIS_COMMENT_COLLECTION || !lang || !about || !createdAt) return null;
  if (typeof r.text !== "string" || r.text.length > COMMENT_MAX_BYTES) return null;
  // Another app may leave more empty lines than ours does.
  const text = cleanCommentText(r.text);
  if (commentTextProblem(text)) return null;
  return { $type: LEKSIS_COMMENT_COLLECTION, text, language: lang, about, createdAt };
}

// ---- writing -----------------------------------------------------------------------------------

/** The record of a translation or correction. Check the text with `segmentTextProblem` first. */
export function segmentRecord(r: { text: string; language: string; renders: SentenceRef; replaces?: string | null; at?: Date }): LeksisSegmentRecord {
  return {
    $type: LEKSIS_SEGMENT_COLLECTION,
    text: cleanSegmentText(r.text),
    language: normalizeLanguageTag(r.language),
    renders: r.renders,
    ...(r.replaces ? { replaces: r.replaces } : {}),
    createdAt: (r.at ?? new Date()).toISOString(),
  };
}

export function voteRecord(r: { language: string; renders: SentenceRef; text: string; vote: VoteSide; at?: Date }): LeksisVoteRecord {
  return {
    $type: LEKSIS_VOTE_COLLECTION,
    language: normalizeLanguageTag(r.language),
    renders: r.renders,
    text: r.text,
    vote: r.vote,
    createdAt: (r.at ?? new Date()).toISOString(),
  };
}

/** The record of a comment. Check the text with `commentTextProblem` first. */
export function commentRecord(r: { text: string; language: string; about: SentenceRef; at?: Date }): LeksisCommentRecord {
  return {
    $type: LEKSIS_COMMENT_COLLECTION,
    text: cleanCommentText(r.text),
    language: normalizeLanguageTag(r.language),
    about: r.about,
    createdAt: (r.at ?? new Date()).toISOString(),
  };
}

/**
 * The key of a vote's record: the sentence and the version. One account then has one record for each
 * version: changing one's mind writes over it, and withdrawing needs no search. It is also the key a
 * former vote had when it said that this text was right.
 */
export function voteKey(v: Pick<LeksisVoteRecord, "language" | "renders" | "text">): string {
  // cyrb53: only the versions of one sentence must not meet.
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of JSON.stringify(["", v.text])) {
    a = Math.imul(a ^ c.codePointAt(0)!, 2654435761);
    b = Math.imul(b ^ c.codePointAt(0)!, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const hash = (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  return `${v.renders.corpus}.${v.language}.${v.renders.address}.${hash}`;
}

// ---- what a vote weighs ------------------------------------------------------------------------

/** ADR-0027 §2. */
export const VOTES = {
  /** The weight is `10^(level / scale) − 1`: 1 at 120, 9.7 at 412, 99 at 800. */
  scale: 400,
  /** The weight as long as exercises have not settled the person's level. */
  unsettled: 1,
  /** A level is settled once its RD is at most this: 15 to 60 exercises for most people. */
  settledRd: 110,
} as const;

/** What a vote weighs, given its author's level when it was received; null: not settled then. */
export const voteWeight = (level: number | null): number => (level === null ? VOTES.unsettled : 10 ** (Math.max(0, level) / VOTES.scale) - 1);

/** The versions there is a choice between: the one shown, then the others, the best first. */
export const openVersions = <V extends Pick<SentenceVersion, "status">>(versions: readonly V[]): V[] => versions.filter((v) => v.status === "current" || v.status === "waiting");

// ---- documents ---------------------------------------------------------------------------------

/** `contributions` document: the copy of one record. Everything else here is computed from them. */
export interface ContributionDoc {
  _key: string;
  uri: string;
  did: string;
  /** Milliseconds: when the network announced this version of the record, not what it claims. */
  at: number;
  /** The record is gone from its author's PDS. Nothing of it is kept but its address. */
  removed?: true;
  /** Not deleted but refused, and why; nothing of it is kept either. */
  refused?: ContributionRefusal;
  cid?: string;
  /** `{corpus}.{language}.{address}`, a `sentenceVersions` key. */
  sentence?: string;
  language?: string;
  /**
   * The author's level in this language when the record was received, as exercises had settled it; null
   * when they had not. Never changed afterwards, so that a vote keeps its weight. Absent from the
   * records received before votes had weights: as null.
   */
  level?: number | null;
  record?: LeksisSegmentRecord | LeksisVoteRecord | FormerVoteRecord;
}

/** `comments` document: the copy of one comment. */
export interface CommentDoc {
  _key: string;
  uri: string;
  did: string;
  /** Milliseconds: when the network announced this version of the record. */
  at: number;
  /** Milliseconds: when its first version arrived. Comments are shown in this order. */
  first?: number;
  cid?: string;
  /** Gone from its author's PDS, or refused: nothing of it is kept but its address. */
  removed?: true;
  refused?: ContributionRefusal;
  corpus?: string;
  /** `{corpus}.{language}.{address}`. */
  sentence?: string;
  text?: string;
  /** The corpus's owner hid it. Kept whatever its author does to the record. */
  hidden?: { by: string; at: string } | null;
}

/** Why a record that is well formed has no effect. */
export type ContributionRefusal =
  | "invalid"
  | "unknown-sentence"
  /** The corpus was closed to changes. */
  | "closed"
  /** An interface text that lost a mark such as `{{count}}`, or has one too many. */
  | "placeholders"
  /** After too many others by the same account: in a short time, or on the same sentence. */
  | "too-many"
  /** A vote on a text nobody wrote, or that was withdrawn. */
  | "unknown-version";

/** One version of a sentence in one language. */
export interface SentenceVersion {
  text: string;
  /** Who wrote it: accounts, the first one first, or `import`. */
  authors: string[];
  /** The first author's record; null for an imported text. */
  uri: string | null;
  createdAt: string;
  /**
   * `current`: the highest, shown, and used in exercises unless it is below 0. `waiting`: another one, whatever
   * its score. `set-aside`: made for an English text of the app that says something else now. `superseded`:
   * only the files of the corpus had it, and they have another now.
   */
  status: "current" | "waiting" | "set-aside" | "superseded";
  /** Votes for less votes against, each with its weight; one decimal. */
  score: number;
  /** How many people besides its author are for it. */
  agreements: number;
  /** The language it was translated from; null for a text of the corpus's own language. */
  from: string | null;
  /** What it was translated from says something else now. */
  outdated: boolean;
  /** The text of the same language it was written from, when there was one. */
  replaces?: string;
}

/** One change of the text shown. */
export interface SentenceChange {
  at: string;
  text: string;
  /** The account that wrote it, or `import`. */
  author: string;
  why: "first" | "agreed" | "import";
}

// ---- API ---------------------------------------------------------------------------------------

/** One sentence of a corpus in one language. */
export interface SentenceRow {
  address: number;
  /** The difficulty its files give it, or give its source; null without one. That of its voters is not told: with a single one, it is their level. Absent from an API older than v0.58.0. */
  difficulty?: number | null;
  label: string | null;
  /** In the language asked for, else in the corpus's own: see `language`. */
  source: { language: string; text: string };
  /** Null: to translate. */
  text: string | null;
  state: EditionState;
  outdated: boolean;
  disputed: boolean;
}

export const SENTENCE_FILTERS = ["all", "to-translate", "to-verify", "disputed"] as const;
export type SentenceFilter = (typeof SENTENCE_FILTERS)[number];

/** GET /corpora/:corpus/sentences?language=&from=&filter=&after=&limit= */
export interface SentencesResponse {
  corpus: string;
  language: string;
  from: string;
  /** False: the corpus does not have this language yet, so all its sentences are to translate. */
  added: boolean;
  /** How many match the filter in all. */
  total: number;
  sentences: SentenceRow[];
  /** Send it as `after` for the following ones; null at the end. */
  next: number | null;
}

/** GET /corpora/:corpus/sentences/:address?language=&from=&with=&voter= */
export interface SentenceResponse extends SentenceRow {
  corpus: string;
  language: string;
  /** Two before and two after, in the corpus's order. */
  neighbours: SentenceRow[];
  /** The current one first, then by score. */
  versions: SentenceVersion[];
  /** Oldest first. */
  history: SentenceChange[];
  /**
   * The sentence in the languages asked for (`with=fr,cy`), when it has a text there; with `atLeast=3`,
   * completed up to that many by other languages of the corpus.
   */
  others: { language: string; text: string; state: EditionState }[];
  /** How many languages have it, besides this one. */
  languages: number;
  /** Of the corpus: its own language, its licence, who may settle, whether it is closed to changes. */
  sourceLanguage: string;
  licence: string | null;
  owner: string | null;
  closed: boolean;
  /** What the account asked about (`voter=<did>`) said that counts, oldest first. */
  votes: AccountVote[];
  /**
   * What a vote of that account would weigh now; without `voter`, a newcomer's. It tells the person's level,
   * so it is absent unless the account itself asks (`ACCOUNT_METHODS.getOwnVotes`), as `votes[].weight` is.
   */
  weight?: number;
  /**
   * Always empty. A page still open on v0.40.0 reads it and stops without it: to be taken out in the release after v0.41.0.
   */
  effects: [];
}

/**
 * What one account said for or against a version. `uri`: the record that says it, to delete a vote. Several
 * may be about one text: the last one counts.
 */
export interface AccountVote {
  uri: string;
  text: string;
  vote: VoteSide;
  /** What it adds to the score, or takes from it: fixed when it was received. For the account itself only. */
  weight?: number;
  /** It is the text they wrote, which counts as a vote for it, and not a vote. */
  written?: true;
}

/** GET /corpora/work?language=&voter= : what is left to do in a language, by corpus. */
export interface WorkResponse {
  language: string;
  /** Those open to this account. Their sums are the line "Any". */
  corpora: {
    corpus: string;
    title: string;
    /** How many sentences the corpus has for this language. */
    total: number;
    /** Those without a text. */
    toWrite: number;
    /** Those with a text that this account has said nothing of, or that got another version since. */
    toJudge: number;
    /** Its owner asks for it before the others, and some of it is left: "Any" gives its sentences first. */
    first?: true;
  }[];
}

/** How the next sentence to judge or to write is chosen (ADR-0044 §3). The docs read these numbers. */
export const CHOICE = {
  /** A sentence is near somebody's level within this many points. */
  near: 200,
  /** The one given is drawn among this many of the nearest, so that two people do not get the same. */
  among: 10,
  /** One in this many is drawn from all that is left: nothing stays unseen. */
  anywhere: 5,
  /** Two versions are close within this many points. */
  close: 3,
  /**
   * How often each kind comes, against the others there are. `close`: several versions with near scores; `several`: with
   * far ones; `unchecked`: one version nobody but its author is for; `checked`: one version that was checked.
   */
  odds: { close: 8, several: 4, unchecked: 2, checked: 1 },
} as const;

export const JUDGE_ORDERS = ["mixed", "text"] as const;
export type JudgeOrder = (typeof JUDGE_ORDERS)[number];

/**
 * GET /corpora/judge?language=&corpus=&voter=&level=&order=&after=&not= : a sentence to judge. Without
 * `corpus`, from any; without `level`, of any difficulty. `not`: `corpus.address`, those just skipped.
 * With `order=text`, the first one after `after` (`corpus.address`), the corpora in the order of `work`.
 */
export interface JudgeResponse {
  next: { corpus: string; address: number } | null;
  /** How many there are to judge, this one included. */
  left: number;
}
export const JUDGE_SKIP_LIMIT = 100;

/** A sentence to write in a language, and what helps to know what it means. */
export interface ToWrite {
  corpus: string;
  address: number;
  label: string | null;
  licence: string | null;
  sourceLanguage: string;
  /** In the languages asked for, in their order; in the corpus's own when it has none of them. */
  texts: { language: string; text: string }[];
  /** How many languages have it, besides the one written: see `/sentences/:address/languages`. */
  languages: number;
  /** The text it has in the language written, when it is given to be said better; null when it has none. */
  text: string | null;
}

/**
 * GET /corpora/write?language=&corpus=&voter=&level=&order=&after=&not=&with=&limit= : sentences to write,
 * several so that one can go on without a network. The rest as for `judge`.
 */
export interface WriteResponse {
  next: ToWrite[];
  /** How many have no text. When there are none, `next` holds sentences to say better. */
  left: number;
}
export const WRITE_AHEAD_LIMIT = 10;

/** GET /corpora/:corpus/sentences/:address/languages?language= : the sentence in every other language that has it. */
export interface SentenceLanguagesResponse {
  languages: { language: string; text: string }[];
}

/**
 * GET /corpora/written?author=&language=&corpus=&with=&before= : what an account wrote, the last first.
 * `with=fr,cy`: the languages to give each sentence in.
 */
export interface WrittenResponse {
  texts: {
    uri: string;
    corpus: string;
    address: number;
    language: string;
    /** The sentence in the first of the languages asked for that has it, else in the corpus's own; null when only this one has it. */
    source: { language: string; text: string } | null;
    text: string;
    at: string;
    /** Null when it was refused: `reason` says why. */
    version: Pick<SentenceVersion, "status" | "score"> | null;
    reason?: ContributionRefusal;
    /** The text shown now, when it is another one. Null too when none is, every version being below 0. */
    shown: string | null;
  }[];
  /** Send it as `before` for the following ones; null at the end. */
  next: number | null;
}
export const WRITTEN_PAGE = 50;

/** What became of a record. */
export interface ContributionStatus {
  uri: string;
  /** `unknown`: not received yet, or never written. */
  state: "unknown" | "indexed" | "refused" | "removed";
  /** Which version of the record this is about: a vote can be written over. */
  cid?: string;
  reason?: ContributionRefusal;
  /** For a segment: whether its text is the one shown, waits, or was replaced. */
  version?: SentenceVersion["status"];
}

/** GET /corpora/contributions?uri=&uri= */
export interface ContributionsResponse {
  contributions: ContributionStatus[];
}
export const CONTRIBUTIONS_LIMIT = 50;

/** One comment on a sentence, as served. */
export interface CommentView {
  uri: string;
  author: string;
  text: string;
  createdAt: string;
  /** Said to the corpus's owner alone: nobody else is served a hidden comment. */
  hidden?: true;
}

/**
 * GET /corpora/:corpus/sentences/:address/comments?language= : oldest first, the latest
 * `COMMENTS_LIMIT` when there are more. With the account token of the corpus's owner, the hidden ones too.
 */
export interface CommentsResponse {
  comments: CommentView[];
  total: number;
}
export const COMMENTS_LIMIT = 200;

/** PUT /corpora/:corpus/comments/hidden, for the corpus's owner. */
export interface HideCommentRequest {
  uri: string;
  hidden: boolean;
}

// ---- sentences a corpus's owner adds in the app (ADR-0038)

/** Their addresses come after this one, which no file may reach: an import never meets them. */
export const ADDED_AFTER = 1_000_000;
/** The longest name of a page, in characters. */
export const PAGE_MAX_LENGTH = 100;

/** One of the corpora an account may edit, in answer to GET /corpora/own. */
export interface OwnCorpus {
  key: string;
  title: string;
  sourceLanguage: string;
  languages: string[];
  /** It is theirs. False: its owner lets them edit it (`PluginDoc.maintainers`). */
  owner: boolean;
}
export interface OwnCorporaResponse {
  corpora: OwnCorpus[];
}

/** PUT /corpora/:corpus/levels: null for everybody. */
export interface CorpusLevelsRequest {
  levels: LevelRange | null;
}

/** Accounts a plugin's owner may let edit its sentences. */
export const MAX_MAINTAINERS = 20;
/** PUT /corpora/plugins/:plugin/maintainers: all of them, each a handle or a DID. The answer gives their DIDs. */
export interface MaintainersRequest {
  maintainers: string[];
}
export interface MaintainersResponse {
  maintainers: string[];
}

/** POST /corpora/:corpus/added */
export interface AddSentenceRequest {
  text: string;
  /** By language, other than the corpus's own. */
  translations?: Record<string, string>;
  /** Where it comes from: a page, a verse. */
  page?: string;
}
export interface AddSentenceResponse {
  address: number;
}
/** What the owner of a corpus looks at: every sentence, those people wrote on, those added in the app, those taken out (ADR-0041). */
export const EDIT_VIEWS = ["all", "contributed", "added", "removed"] as const;
export type EditView = (typeof EDIT_VIEWS)[number];
/** Sentences in one answer. */
export const EDIT_LIMIT = 50;
export interface EditSentence {
  address: number;
  text: string;
  page: string | null;
  /** In the languages asked for, or in one the corpus has when it has none of them. */
  translations: Record<string, string>;
  /** What people did with it, one line per language, the busiest first; empty when nobody did anything. */
  people: SentencePeople[];
}
/** What people wrote about a sentence in one language. Only what counts: nothing refused or withdrawn. */
export interface SentencePeople {
  language: string;
  /** Texts written by people, not those of the files. */
  written: number;
  for: number;
  against: number;
  comments: number;
}
/**
 * GET /corpora/:corpus/edit?view=&q=&after=&with=: in the order of the corpus, the last added or taken out first in the two
 * other views. `after`: how many to skip.
 */
export interface EditSentencesResponse {
  corpus: OwnCorpus;
  sentences: EditSentence[];
  /** Of all those found, not only the ones listed. */
  total: number;
}

// ---- a corpus brought in from the app (ADR-0042)

/** POST /corpora/import: the files of a corpus, by name: `manifest.json` and one `.jsonl` for each language. */
export interface ImportCorpusRequest {
  files: Record<string, string>;
  /** `true`: say what they hold and what is wrong, write nothing. */
  check: boolean;
}
/** The largest import, in bytes. */
export const IMPORT_MAX_BYTES = 10 * 1024 * 1024;
export interface ImportCorpusResponse {
  /** What is wrong, in the words of the importer. Nothing is written as long as there is something. */
  errors: string[];
  warnings: string[];
  /** Null when the files cannot be read as a corpus. */
  corpus: { key: string; plugin: string; title: string; version: string; languages: string[]; sentences: number; visibility: "public" | "private" } | null;
  /** The account has this corpus already: its files are replaced, what people wrote stays. */
  replaces: boolean;
  written: boolean;
}

/** POST /corpora/:corpus/files: translations of a corpus that is there, by name: `br.jsonl` for Breton (ADR-0046). */
export interface ImportTranslationsRequest {
  files: Record<string, string>;
  /** `true`: say what they hold and what is wrong, write nothing. */
  check: boolean;
}
export interface ImportedLanguage {
  language: string;
  /** The corpus did not have it. */
  new: boolean;
  /** Sentences that had no translation. */
  added: number;
  /** Those whose text the file changes. */
  changed: number;
  same: number;
  /** Among them, those people wrote or voted on: the file's text goes beside theirs. */
  contributed: number;
  /** Sentences of the corpus the file leaves without a translation. */
  missing: number;
}
export interface ImportTranslationsResponse {
  /** What is wrong, as in `ImportCorpusResponse`. */
  errors: string[];
  languages: ImportedLanguage[];
  written: boolean;
}

/** POST /corpora/:corpus/delete, and POST /corpora/plugins/:plugin/delete (ADR-0046). */
export interface DeleteCorpusRequest {
  /** `true`: say what goes, delete nothing. */
  check: boolean;
}
export interface DeleteCorpusResponse {
  /** The titles of what goes. */
  corpora: string[];
  /** The plugin goes too: null when it stays, with its other corpora or its course. */
  plugin: string | null;
  /** Its published course, when it goes too. */
  course: { lessons: number; learners: number; ratings: number } | null;
  sentences: number;
  languages: number;
  /** Texts, votes and comments of people on these sentences. */
  written: number;
  votes: number;
  comments: number;
  /** Courses that stay and practise on these sentences: as long as there is one, nothing can be deleted. */
  usedBy: string[];
  /** It is one of those that come with Leksis: the next version brings it back. */
  shipped: boolean;
  deleted: boolean;
}
