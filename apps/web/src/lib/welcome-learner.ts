import { localState, localVerdict, setPreference, type LocalState, type Round } from "./learn-client";
import { realLearner, type Learner } from "./learner";

/** Play as in the preview of a course, on this round alone: a wrong answer is tried again, and nothing is written. */
export function welcomeLearner(round: Round, on: { over: () => void; next: () => void }): Learner {
  let state: LocalState = { ...localState(), study: round.item.language };
  const listeners = new Set<() => void>();
  let over = false;
  return {
    ...realLearner,
    preview: true,
    localState: () => state,
    onLocalChange: (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    // The keyboard and the language of the translation are chosen for good; the language played is not yet.
    setPreference: ({ study: _study, ...rest }) => {
      void _study;
      if (!Object.keys(rest).length) return;
      setPreference(rest);
      state = { ...state, ...rest };
      listeners.forEach((f) => f());
    },
    nextRound: () => {
      if (!over) return Promise.resolve(round);
      on.next();
      // The page is gone before anything else comes.
      return new Promise(() => undefined);
    },
    answer: async (r, text, helped) => {
      const found = localVerdict(r, text, true) === "correct";
      // Skipped twice: whoever cannot type these letters is shown them, and goes on.
      if (!found && !(helped && text === "?")) return { verdict: "retry", solution: null, server: null };
      over = true;
      on.over();
      return { verdict: found ? "correct" : "wrong", solution: r.mask.answers[0] ?? null, server: null };
    },
    fillReserve: async () => undefined,
    noteRound: () => undefined,
  };
}
