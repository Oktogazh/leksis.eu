// Pure rules of a contested round (ADR-0022, amendments of 2026-12-22 and "saying what is wrong" of 2026-12-23). No database.

import { CONTEST_REASONS, type AttemptDoc, type ContestReason, type ContestScope, type ExerciseDoc, type LearnerLanguage, type Rating } from "@leksis/types";
import { summarize } from "./masks";

/** `unfit`: from a page loaded before 2026-12-23. */
export type ReadReason = ContestReason | "unfit";

/** The reasons that say nothing against the sentence itself: they never count towards excluding it. */
export const SENTENCE_KEPT: readonly ReadReason[] = ["alternative", "translation"];

/**
 * The reason of a contest request, or null when it has none this API knows. A page loaded before
 * 2026-12-22 still sends `scope: "item"`, or `scope: "mask"` with `irrelevant`: both are `unfit`.
 */
export function contestReason(body: unknown): ReadReason | null {
  const b = (body ?? {}) as { scope?: unknown; reason?: unknown };
  if (b.reason === "unfit" || (CONTEST_REASONS as readonly unknown[]).includes(b.reason)) return b.reason as ReadReason;
  return b.reason === "irrelevant" || b.scope === "item" || b.scope === "mask" ? "unfit" : null;
}

export interface ContestOutcome {
  /** What the contest removes: the gap, or the sentence when another learner had contested another gap of it. */
  scope: ContestScope;
  /** The learner's rating, once the round is taken back if it is. */
  rating: Rating;
  /** The recent scores, without the round's if it is taken back; undefined when the learner had none stored. */
  outcomes: number[] | undefined;
  exercise: Pick<ExerciseDoc, "masks" | "rating" | "rd"> & { excluded?: true };
}

/**
 * What contesting a round changes, for the reasons that reject its gap. `otherMaskUnfit`: another
 * learner contested another gap of the sentence, not as `alternative`. `takeBack`: undo the round for the learner.
 */
export function contestOutcome(
  attempt: Pick<AttemptDoc, "mask" | "score" | "learnerBefore" | "learnerAfter">,
  exercise: Pick<ExerciseDoc, "masks" | "excluded">,
  state: Pick<LearnerLanguage, "rating" | "outcomes"> | undefined,
  reason: Exclude<ReadReason, "translation">,
  otherMaskUnfit: boolean,
  takeBack: boolean,
): ContestOutcome {
  // Take the round back: the learner's rating moves by minus what the round moved it, so rounds
  // played since are kept. The RD keeps its current value.
  let rating = state?.rating ?? attempt.learnerBefore;
  const outcomes = state?.outcomes && [...state.outcomes];
  if (takeBack && state && attempt.score !== null) {
    rating = { ...rating, r: Math.max(0, rating.r - (attempt.learnerAfter.r - attempt.learnerBefore.r)) };
    // The round no longer counts in the recent success either (its latest equal score goes).
    const at = outcomes?.lastIndexOf(attempt.score) ?? -1;
    if (at >= 0) outcomes!.splice(at, 1);
  }
  const masks = exercise.masks.map((m) =>
    m.id === attempt.mask ? { ...m, state: "failed" as const, contested: (m.contested ?? 0) + 1, ...(reason === "guess" && { irrelevant: true as const }) } : m,
  );
  const scope: ContestScope = !SENTENCE_KEPT.includes(reason) && (exercise.excluded || otherMaskUnfit) ? "item" : "mask";
  // An excluded sentence stays excluded whatever is contested after: its exercise never gets a
  // rating back (that would return it to the draw).
  const out = scope === "item" || exercise.excluded;
  return { scope, rating, outcomes, exercise: out ? { masks, excluded: true, rating: null, rd: null } : { masks, ...summarize(masks) } };
}
