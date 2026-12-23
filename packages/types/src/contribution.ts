// What people write about a corpus, on their own PDS (ADR-0026): a sentence (`eu.leksis.segment`:
// a translation, or a correction when it is in the sentence's own language) and a preference between
// two versions (`eu.leksis.vote`). Shared by the browser, which writes them, and the API, which
// indexes them. Lexicons: lexicons/eu.leksis.segment.json and eu.leksis.vote.json.
//
// A version is named by its text, never by a link: a vote then says by itself what was preferred to
// what, and a text changed after a vote does not keep it.

import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";
import type { EditionState } from "./corpus.js";

export const LEKSIS_SEGMENT_COLLECTION = "eu.leksis.segment";
export const LEKSIS_VOTE_COLLECTION = "eu.leksis.vote";

/** Longest text, as in the lexicon. The longest sentence of FLORES has 597 characters. */
export const SEGMENT_MAX_GRAPHEMES = 2000;
export const SEGMENT_MAX_BYTES = 20_000;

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

// ---- checking -----------------------------------------------------------------------------------

/** Why a text cannot be a segment. */
export type SegmentTextProblem = "empty" | "too-long" | "not-one-line" | "forbidden-characters";

/** A typed text as it is stored: no space around, one form for each accented letter. */
export const cleanSegmentText = (text: string): string => text.normalize("NFC").trim();

const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const tooLong = (text: string): boolean => {
  if (text.length <= SEGMENT_MAX_GRAPHEMES) return false;
  if (text.length > SEGMENT_MAX_BYTES || new TextEncoder().encode(text).length > SEGMENT_MAX_BYTES) return true;
  return [...graphemes.segment(text)].length > SEGMENT_MAX_GRAPHEMES;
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

/** GET /corpora/:corpus/sentences/:address?language=&from=&with= */
export interface SentenceResponse extends SentenceRow {
  corpus: string;
  language: string;
  /** Two before and two after, in the corpus's order. */
  neighbours: SentenceRow[];
  /** The current one first, then by rating. */
  versions: SentenceVersion[];
  /** Oldest first. */
  history: SentenceChange[];
  /** The sentence in the languages asked for (`with=fr,cy`), when it has a text there. */
  others: { language: string; text: string; state: EditionState }[];
}

/** What became of a record. */
export interface ContributionStatus {
  uri: string;
  /** `unknown`: not received yet, or never written. */
  state: "unknown" | "indexed" | "refused" | "removed";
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
