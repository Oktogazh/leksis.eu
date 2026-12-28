// Whose learner session this browser holds. What a learner does here is kept under their account's
// name, so that two people who log in on one browser never share a session: the second one would
// otherwise take the first one's levels to their own account.
//
// An account that has nothing on Leksis yet takes over what was done logged out; one that has does not (ADR-0033). After
// logging out, the browser is nobody's again: under the account's name stay the key of its learner session, so that a browser
// is one device and not a new one at each login, and what could not be sent yet.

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
/** Somebody has logged in on this browser: what stays under their name says so. */
export function accountWasHere(): boolean {
  try {
    return Object.keys(localStorage).some((key) => KEPT.some((base) => key.startsWith(`${base}:`)));
  } catch {
    return false;
  }
}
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
 * The session of this browser is now `did`'s. `changed`: what was read before is not what they have. `undecided`: they have what was done here logged
 * out, until it is known whether their account already holds something (`decideLearner`). Coming back to a browser where they were before,
 * it does: what was done meanwhile, perhaps by somebody else, is dropped (ADR-0033).
 */
export function setLearnerOwner(did: string): { changed: boolean; undecided: boolean } {
  if (owner === did) return { changed: false, undecided: false };
  const first = owner === null;
  let back = false;
  let taken = false;
  try {
    back = KEPT.some((base) => localStorage.getItem(`${base}:${did}`) !== null);
    if (first && !back) {
      for (const base of KEPT) {
        const value = localStorage.getItem(base);
        if (value === null) continue;
        localStorage.setItem(`${base}:${did}`, value);
        taken = true;
      }
    }
    localStorage.setItem(OWNER_KEY, did);
    if (first) for (const base of KEPT) localStorage.removeItem(base);
  } catch {
    // Storage full or unavailable: nothing was removed, and the session stays nobody's.
    return { changed: false, undecided: false };
  }
  owner = did;
  return { changed: !first || back, undecided: taken };
}
