import { BrowserOAuthClient, buildLoopbackClientId, type OAuthClientMetadataInput } from "@atproto/oauth-client-browser";
import clientMetadata from "./client-metadata.json";
import { withServerKey, withoutKey } from "./server-key";

// AT Protocol OAuth, entirely in the browser.
//
// The SPA *is* the OAuth client. Tokens are DPoP-bound and stored client-side
// (IndexedDB) by the library, and never reach our API (docs/adr/0002). On the
// site itself, the API only signs for Leksis as a client, so that sessions
// last (docs/adr/0036); a local run has no key.

// `atproto` is the required base scope; `transition:generic` grants the broad
// XRPC access needed to write `eu.leksis.*` records to the user's PDS.
// It must be declared by the OAuth client in BOTH environments: in production
// via /client-metadata.json, and in dev via a `scope` query param on the
// loopback client id — a bare `buildLoopbackClientId()` defaults to just
// `atproto`, which silently produces read-only sessions (putRecord → 403).
export const OAUTH_SCOPE = "atproto transition:generic";

// Public resolver used to turn a handle/DID into its PDS + auth server.
const HANDLE_RESOLVER = "https://bsky.social";

/** Where "Create an account" leads: open to everybody, unlike pds.leksis.eu, whose accounts are made by its operator only (ADR-0025). */
export const SIGN_UP_SERVER = "https://bsky.social";

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Dev only. AT Proto loopback OAuth always redirects back to the canonical
 * `127.0.0.1` host, and the PKCE/state is stored per-origin — so the *entire*
 * flow must run on `127.0.0.1`, never `localhost`/`::1` (otherwise the callback
 * lands on an origin with no stored state). If we're served from one of those,
 * bounce to the 127.0.0.1 equivalent once, before any OAuth state is created.
 * Returns true when a navigation is underway (the caller should not render).
 * No-op in a production build, which is served from a real HTTPS host.
 */
export function ensureLoopbackHost(): boolean {
  if (!import.meta.env.DEV) return false;
  const { hostname } = window.location;
  if (hostname === "localhost" || hostname === "::1" || hostname === "[::1]") {
    const url = new URL(window.location.href);
    url.hostname = "127.0.0.1";
    window.location.replace(url.toString());
    return true;
  }
  return false;
}

function resolveClientId(): string {
  // In local dev (loopback host) AT Proto allows a special development client
  // id derived from the current URL — no hosted metadata file required. The
  // scope must ride along in the client id, or the session is read-only.
  if (LOOPBACK_HOSTS.has(window.location.hostname)) {
    // **The site root, not the current location.** buildLoopbackClientId
    // derives both the client id and the redirect_uri from the location's
    // *pathname*, so on a resource URL it returns
    // `http://localhost/entry/<key>?redirect_uri=…` — and a loopback client id
    // may not contain a path component, so the library throws and OAuth never
    // initialises. Every deep link (/entry/…, /language/…, /user/…) would drop
    // the session and bounce to the landing page on load. Pinning the root
    // makes the client id stable whatever page the app opened on, and matches
    // production, whose client-metadata.json declares exactly one redirect_uri
    // — the site root.
    const root = new URL("/", window.location.href);
    return `${buildLoopbackClientId(root)}&scope=${encodeURIComponent(OAUTH_SCOPE)}`;
  }
  // In production the client id is the public URL of the static metadata file
  // served by nginx at the site root (apps/web/public/client-metadata.json).
  return `${window.location.origin}/client-metadata.json`;
}

// Loading is asynchronous, so memoise the promise and reuse the single instance everywhere.
// On the site itself, the metadata is the app's own copy of public/client-metadata.json (a test keeps
// them the same): opening Leksis must not depend on one more request going through.
let clientPromise: Promise<BrowserOAuthClient> | null = null;

export function getOAuthClient(): Promise<BrowserOAuthClient> {
  if (!clientPromise) {
    const clientId = resolveClientId();
    clientPromise =
      clientId === clientMetadata.client_id
        ? Promise.resolve(withServerKey(new BrowserOAuthClient({ clientMetadata: withoutKey(clientMetadata) as OAuthClientMetadataInput, handleResolver: HANDLE_RESOLVER }), clientMetadata, window.location.origin))
        : BrowserOAuthClient.load({ clientId, handleResolver: HANDLE_RESOLVER });
    // A failure is not kept: the next call tries again.
    clientPromise.catch(() => (clientPromise = null));
  }
  return clientPromise;
}

/**
 * Starts over with a new client. A client opens the browser's database once: if that failed, or was cut, it
 * reads no session ever again, and says that there is none.
 */
export function resetOAuthClient(): void {
  const old = clientPromise;
  clientPromise = null;
  // Its way to close the database is a symbol that TypeScript's library does not know at our target.
  const key = (Symbol as { asyncDispose?: symbol }).asyncDispose;
  void old
    ?.then((client) => key && (client as unknown as Record<symbol, (() => Promise<void>) | undefined>)[key]?.())
    .catch(() => undefined);
}
