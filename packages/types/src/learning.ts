// Learning (ADR-0022 §14–19): the exercise documents, the attempts log and the learners of
// the `leksis` database, and the `/learn/*` API contract. None of this is a PDS record: ratings and
// attempts live in ArangoDB. A learner who agrees keeps a copy of where they stand on their PDS
// (progress.ts).

import type { CourseProgress, LearnerCourse } from "./lesson-progress.js";
import type { LearnerProgress } from "./progress.js";
import type { Spelling } from "./spelling.js";

/** What an exercise is built on: a corpus segment, or a dictionary entry's headword (§15). */
export type ItemKind = "segment" | "entry";

export interface ItemRef {
  kind: ItemKind;
  /** `segments` key, or an entry's `entryKey`. */
  key: string;
}

/**
 * The shape of a gap (§14), read off its position since 2026-12-21 (`checkGap` in
 * segmentation.ts): a gap is drawn at random inside one word and always leaves at least one of
 * its letters visible. Positions are Unicode grapheme-cluster indices, `end` exclusive.
 *  - `word-minus-first`: the word after its first letter (the whole word is accepted too);
 *  - `word-part`: any other run of two or more letters of the word;
 *  - `letter`: one letter (one or more graphemes, as Breton c'h) — the only shape in a script written without spaces.
 */
export type MaskKind = "word-minus-first" | "word-part" | "letter";

export const MASK_KINDS: readonly MaskKind[] = ["word-minus-first", "word-part", "letter"];

/** `proven`: well measured. `trial`: still being tried. `failed`: reported, and kept so that it is never made again. No client is told. */
export type MaskState = "proven" | "trial" | "failed";

/** A Glicko-2 rating (ADR-0022 §19). */
export interface Rating {
  r: number;
  rd: number;
  vol: number;
}

/** What a client sends to propose a mask; the server derives the answer from the text. */
export interface MaskProposal {
  kind: MaskKind;
  start: number;
  end: number;
}

export interface Mask extends MaskProposal {
  /** `{kind}:{start}-{end}`: deterministic, so a failed mask is never re-created. */
  id: string;
  /** Accepted answers: the hidden graphemes (for `word-minus-first`, also the whole word). */
  answers: string[];
  rating: Rating;
  /** Rated rounds (wins, half wins, losses). */
  plays: number;
  /** Rounds won outright. */
  correct: number;
  /** Rounds skipped, then found with the translation (until 2026-12-25, also those tried first): rating unchanged. */
  draws: number;
  /** Until v0.57.0, a tally of what the translation said of the gap (ADR-0034). Nothing reads it, and nothing moves it, any more. */
  relevance?: number;
  /** Somebody reported that it can only be guessed (ADR-0047). Never sent to a client, like the rest of this document. */
  irrelevant?: true;
  state: MaskState;
  /** Times a learner contested this mask, whatever the reason; a contested mask fails at once. */
  contested?: number;
  createdAt: string;
}

