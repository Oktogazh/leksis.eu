import { SEARCH_RATE_LIMIT_MS, type RateLimitedResponse } from "@leksis/types";

/**
 * The AppView refused a search for pacing (HTTP 429, ADR-0017) and waiting it
 * out did not help — so the reader is sharing an address with something else
 * that is searching, and deserves to be told that rather than shown a generic
 * failure.
 */
export class RateLimitedError extends Error {
  readonly retryAfterMs: number;
  constructor(retryAfterMs: number) {
    super(`search rate limited; retry in ${retryAfterMs}ms`);
    this.name = "RateLimitedError";
    this.retryAfterMs = retryAfterMs;
  }
}

/**
 * Call a rate-limited search endpoint, absorbing **one** refusal.
 *
 * The server's limit is what protects the VPS; this is only about what a person
 * sees. Someone who hits Back and re-runs a search inside the window has done
 * nothing wrong, so the honest response is a pause and not an error — the
 * request is retried once, after exactly as long as the server said to wait.
 * Throughput is unaffected: the retry cannot produce a second answer inside the
 * window, it can only move this one to the far side of it.
 *
 * A second refusal is a different situation — something else on this address is
 * searching continuously — and that one surfaces, because a UI that quietly
 * retried forever would look broken rather than busy.
 *
 * An aborted `signal` ends the wait: the retry of a search nobody is looking at
 * any more would take the window from the one that replaced it.
 */
export async function fetchSearch(url: string, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(url, { signal });
  if (res.status !== 429) return res;

  await pause(await readRetryAfterMs(res), signal);
  const retried = await fetch(url, { signal });
  if (retried.status === 429) throw new RateLimitedError(await readRetryAfterMs(retried));
  return retried;
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * How long the server asked us to wait. Read from the body, which carries
 * milliseconds; `Retry-After` is whole seconds and would round a 300 ms wait up
 * to a full one. Falls back to the shared window when neither parses, and never
 * waits longer than it — a malformed refusal must not strand the reader.
 */
async function readRetryAfterMs(res: Response): Promise<number> {
  const fallback = SEARCH_RATE_LIMIT_MS;
  const body = (await res.json().catch(() => null)) as RateLimitedResponse | null;
  const declared = typeof body?.retryAfterMs === "number" ? body.retryAfterMs : fallback;
  return Math.min(Math.max(declared, 0), fallback);
}

/**
 * Run a results list's search from an effect; the returned function is the
 * effect's cleanup, after which neither callback is called.
 *
 * The request leaves on the next tick, so a search replaced at once (React's
 * strict mode runs every effect twice) is never sent: each one sent costs the
 * reader the whole window.
 */
export function startSearch<T>(
  search: (signal: AbortSignal) => Promise<T>,
  onFound: (found: T) => void,
  onFailure: (reason: "unreachable" | "rateLimited") => void,
): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  const timer = setTimeout(() => {
    search(signal).then(
      (found) => {
        if (!signal.aborted) onFound(found);
      },
      (err: unknown) => {
        if (signal.aborted) return;
        console.error("search failed:", err);
        onFailure(err instanceof RateLimitedError ? "rateLimited" : "unreachable");
      },
    );
  }, 0);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
