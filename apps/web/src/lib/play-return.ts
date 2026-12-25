// Leaving an exercise to correct its sentence or its translation, and coming back to it exactly as it was
// (ADR-0029). It is kept in this tab, through a login too, which leaves for another site.
//
// What came of the reason given is kept with it, apart from the screen: the answer may come while one writes.

import { useSyncExternalStore } from "react";
import type { ContestReason, ContestResponse } from "@leksis/types";
import { errorText } from "./data-texts";
import { contest, type AnswerResult, type Round } from "./learn-client";
import type { Place } from "./translate-next";

export interface Exercise {
  /** The address it was played at. */
  path: string;
  course: string | null;
  did: string | null;
  study: string;
  lessons: string | null;
  round: Round;
  result: AnswerResult;
  given: string;
  helped: boolean;
  /** The first try was skipped. */
  skipped?: boolean;
  scroll: number;
  /** The text being corrected, and the language it is read beside. */
  place: Place & { language: string };
  beside: string | null;
}

/** What was said of the exercise on the screen. */
export interface Said {
  /** `Round.receivedAt`. */
  round: number;
  busy: boolean;
  /** What the call answered, when it failed. */
  error: string;
  done: (ContestResponse & { reason: ContestReason }) | null;
  /** A correction was sent. */
  corrected: boolean;
}

interface Kept {
  exercise: Exercise | null;
  /** One came from it, and has not left for the Translate home since. */
  near: boolean;
  said: Said | null;
}
const KEY = "leksis.playReturn";
const nothing: Kept = { exercise: null, near: false, said: null };

function load(): Kept {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Kept | null;
    // The answer to a call made before the page was loaded again will not come.
    return kept ? { ...kept, said: kept.said && { ...kept.said, busy: false } } : nothing;
  } catch {
    return nothing;
  }
}
let kept: Kept = load();
const listeners = new Set<() => void>();
function set(change: Partial<Kept>): void {
  kept = { ...kept, ...change };
  try {
    // An exercise nobody left is on the screen, and needs no copy.
    if (kept.exercise) sessionStorage.setItem(KEY, JSON.stringify(kept));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Kept until the page is closed.
  }
  listeners.forEach((f) => f());
}
const useKept = () => useSyncExternalStore((f) => {
  listeners.add(f);
  return () => void listeners.delete(f);
}, () => kept);

export const leaveExercise = (exercise: Exercise): void => set({ exercise, near: true });
/** The exercise left, for the page at this address. */
export const exerciseLeft = (path: string): Exercise | null => (kept.exercise?.path === path ? kept.exercise : null);
/** Another exercise was asked for, or somebody else is here. */
export const forgetExercise = (): void => void ((kept.exercise || kept.said) && set(nothing));
/**
 * `did`: who is here now. An exercise done before logging in is still theirs, and so is one whose login has
 * expired or cannot be checked for now; logging out forgets it.
 */
export function keepExerciseFor(did: string | null): void {
  if (did !== null && kept.exercise && kept.exercise.did !== null && kept.exercise.did !== did) forgetExercise();
}
/** Going to the home of Translate: one no longer comes from the exercise. */
export const settleInTranslate = (): void => void (kept.near && set({ near: false }));

/** The exercise to go back to; `near`: as long as one came from it. */
export function useExerciseLeft(): { exercise: Exercise | null; near: boolean } {
  return useKept();
}

export const useSaid = (round: number): Said => {
  const { said } = useKept();
  return said?.round === round ? said : { round, busy: false, error: "", done: null, corrected: false };
};

/** Say what is wrong with a round. Never throws; true once it is taken in. */
export async function say(round: number, attempt: string, reason: ContestReason, language: string, lost: boolean): Promise<boolean> {
  const note = (change: Partial<Said>) => {
    // Another exercise is on the screen by now.
    if (kept.said?.round === round) set({ said: { ...kept.said, ...change } });
  };
  set({ said: { round, busy: true, error: "", done: null, corrected: kept.said?.round === round && kept.said.corrected } });
  try {
    note({ done: { ...(await contest(attempt, reason, language, lost)), reason }, busy: false });
    return true;
  } catch (err) {
    note({ error: errorText(err), busy: false });
    return false;
  }
}

/** A text was sent: if it is the one the exercise was left for, it says so on the way back. */
export function noteSent(language: string, p: Place): void {
  const { exercise, said } = kept;
  if (!exercise || exercise.place.corpus !== p.corpus || exercise.place.address !== p.address || exercise.place.language !== language) return;
  const round = exercise.round.receivedAt;
  set({ said: { ...(said?.round === round ? said : { round, busy: false, error: "", done: null }), corrected: true } });
}