/** `exercises` document: one per item (§16), key `{s|e}:{item key}`. */
export interface ExerciseDoc {
  _key: string;
  item: ItemRef;
  language: string;
  /** The item's text when the exercise was created (segment keys are content-addressed). */
  text: string;
  masks: Mask[];
  /** Mean rating of the playable (non-failed) masks; null when none. */
  rating: number | null;
  /** Mean RD of the playable masks; null when none. */
  rd: number | null;
  plays: number;
  /** Two learners each contested a mask of the item, not as `alternative`: no round is drawn or played on it. */
  excluded?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `reservations` document: a gap just given to a learner, kept from the others for a minute (ADR-0047). */
export interface ReservationDoc {
  _key: string;
  exercise: string;
  mask: string;
  language: string;
  learner: string;
  /** Seconds since 1970. The database erases it some time after. */
  until: number;
}

/** `itemExclusions` document: an item taken out of play by contests, key = exercise key. */
export interface ItemExclusionDoc {
  _key: string;
  item: ItemRef;
  language: string;
  /** The attempt the excluding contest was made from. */
  attempt: string;
  learner: string;
  createdAt: string;
}

/** What a contest removed: the mask, the whole item (sentence) with it, or nothing (`translation`). */
export type ContestScope = "mask" | "item" | "none";

/**
 * What a learner says is wrong with an exercise, after a right or a wrong answer: their own answer
 * fits too, the sentence is wrong, its translation is wrong, the gap can only be guessed, the gap
 * hides the wrong part of the word. The mask fails at once, except for a wrong translation, which
 * says nothing about it.
 */
export const CONTEST_REASONS = ["alternative", "sentence", "translation", "guess", "misplaced"] as const;
export type ContestReason = (typeof CONTEST_REASONS)[number];

/**
 * A reason as stored on an attempt. Until 2026-12-23 `unfit` covered the sentence and the gap; until
 * 2026-12-22 a gap could be contested as `irrelevant`, and a sentence at once (`scope: "item"`, no
 * reason): both read as `unfit`.
 */
export type StoredContestReason = ContestReason | "unfit" | "irrelevant";

/** POST /learn/attempts/:key/contest body. */
export interface ContestRequest {
  reason: ContestReason;
  /** Leave a lost round as it was rated: the learner has not earned the right to take it back. */
  keep?: boolean;
}

/** POST /learn/attempts/:key/contest → 200. */
export interface ContestResponse {
  /** `item` when another learner had contested another mask of the item, not as `alternative`: the item is excluded. */
  scope: ContestScope;
  /** The learner's rating in the language after this. */
  learner: Rating;
  /** The round was lost, and its rating change was taken back. */
  takenBack: boolean;
}

/** The learner's result of one round, as the server scored it. */
export type AttemptVerdict = "correct" | "almost" | "wrong" | "retry";

/**
 * Those after which the round goes on, with nothing rated. `retry`: missed or skipped, the translation
 * comes with a second try. `almost`: one letter off, from pages opened before 2026-12-24.
 */
export const UNFINISHED: readonly AttemptVerdict[] = ["retry", "almost"];

/** `attempts` document: append-only, one per submitted answer (§17). */
export interface AttemptDoc {
  _key: string;
  exercise: string;
  mask: string;
  learner: string;
  language: string;
  answer: string;
  verdict: AttemptVerdict;
  /** 2: the second try, with the translation (after "almost" on pages opened before 2026-12-24). */
  try: 1 | 2;
  hintShown: boolean;
  hintLanguage: string | null;
  /** 1, 0 or 0.5, half a win; null when nothing was rated (a first try, or a draw). Until 2026-12-25, 0.5 was a score of ½. */
  score: 1 | 0.5 | 0 | null;
  learnerBefore: Rating;
  maskBefore: Rating;
  learnerAfter: Rating;
  maskAfter: Rating;
  /** Certainty weight applied to the learner's update. */
  weight: number;
  algorithm: string;
  /** Client clock, as sent; informative only. */
  playedAt: string | null;
  receivedAt: string;
  /** Set when the learner contested the round. Its rating change was taken back, unless it `stands`. */
  contested?: { scope: ContestScope; reason?: StoredContestReason; at: string; stands?: true };
  /** The mask was proposed with this attempt and created by it (docs "Which gap you play"). */
  created?: boolean;
}

/** One studied language of a learner. */
export interface LearnerLanguage {
  rating: Rating;
  plays: number;
  lastPlayedAt: string | null;
  /** Most recent exercise keys, oldest first (bounded), so the draw avoids repeats. */
  recent: string[];
  /** Scores of the last `successWindow` rated rounds, oldest first. Absent before v0.34.0. */
  outcomes?: number[];
  /**
   * Rounds of the learner's other devices, taken up from their account's record. `plays` counts them
   * too, so those played here are the difference.
   */
  others?: Record<string, { rounds: number; undone: number }>;
  /** Rounds taken back here by a contest. */
  undone?: number;
  /** Rounds still to play before this level, taken up from an account, moves the ratings of gaps. */
  unconfirmed?: number;
}

/** `learners` document: a browser's session, and its account once the learner logged in (ADR-0032). */
export interface LearnerDoc {
  _key: string;
  secretHash: string;
  /** The account it is linked to since its learner logged in (ADR-0032). */
  did: string | null;
  /** Links of before ADR-0032, on sessions not opened since. Only what they hid counts (`apps/api/src/learning/linked.ts`). */
  board?: string | null;
  named?: string | null;
  leftAccount?: string | null;
  /** One rating per studied language (ADR-0022 default: not per hint language). */
  languages: Record<string, LearnerLanguage>;
  /** Languages the learner already knows, offered as hint languages. */
  known: string[];
  /** Languages kept out of the progress page and the language bar. Nothing of theirs is deleted. */
  hidden?: string[];
  /** When each language was last hidden or shown again. Absent for changes made before 2026-12-23. */
  hiddenAt?: Record<string, string>;
  /** This session's name in the account's public record (`ProgressPart`): random, never `_key` or the secret. */
  part?: string;
  /** Per plugin: the last lesson opened, and what was done of each lesson (ADR-0023). */
  courses?: Record<string, CourseProgress>;
  createdAt: string;
}

/** Tunable thresholds of the mask life cycle and the draw, shown by the docs. */
export const LEARNING_SETTINGS = {
  /** The difficulty of a sentence that nothing rates, neither its voters nor its corpus. */
  ungraded: 200,
  /**
   * New gaps of a sentence start over this many points, centred on its difficulty: the lowest for
   * one hidden letter, higher with the share of the word that is hidden.
   */
  gapSpan: 400,
  /** A trial mask becomes proven after this many rated rounds… */
  provenPlays: 5,
  /** …and once its RD is at most this. */
  provenRd: 200,
  /** At most this many masks per exercise document. */
  maxMasks: 40,
  /** A sentence is not given again within this many rounds, or half the language's sentences if that is fewer. */
  recentWindow: 80,
  /** Below this many sentences for somebody's level in a language, play also draws from the corpora made for higher levels, the lowest first. */
  levelSentences: 40,
  /** Rounds during which a mask a learner has played is not relevant for them (longer than `recentWindow`, for small corpora). */
  maskWindow: 200,
  /** Scores of a learner's last rated rounds that are kept: the weight of a round reads them. */
  successWindow: 20,
  /**
   * A level taken up from the learner's account is a claim, since they can edit their record: its RD
   * is raised to how far it moves this session's level, at most this, so that a wrong one is soon
   * corrected.
   */
  takenUpRd: 200,
  /**
   * Until it is confirmed by playing, such a level does not move the gaps' ratings, which everyone
   * shares: one round for this many points of difference, at most `confirmRounds`.
   */
  confirmPoints: 20,
  confirmRounds: 20,
  /** The range played: gaps at most this far from the learner's target. */
  nearMask: 70,
  /** Without such a gap: a sentence whose own rating is at most this far from what suits the learner (`sentenceTarget`), those without a gap first. */
  nearSentence: 90,
  /** A correct answer (not a draw) earns the right to contest one exercise; at most this many banked. */
  maxContests: 3,
  /**
   * The draw aims this far under the learner's rating. Without a translation, 85 % of right answers. With one, half of the
   * misses cost nothing (assumed), ratings settle about 120 points higher, and the first try succeeds 68 to 73 % of the
   * time in the simulations. Points are counted from the real rating.
   */
  targetOffset: 300,
  /**
   * The very first round in a language aims this much lower still, with the easiest gap of its sentence if it makes one, and the next ones less and
   * less, until this many were played (ADR-0052).
   */
  firstEasier: 100,
  firstRounds: 5,
  /**
   * A new gap leans to a hard or an easy choice this share of the time, for its word, its letters and its place (`pickGap`). At
   * level 0 it is always the easy one; the hard one is likelier as the level rises, and the only one from `leanFull` points on.
   */
  leanShare: 0.5,
  leanFull: 1000,
  /** A gap given to a learner is not given to another for this many seconds, unless there is nothing else (ADR-0047). */
  reserveSeconds: 60,
  /** A new gap falls on a word that looks like a name (a capital inside the sentence) this many times as often as on another. */
  nameWeight: 0.05,
} as const;

/** Header carrying the anonymous learner's secret. */
export const LEARNER_SESSION_HEADER = "x-learner-session";

// ---- API contract ----------------------------------------------------------------------

/** POST /learn/sessions → 201. The secret is returned once; the server keeps only its hash. */
export interface LearnerSessionResponse {
  learner: string;
  secret: string;
}

/** GET /learn/me. */
export interface LearnerView {
  learner: string;
  did: string | null;
  known: string[];
  /** Absent from an API older than 2026-12-22. */
  hidden?: string[];
  languages: Record<string, { rating: Rating; plays: number; lastPlayedAt: string | null }>;
  /** Per plugin, the courses added or begun. Absent from an API older than 2026-12-22. */
  courses?: Record<string, LearnerCourse>;
}

/** PUT /learn/me body: the lists sent replace the stored ones, the others are kept. */
export interface LearnerUpdateRequest {
  known?: string[];
  hidden?: string[];
}

/** PUT /learn/me/progress → the learner once the account's progress is taken up, and the same for its record. */
export interface ProgressResponse {
  me: LearnerView;
  progress: LearnerProgress;
}

/** A learner's rating in one language once a round was played. */
export interface RatingPoint {
  at: string;
  r: number;
  rd: number;
}

/** GET /learn/me/history?language= */
export interface RatingHistoryResponse {
  language: string;
  /** Rated rounds played here, those taken back by a contest left out. */
  rounds: number;
  /** Rounds played on the learner's other devices: they are not on the curve, which ends at the common level. */
  elsewhere?: number;
  /** Oldest first. A long history is thinned to the first round and the last one of equal spans of time (`HISTORY_POINTS`). */
  points: RatingPoint[];
}

/** At most this many points in a rating history: about one per pixel of a phone's chart. */
export const HISTORY_POINTS = 300;

/** The item the front builds a round on. */
export interface LearnItem {
  kind: ItemKind;
  key: string;
  language: string;
  text: string;
  /** Corpus and address, for a segment. */
  origin: { corpus: string; address: number } | null;
  /** The sentence's own rating, from its voters or else its corpus, when it has one: new gaps here start around it. */
  difficulty?: number | null;
}

/** The gap of a round, as the learner's browser knows it. */
export interface PlayedGap extends MaskProposal {
  id: string;
  answers: string[];
  rating: Rating;
  /** Kept in the sentence's exercise already: the answer names it. Otherwise the answer proposes it. */
  stored: boolean;
}

/**
 * GET /learn/next?language=&hint=&hintElse=&course=
 *
 * `hint`: the language wanted for the translation. `hintElse`: others separated by commas, taken in
 * their order when the sentence has none in it, then any language there is; without it, `hint` or none.
 *
 * With `ahead=1`, the round is kept for later, offline: nothing is reserved.
 * With `course`, the sentences of the lessons done in that course only. 403: the learner has not
 * added it; 409: no lesson done yet; 404: the lessons done have no sentence left to play.
 */
export interface NextItemResponse {
  item: LearnItem;
  /** The gap to play, chosen here: which others the sentence has, and what is known of them, is not said (ADR-0047). */
  gap: PlayedGap;
  /** A translation of the item, in the first language asked for that has one. */
  hint: { language: string; text: string } | null;
  learner: { rating: Rating; plays: number };
  /** What the gaps of its language follow today (`declareSpelling`). Absent from an API older than v0.50.0. */
  spelling?: Spelling;
}

/**
 * POST /learn/attempts body: a stored mask (`exercise` + `mask`), or a new gap (`item` +
 * `proposal`), created by the round if the round is rated.
 */
export interface AttemptRequest {
  exercise?: string;
  mask?: string;
  item?: ItemRef;
  proposal?: MaskProposal;
  answer: string;
  try?: 1 | 2;
  hintShown?: boolean;
  /**
   * First try only: whether a miss gives a second one, because the learner can then be shown a translation.
   * Absent from pages opened before 2026-12-24, scored by the former rule ("almost" gives a second try).
   */
  retry?: boolean;
  /**
   * Second try only: whether the first one was skipped. Tried and wrong, then right, is half a win. Absent from pages
   * opened before 2026-12-25, whose rounds are scored as if skipped.
   */
  skipped?: boolean;
  hintLanguage?: string | null;
  playedAt?: string;
}

/** POST /learn/attempts → 201. */
export interface AttemptResponse {
  attempt: string;
  exercise: string;
  /** The played mask's id; for a new gap, whether the round stored it. */
  maskId: string;
  stored: boolean;
  verdict: AttemptVerdict;
  score: 1 | 0.5 | 0 | null;
  /** The hidden text, revealed once the round is over (not while a second try is left). */
  solution: string | null;
  learner: { before: Rating; after: Rating; weight: number };
  mask: { before: Rating; after: Rating };
}
