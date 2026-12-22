import { useState } from "react";

/**
 * A number that goes up each time the reader submits a search while the one on
 * screen has failed: an effect that depends on it runs that search again.
 *
 * A results list searches when its words change, so submitting the same words
 * does nothing. That is right for an answer already on screen, and a dead end
 * after a failure. A search still under way, its pause for the rate limit
 * included, has not failed, and is left to finish.
 *
 * `submission` is a new object at each submission, whatever it holds.
 */
export function useSearchRetry(submission: object, failed: boolean): number {
  const [state, setState] = useState({ submission, retry: 0 });
  if (state.submission === submission) return state.retry;
  const retry = failed ? state.retry + 1 : state.retry;
  setState({ submission, retry });
  return retry;
}
