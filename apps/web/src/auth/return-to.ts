// Logging in leaves for the account's own server and always comes back to the site's root, the only
// address declared for it. The page the person was on is kept meanwhile, and shown again.

const KEY = "leksis.returnTo";
/** Read before the OAuth client takes them out of the address. */
const cameBack = typeof window !== "undefined" && /[#&]state=/.test(window.location.hash);

/** Called just before leaving. */
export function noteReturn(): void {
  const { pathname, search, hash } = window.location;
  try {
    sessionStorage.setItem(KEY, pathname + search + hash);
  } catch {
    // They will land on the home page.
  }
}

/** Called once it is known whether an account is connected, whether or not logging in worked. */
export function comeBack(): void {
  if (!cameBack) return;
  let path: string | null = null;
  try {
    path = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
  } catch {
    // As above.
  }
  if (!path?.startsWith("/") || path.startsWith("//") || window.location.pathname !== "/") return;
  window.history.replaceState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
