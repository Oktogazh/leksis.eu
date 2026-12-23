// Learning (ADR-0022 §14–19): the exercise documents, the attempts log and the learners of
// the `leksis` database, and the `/learn/*` API contract. None of this is a PDS record: ratings and
// attempts live in ArangoDB. A learner who agrees keeps a copy of where they stand on their PDS
// (progress.ts).

import type { CourseProgress, LearnerCourse } from "./lesson-progress.js";
import type { LearnerProgress } from "./progress.js";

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

/** `proven`: playable and relevant. `trial`: still being tried. `failed`: kept only as "do not retry". */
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
  /** Rated rounds (wins, half points, losses). */
  plays: number;
  /** Rounds won outright. */
  correct: number;
  /** Rounds found only with the translation shown: rating unchanged. */
  draws: number;
  /**
   * Relevance tally (ADR-0021 scoring, kept): −1 for a round found only with the translation,
   * +1 for a round missed even with it. A mask too low here is guessed, not known: it fails.
   */
  relevance: number;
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
  /** Mean rating of the playable (non-failed) masks; null when none. Drives the next-item draw. */
  rating: number | null;
  /** Mean RD of the playable masks; null when none. */
  rd: number | null;
  plays: number;
  /** Two masks of the item were contested as unfit for learning: no round is drawn or played on it. */
  excluded?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `itemExclusions` document: an item contested as unfit for learning, key = exercise key. */
export interface ItemExclusionDoc {
  _key: string;
  item: ItemRef;
  language: string;
  /** The attempt the excluding contest was made from. */
  attempt: string;
  learner: string;
  createdAt: string;
}

/** What a contest removed: the mask, or the whole item (sentence) with it. */
export type ContestScope = "mask" | "item";

/**
 * Why a gap is contested: the learner's own answer fits the sentence too (`alternative`), or the
 * exercise is unfit for learning (`unfit`). Either way the mask fails; the reason is kept with
 * the attempt, so contentious gaps can be studied.
 */
export type ContestReason = "alternative" | "unfit";

/**
 * A reason as stored on an attempt. Until 2026-12-22 a gap could be contested as `irrelevant`,
 * and a sentence as unfit at once (`scope: "item"`, no reason); both read as `unfit` today.
 */
export type StoredContestReason = ContestReason | "irrelevant";

/** POST /learn/attempts/:key/contest body. */
export interface ContestRequest {
  reason: ContestReason;
}

/** POST /learn/attempts/:key/contest → 200. */
export interface ContestResponse {
  /** `item` when this was the second mask of the item contested as unfit: the item is excluded. */
  scope: ContestScope;
  /** The learner's rating in the language once the round is taken back. */
  learner: Rating;
}

/** The learner's result of one round, as the server scored it. */
export type AttemptVerdict = "correct" | "almost" | "wrong";

/** `attempts` document: append-only, one per submitted answer (§17). */
export interface AttemptDoc {
  _key: string;
  exercise: string;
  mask: string;
  learner: string;
  language: string;
  answer: string;
  verdict: AttemptVerdict;
  /** 1 first try, 2 second try after "almost". */
  try: 1 | 2;
  hintShown: boolean;
  hintLanguage: string | null;
  /** Score counted for the round (1, 0.5, 0), or null when nothing was rated (almost, or a draw). */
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
  /** Set when the learner contested the round: its rating change was taken back. */
  contested?: { scope: ContestScope; reason?: StoredContestReason; at: string };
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

/** `learners` document. Anonymous first (a session secret), a DID later (§9). */
export interface LearnerDoc {
  _key: string;
  secretHash: string;
  did: string | null;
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
  /** The difficulty of a sentence its corpus does not grade. */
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
  /** A mask fails once its relevance is at or below this, after at least `failMinRounds` rounds. */
  failRelevance: -3,
  failMinRounds: 6,
  /** At most this many masks per exercise document. */
  maxMasks: 40,
  /** Remembered recent exercises per language (excluded from the draw). */
  recentWindow: 80,
  /**
   * Who measures whom (docs: "Which gap you play"). A learner is settled once their RD is at
   * most `settledRd` and their mean score over the last `successWindow` rated rounds is within
   * `successBand` of the target (`targetSuccess()`).
   */
  settledRd: 100,
  successWindow: 20,
  successBand: 0.1,
  /** Share of a settled learner's rounds spent on masks still being measured… */
  calibrateShare: 0.5,
  /** …and, of those, the share that opens a fresh item even when a trial mask is near. */
  freshShare: 0.3,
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
  /** A stored mask is played only when its rating is at most this far from the learner's target. */
  nearMask: 70,
  /** Random gaps drawn, one of which is played. */
  gapTries: 40,
  /** A drawn gap is e times less likely for every so many points it starts above the learner's target. */
  gapBias: 120,
  /** Share of the rounds on a stored one-letter gap that play a new gap of the sentence instead. */
  varyLetters: 0.5,
  /** A correct answer (not a draw) earns the right to contest one exercise; at most this many banked. */
  maxContests: 3,
  /** The draw aims this far under the learner's rating: 76 % of right answers. Points are counted from the real rating. */
  targetOffset: 200,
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

/** What a round is for: to measure the learner on known masks, or masks through a settled learner. */
export type RoundAim = "measure" | "calibrate";

/** The item the front builds a round on. */
export interface LearnItem {
  kind: ItemKind;
  key: string;
  language: string;
  text: string;
  /** Corpus and address, for a segment. */
  origin: { corpus: string; address: number } | null;
  /** The corpus's own starting difficulty, when it gives one: where a new gap here would start. */
  difficulty?: number | null;
}

/**
 * GET /learn/next?language=&hint=&hintElse=&course=
 *
 * `hint`: the language wanted for the translation. `hintElse`: others separated by commas, taken in
 * their order when the sentence has none in it, then any language there is; without it, `hint` or none.
 *
 * With `course`, the sentences of the lessons done in that course only. 403: the learner has not
 * added it; 409: no lesson done yet; 404: the lessons done have no sentence left to play.
 */
export interface NextItemResponse {
  item: LearnItem;
  /** The exercise document, or null when the item has none yet (the front creates it). */
  exercise: ExerciseDoc | null;
  /** A translation of the item, in the first language asked for that has one. */
  hint: { language: string; text: string } | null;
  learner: { rating: Rating; plays: number };
  /** What the round is for: it decides which of the item's masks is played (`chooseMask`). */
  aim: RoundAim;
}

/** POST /learn/exercises body: create (or extend) the item's exercise document. */
export interface ExerciseCreateRequest {
  item: ItemRef;
  masks: MaskProposal[];
}

/** POST /learn/exercises/:key/masks body. */
export interface MasksAddRequest {
  masks: MaskProposal[];
}

/** Answer of POST /learn/exercises and POST /learn/exercises/:key/masks. */
export interface ExerciseWriteResponse {
  exercise: ExerciseDoc;
  /** Mask ids added by this call. */
  added: string[];
  /** Proposals refused, with the reason (already present, failed before, invalid…). */
  skipped: { mask: MaskProposal; reason: string }[];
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
  /** The hidden text, revealed once the round is over (not on "almost"). */
  solution: string | null;
  learner: { before: Rating; after: Rating; weight: number };
  mask: { before: Rating; after: Rating; state: MaskState };
}
