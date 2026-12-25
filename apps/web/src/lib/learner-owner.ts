// Whose learner session this browser holds. What a learner does here is kept under their account's
// name, so that two people who log in on one browser never share a session: the second one would
// otherwise take the first one's levels to their own account.
//
// The account that connects takes over what was done logged out. After logging out, the browser is
// nobody's again: what the account did here stays under its name, for its next login.

const OWNER_KEY = "leksis.learner.owner";
/** What belongs to a learner session. */
const KEPT = ["leksis.learn.v1", "leksis.lessons.v1"] as const;

let owner: string | null = null;
try {
  owner = localStorage.getItem(OWNER_KEY);
} catch {
  // No storage: the session lasts as long as the page.
}

export const learnerOwner = (): string | null => owner;
/** Where one of `KEPT` is stored for the learner of this browser. */
export const learnerKey = (base: (typeof KEPT)[number]): string => (owner ? `${base}:${owner}` : base);

/** Logged out: nobody's session from now on. True when there was an owner. */
export function clearLearnerOwner(): boolean {
  if (owner === null) return false;
  try {
    localStorage.removeItem(OWNER_KEY);
  } catch {
    // Forgotten for this page at least.
  }
  owner = null;
  return true;
}

/** What this browser keeps under an account's name, for its next login, is removed. */
export function removeLearner(did: string): void {
  try {
    for (const base of KEPT) localStorage.removeItem(`${base}:${did}`);
  } catch {
    // No storage: nothing was kept.
  }
}

/**
 * The session of this browser is now `did`'s. True when what was read before is not what they have:
 * another account was in use, or they come back to a session kept under their name.
 */
export function setLearnerOwner(did: string): boolean {
  if (owner === did) return false;
  const first = owner === null;
  let back = false;
  try {
    if (first) {
      for (const base of KEPT) {
        const value = localStorage.getItem(base);
        back ||= localStorage.getItem(`${base}:${did}`) !== null;
        if (value !== null && localStorage.getItem(`${base}:${did}`) === null) localStorage.setItem(`${base}:${did}`, value);
      }
    }
    localStorage.setItem(OWNER_KEY, did);
    if (first) for (const base of KEPT) localStorage.removeItem(base);
  } catch {
    // Storage full or unavailable: nothing was removed, and the session stays nobody's.
    return false;
  }
  owner = did;
  return !first || back;
}
