// Staying logged in (the slice A2 of docs/plan/2026-12-25-public-by-default.md).
//
// The login library forgets who was logged in as soon as opening the session fails once, for any reason: a
// phone whose network is not back yet is enough, and every tab opened afterwards is logged out, although the
// session itself is still in the browser's database. So the account is remembered here too, and forgotten only
// when its server refuses the session or the person logs out.

const KEY = "leksis.account";
const LIBRARY_KEY = "@@atproto/oauth-client-browser(sub)";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** The account last logged in in this browser. The library's own note serves those who logged in before ours. */
export const rememberedAccount = (): string | null => read(KEY) ?? read(LIBRARY_KEY);

export function rememberAccount(did: string): void {
  try {
    localStorage.setItem(KEY, did);
  } catch {
    // Storage refused: the session holds for this page.
  }
}

/** Another account, logged in to since in another tab, stays remembered. */
export function forgetAccount(did: string): void {
  for (const key of [KEY, LIBRARY_KEY]) if (read(key) === did) localStorage.removeItem(key);
}

/** The error and those it was made from. */
function* causes(err: unknown): Generator<Record<string, unknown>> {
  let at = err;
  for (let i = 0; i < 8 && typeof at === "object" && at !== null; i++) {
    yield at as Record<string, unknown>;
    at = (at as { cause?: unknown }).cause;
  }
}

/**
 * Whether the account's server said that this session is over. Anything else (no network, a server down, a
 * browser's database that would not open) may work a moment later.
 */
export const isRefusal = (err: unknown): boolean => [...causes(err)].some((e) => e.error === "invalid_grant");

/** No session is stored under that account, or the browser could not read it: the library does not tell which. */
export const isMissing = (err: unknown): boolean => [...causes(err)].some((e) => e.message === "The session was deleted by another process");

const MISSING_TRIES = 3;
const DELAYS_MS = [1_000, 3_000, 10_000, 30_000, 60_000];

export interface Restoring<S> {
  open: (did: string) => Promise<S>;
  /** The session is open. */
  opened: (session: S) => void;
  /** It did not open this time, and will be tried again. */
  waiting: () => void;
  /** Nobody is logged in any more. */
  over: () => void;
  /** Calls `retry` when something changed: the network is back, the page is looked at again. Returns how to stop. */
  onChance?: (retry: () => void) => () => void;
  delay?: (tries: number) => number;
}

/** The network came back, or the page did. */
function browserChances(retry: () => void): () => void {
  const seen = () => document.visibilityState === "visible" && retry();
  window.addEventListener("online", retry);
  window.addEventListener("pageshow", retry);
  document.addEventListener("visibilitychange", seen);
  return () => {
    window.removeEventListener("online", retry);
    window.removeEventListener("pageshow", retry);
    document.removeEventListener("visibilitychange", seen);
  };
}

/** Opens the remembered account's session, trying again until it opens, is refused, or `stop` is called. */
export function restoreAccount<S>({ open, opened, waiting, over, onChance = browserChances, delay = (n) => DELAYS_MS[Math.min(n, DELAYS_MS.length) - 1]! }: Restoring<S>): () => void {
  let stopped = false;
  let busy = false;
  let tries = 0;
  let missing = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let unlisten = () => {};
  const stop = () => {
    stopped = true;
    clearTimeout(timer);
    unlisten();
  };

  const attempt = async () => {
    if (busy || stopped) return;
    busy = true;
    clearTimeout(timer);
    // Read each time: the person may have logged out in another tab meanwhile.
    const did = rememberedAccount();
    try {
      if (!did) {
        stop();
        return over();
      }
      // Kept before trying: the library drops its own note when it fails.
      rememberAccount(did);
      const noted = read(KEY) === did;
      const session = await open(did);
      if (stopped) return;
      if (noted && read(KEY) !== did) {
        // Logged out meanwhile in another tab, or in to another account: the library has just written its note back.
        forgetAccount(did);
        timer = setTimeout(() => void attempt(), 0);
        return;
      }
      stop();
      opened(session);
    } catch (err) {
      if (stopped) return;
      if (isRefusal(err) || (isMissing(err) && ++missing >= MISSING_TRIES)) {
        if (did) forgetAccount(did);
        stop();
        return over();
      }
      console.warn("the session could not be opened, trying again", err);
      tries++;
      waiting();
      timer = setTimeout(() => void attempt(), delay(tries));
    } finally {
      busy = false;
    }
  };
  unlisten = onChance(() => void attempt());
  void attempt();
  return stop;
}

/**
 * Asks the browser not to clear what the site keeps. Not in Firefox on a computer, which would put the question
 * to the person.
 */
export function keepStorage(): void {
  if (/Gecko\/\d/.test(navigator.userAgent)) return;
  void navigator.storage?.persist?.().catch(() => undefined);
}
