// Pure rules of a contested round (ADR-0022, amendment of 2026-12-22). No database.

import type { AttemptDoc, ContestReason, ContestScope, ExerciseDoc, LearnerLanguage, Rating } from "@leksis/types";
import { summarize } from "./masks";

/**
 * The reason of a contest request, or null when it has none this API knows. A page loaded before
 * 2026-12-22 still sends `scope: "item"`, or `scope: "mask"` with `irrelevant`: both are `unfit`.
 */
export function contestReason(body: unknown): ContestReason | null {
  const b = (body ?? {}) as { scope?: unknown; reason?: unknown };
  if (b.reason === "alternative" || b.reason === "unfit") return b.reason;
  return b.reason === "irrelevant" || b.scope === "item" || b.scope === "mask" ? "unfit" : null;
}

export interface ContestOutcome {
  /** What the contest removes: the gap, or the sentence when a second gap of it is unfit. */
  scope: ContestScope;
  /** The learner's rating once the round is taken back. */
  rating: Rating;
  /** The recent scores without the round's; undefined when the learner had none stored. */
  outcomes: number[] | undefined;
  exercise: Pick<ExerciseDoc, "masks" | "rating" | "rd"> & { excluded?: true };
}

/** What contesting a lost round changes. `otherMaskUnfit`: another gap of the sentence was contested as unfit. */
export function contestOutcome(
  attempt: Pick<AttemptDoc, "mask" | "score" | "learnerBefore" | "learnerAfter">,
  exercise: Pick<ExerciseDoc, "masks" | "excluded">,
  state: Pick<LearnerLanguage, "rating" | "outcomes"> | undefined,
  reason: ContestReason,
  otherMaskUnfit: boolean,
): ContestOutcome {
  // Take the round back: the learner's rating moves by minus what the round moved it, so rounds
  // played since are kept. The RD keeps its current value.
  let rating = state?.rating ?? attempt.learnerBefore;
  const outcomes = state?.outcomes && [...state.outcomes];
  if (state && attempt.score !== null) {
    rating = { ...rating, r: Math.max(0, rating.r - (attempt.learnerAfter.r - attempt.learnerBefore.r)) };
    // The round no longer counts in the recent success either (its latest equal score goes).
    const at = outcomes?.lastIndexOf(attempt.score) ?? -1;
    if (at >= 0) outcomes!.splice(at, 1);
  }
  const masks = exercise.masks.map((m) =>
    m.id === attempt.mask ? { ...m, state: "failed" as const, contested: (m.contested ?? 0) + 1 } : m,
  );
  const scope: ContestScope = reason === "unfit" && (exercise.excluded || otherMaskUnfit) ? "item" : "mask";
  // An excluded sentence stays excluded whatever is contested after: its exercise never gets a
  // rating back (that would return it to the draw).
  const out = scope === "item" || exercise.excluded;
  return { scope, rating, outcomes, exercise: out ? { masks, excluded: true, rating: null, rd: null } : { masks, ...summarize(masks) } };
}
