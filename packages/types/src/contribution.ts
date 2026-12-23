// What people write about a corpus, on their own PDS (ADR-0026): a sentence (`eu.leksis.segment`:
// a translation, or a correction when it is in the sentence's own language) and a preference between
// two versions (`eu.leksis.vote`), and comments on a sentence (`eu.leksis.comment`). Shared by the browser, which writes them, and the API, which
// indexes them. Lexicons: lexicons/eu.leksis.{segment,vote,comment}.json.
//
// A version is named by its text, never by a link: a vote then says by itself what was preferred to
// what, and a text changed after a vote does not keep it.

import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";
import type { EditionState } from "./corpus.js";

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

export interface LeksisVoteRecord {
  $type: typeof LEKSIS_VOTE_COLLECTION;
  /** The language of the versions compared. */
  language: string;
  renders: SentenceRef;
  /** The text preferred. */
  preferred: string;
  /** The text it was compared with; left out when there was only one, to say that it is right. */
  over?: string;
  createdAt: string;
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

export function parseVoteRecord(v: unknown): LeksisVoteRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const [lang, renders, createdAt, preferred] = [language(r.language), parseRef(r.renders), date(r.createdAt), quote(r.preferred)];
  if (r.$type !== LEKSIS_VOTE_COLLECTION || !lang || !renders || !createdAt || !preferred) return null;
  const over = r.over === undefined ? undefined : quote(r.over);
  if (over === null || over === preferred) return null;
  return { $type: LEKSIS_VOTE_COLLECTION, language: lang, renders, preferred, ...(over !== undefined && { over }), createdAt };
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

export function voteRecord(r: { language: string; renders: SentenceRef; preferred: string; over?: string | null; at?: Date }): LeksisVoteRecord {
  return {
    $type: LEKSIS_VOTE_COLLECTION,
    language: normalizeLanguageTag(r.language),
    renders: r.renders,
    preferred: r.preferred,
    ...(r.over ? { over: r.over } : {}),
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
 * The key of a vote's record: the sentence, and the two versions in either order. One account then has
 * one record for each pair: changing one's mind writes over it, and withdrawing needs no search.
 */
export function voteKey(v: Pick<LeksisVoteRecord, "language" | "renders" | "preferred" | "over">): string {
  // cyrb53: only the versions of one sentence must not meet.
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (const c of JSON.stringify([v.preferred, v.over ?? ""].sort())) {
    a = Math.imul(a ^ c.codePointAt(0)!, 2654435761);
    b = Math.imul(b ^ c.codePointAt(0)!, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  const pair = (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  return `${v.renders.corpus}.${v.language}.${v.renders.address}.${pair}`;
}

// ---- choosing ----------------------------------------------------------------------------------

export type Pair = Pick<LeksisVoteRecord, "preferred" | "over">;
type Shown = Pick<SentenceVersion, "text" | "status">;

/** The versions there is a choice between: the one shown, then those that wait. */
export const openVersions = <V extends Shown>(versions: readonly V[]): V[] => versions.filter((v) => v.status === "current" || v.status === "waiting");

/** What choosing `text` says: it is better than the one shown; or, if it is that one, than each that waits. */
export function votesFor(versions: readonly Shown[], text: string): Pair[] {
  const [current, ...waiting] = openVersions(versions);
  if (!current) return [];
  if (text !== current.text) return [{ preferred: text, over: current.text }];
  return waiting.length ? waiting.map((w) => ({ preferred: text, over: w.text })) : [{ preferred: text }];
}

/**
 * An account's votes on what is still open: they are replaced when it changes its mind. Its votes on
 * versions settled before are left alone, as the version shown may be so thanks to them.
 */
export function openVotes<P extends Pair>(versions: readonly Shown[], votes: readonly P[]): P[] {
  const [current, ...waiting] = openVersions(versions);
  if (!current) return [];
  return votes.filter((v) => {
    if (v.over === undefined) return v.preferred === current.text || waiting.some((w) => w.text === v.preferred);
    const other = v.preferred === current.text ? v.over : v.over === current.text ? v.preferred : null;
    return other !== null && waiting.some((w) => w.text === other);
  });
}

/**
 * What an account's votes come to, now: the version it prefers, and the votes that say so, which
 * withdrawing takes back. Once nothing waits, that is the vote that led to the version shown.
 */
export function choiceOf<P extends Pair>(versions: readonly Shown[], votes: readonly P[]): { text: string; votes: P[] } | null {
  const [current, ...waiting] = openVersions(versions);
  if (!current) return null;
  let mine = openVotes(versions, votes);
  // Having said that a text was right says nothing of a version that came later.
  if (waiting.length) mine = mine.filter((v) => v.over !== undefined);
  else if (!mine.length) mine = votes.filter((v) => v.preferred === current.text);
  const last = mine.at(-1);
  return last ? { text: last.preferred, votes: mine } : null;
}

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
  record?: LeksisSegmentRecord | LeksisVoteRecord;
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
  /** English texts of the interface are written in the app's code. */
  | "source-in-code"
  /** After too many others by the same account: in a short time, or on the same sentence. */
  | "too-many"
  | "own-version"
  | "unknown-version";

/** One version of a sentence in one language. */
export interface SentenceVersion {
  text: string;
  /** Who wrote it: accounts, the first one first, or `import`. */
  authors: string[];
  /** The first author's record; null for an imported text. */
  uri: string | null;
  createdAt: string;
  /** `waiting`: proposed, nobody has settled it. `set-aside`: another one was preferred. */
  status: "current" | "waiting" | "set-aside" | "superseded";
  rating: number;
  /** How many other people said it is right. */
  agreements: number;
  /** The language it was translated from; null for a text of the corpus's own language. */
  from: string | null;
  /** What it was translated from says something else now. */
  outdated: boolean;
}

/** One change of the text shown. */
export interface SentenceChange {
  at: string;
  text: string;
  /** The account that wrote it, or `import`. */
  author: string;
  why: "first" | "own" | "agreed" | "owner" | "import";
}

// ---- API ---------------------------------------------------------------------------------------

/** One sentence of a corpus in one language. */
export interface SentenceRow {
  address: number;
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
  /** The current one first, then by rating. */
  versions: SentenceVersion[];
  /** Oldest first. */
  history: SentenceChange[];
  /**
   * The sentence in the languages asked for (`with=fr,cy`), when it has a text there; with `atLeast=3`,
   * completed up to that many by other languages of the corpus.
   */
  others: { language: string; text: string; state: EditionState }[];
  /** Of the corpus: its own language, its licence, who may settle, whether it is closed to changes. */
  sourceLanguage: string;
  licence: string | null;
  owner: string | null;
  closed: boolean;
  /** The votes of the account asked about (`voter=<did>`), oldest first. */
  votes: (Pair & { source: string })[];
  /** What the choice of each version would do, for that account; for a newcomer without `voter`. */
  effects: VersionEffect[];
}

/** What becomes of the sentence if this version is chosen, everything else staying as it is. */
export interface VersionEffect {
  text: string;
  /** This version is then the one shown. */
  shown: boolean;
  /** No other one waits any more. */
  settled: boolean;
}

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

/** POST /corpora/:corpus/sentences/:address/settle, for the corpus's owner. */
export interface SettleRequest {
  language: string;
  /** The version to show, among the present ones. */
  text: string;
}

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
