import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Agent } from "@atproto/api";
import type { BrowserOAuthClient } from "@atproto/oauth-client-browser";
import type { LeksisProfileRecord } from "@leksis/types";
import i18n, { applyInterfaceLanguage } from "../i18n";
import { getOAuthClient, resetOAuthClient, SIGN_UP_SERVER } from "./client";
import { clearDevSession, devSignIn, initDevSession } from "./dev-session";
import { forgetAccount, isMissing, keepStorage, rememberAccount, rememberedAccount, restoreAccount } from "./restore";
import { comeBack, noteReturn } from "./return-to";
import { fetchProfile, putProfile } from "../lib/profile";
import { readLocalPrefs, writeLocalPrefs } from "../lib/local-prefs";
import { flushSettings } from "../lib/account-settings";
import { syncPractice } from "../lib/practice";
import { loginDropped } from "../lib/translations";

// The live OAuth session type, derived from the client API so we don't depend
// on the name being re-exported.
type OAuthSession = NonNullable<Awaited<ReturnType<BrowserOAuthClient["init"]>>>["session"];

type Status = "loading" | "connected" | "disconnected";

interface SessionContextValue {
  /** `loading` until the client has restored/processed any existing session. */
  status: Status;
  /**
   * Nobody is logged in for certain. False while a login that is still there could not be opened:
   * without a connection, or its server is down.
   */
  loggedOut: boolean;
  /** Disconnected, with a login that is still there and being opened again. */
  reconnecting: boolean;
  did: string | null;
  handle: string | null;
  /** Authenticated AT Proto agent for XRPC calls; null while disconnected. */
  agent: Agent | null;
  /**
   * The connected user's profile record, or null when none exists yet (→
   * onboarding). Undefined while it is still loading after a session restores.
   */
  profile: LeksisProfileRecord | null | undefined;
  /** Persist the profile to the user's PDS and update local state + UI language. */
  saveProfile: (record: LeksisProfileRecord) => Promise<void>;
  /** Begin login: resolves the handle and redirects to the user's PDS. */
  signIn: (handle: string) => Promise<void>;
  /** Create an account on a server open to everybody, and come back logged in with it. */
  createAccount: () => Promise<void>;
  /** Revoke the session and return to the disconnected state. */
  signOut: () => Promise<void>;
}

/** How long the page waits for the session before it opens without it. */
const PATIENCE_MS = 4_000;
/** "Log in" is offered again after that: the tries go on, but nobody is left without a way in. */
const OFFER_LOGIN_MS = 15_000;
/** How long logging out waits for what is left to save. */
const SAVE_MS = 4_000;

const SessionContext = createContext<SessionContextValue | null>(null);

async function resolveHandle(agent: Agent, did: string): Promise<string> {
  // describeRepo hits the user's own PDS — works for any AT Proto
  // provider, not just Bluesky.

  try {
    const repo = await agent.com.atproto.repo.describeRepo({ repo: did });
    if (repo.data.handle && repo.data.handle !== "handle.invalid") {
      return repo.data.handle;
    }
  } catch { /* fall through */ }

  return did;
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [loggedOut, setLoggedOut] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [did, setDid] = useState<string | null>(null);
  const [handle, setHandle] = useState<string | null>(null);
  const [agent, setAgent] = useState<Agent | null>(null);
  // undefined = not loaded yet; null = loaded, no profile (→ onboarding).
  const [profile, setProfile] = useState<LeksisProfileRecord | null | undefined>(undefined);
  const sessionRef = useRef<OAuthSession | null>(null);
  const didInit = useRef<boolean>(false);
  const stopRestoring = useRef<() => void>(() => {});

  useEffect(() => {
    // Run exactly once, even under StrictMode's double-invoke — re-running
    // init() would try to reprocess (already-consumed) OAuth callback params.
    if (didInit.current) return;
    didInit.current = true;

    void (async () => {
      try {
        // Dev-only scripted session (see dev-session.ts) — lets an agentic
        // browser session past the login wall. No-op in production builds and
        // whenever the VITE_DEV_* vars are absent.
        const devAgent = await initDevSession();
        if (devAgent?.session) {
          comeBack();
          setAgent(devAgent);
          setDid(devAgent.session.did);
          setStatus("connected");
          setHandle(await resolveHandle(devAgent, devAgent.session.did));
          try {
            const loaded = await fetchProfile(devAgent, devAgent.session.did);
            if (loaded) applyInterfaceLanguage(loaded.interfaceLanguage);
            setProfile(loaded);
          } catch (err) {
            console.error("could not load profile:", err);
            setProfile(null);
          }
          return;
        }

        const client = await getOAuthClient();
        // Coming back from the PDS: the library reads the answer, and cleans it out of the URL.
        if (client.readCallbackParams() && client.findRedirectUrl()) {
          const result = await client.init();
          comeBack();
          if (result?.session) return await connected(result.session);
        }
      } catch (err) {
        console.error("OAuth init failed", err);
        // They did not log in: what they wrote is not for the account that may be restored below.
        loginDropped();
      }
      comeBack();
      restore();
    })();
  }, []);

  function restore() {
    let offered = false;
    const waiting = () => {
      clearTimeout(patience);
      setReconnecting(!offered);
      disconnect(false);
    };
    // The page does not wait for a slow network: it opens logged out, and connects when the session does.
    const patience = setTimeout(waiting, PATIENCE_MS);
    // By the clock, since a try can hang without failing.
    const offer = setTimeout(() => {
      offered = true;
      waiting();
    }, OFFER_LOGIN_MS);
    const settled = () => {
      clearTimeout(patience);
      clearTimeout(offer);
    };
    const stop = restoreAccount({
      open: async (account) => {
        try {
          return await (await getOAuthClient()).restore(account);
        } catch (err) {
          if (isMissing(err)) resetOAuthClient();
          throw err;
        }
      },
      opened: (session) => {
        settled();
        void connected(session);
      },
      waiting,
      over: () => {
        settled();
        setReconnecting(false);
        setLoggedOut(true);
        disconnect();
      },
    });
    stopRestoring.current = () => {
      settled();
      stop();
    };
  }

  async function connected(session: OAuthSession) {
    rememberAccount(session.did);
    keepStorage();
    sessionRef.current = session;
    const authed = new Agent(session);
    setReconnecting(false);
    // Those kept in this browser were shown while the session was opening.
    setProfile(undefined);
    setAgent(authed);
    setDid(session.did);
    setStatus("connected");
    setHandle(await resolveHandle(authed, session.did));
    // Load the profile after connecting. A missing record leaves
    // `profile` null (onboarding); a real fetch failure also leaves it
    // null so the user isn't wedged on a blank screen.
    try {
      const loaded = await fetchProfile(authed, session.did);
      if (loaded) applyInterfaceLanguage(loaded.interfaceLanguage);
      setProfile(loaded);
    } catch (err) {
      console.error("could not load profile:", err);
      setProfile(null);
    }
  }

  /**
   * Enter the disconnected state, serving the visitor's *local* preferences as
   * their profile.
   *
   * This is what let public search ship without touching a single consumer:
   * `profile` means "this reader's settings", and where they are stored is the
   * session's business, not the search bar's (ADR-0017). The interface language
   * is applied here too, so a returning visitor's chosen locale survives having
   * no account at all. Not while a session is being opened: the account's own
   * language would replace it a moment later.
   */
  function disconnect(withLanguage = true) {
    const local = readLocalPrefs();
    if (withLanguage && local !== null) applyInterfaceLanguage(local.interfaceLanguage);
    setProfile(local);
    setStatus("disconnected");
  }

  /** To the login of an account's server, or to its page for creating one; `leave` redirects the whole page. */
  const leaveTo = useCallback(async (leave: (client: BrowserOAuthClient) => Promise<unknown>) => {
    noteReturn();
    if (devSignIn()) return;
    // The former account must not open while they log in, perhaps to another one.
    const restoring = rememberedAccount() !== null && sessionRef.current === null;
    stopRestoring.current();
    try {
      // On success nothing after this line runs. It only returns/throws when the server can't be found or reached.
      await leave(await getOAuthClient());
    } catch (err) {
      if (restoring) restore();
      throw err;
    }
  }, []);
  const signIn = useCallback((input: string) => leaveTo((client) => client.signIn(input.trim().replace(/^@/, ""), { ui_locales: i18n.language })), [leaveTo]);
  const createAccount = useCallback(() => leaveTo((client) => client.signIn(SIGN_UP_SERVER, { prompt: "create", ui_locales: i18n.language })), [leaveTo]);

  /**
   * Save the reader's settings wherever this reader keeps them: their PDS when
   * they have one, this browser when they do not (ADR-0017).
   *
   * The branch lives here rather than in the profile dialog on purpose — a
   * caller asking to save a preference should not have to know whether the
   * reader has an account, and there is exactly one place that knows.
   */
  const saveProfile = useCallback(
    async (record: LeksisProfileRecord) => {
      if (agent && did) {
        await putProfile(agent, did, record);
      } else {
        writeLocalPrefs(record);
      }
      applyInterfaceLanguage(record.interfaceLanguage);
      setProfile(record);
    },
    [agent, did],
  );

  const signOut = useCallback(async () => {
    stopRestoring.current();
    // What this browser still holds of theirs goes to the account first. Without an answer, it waits here for their next login.
    await Promise.race([Promise.allSettled([syncPractice(false), flushSettings()]), new Promise((r) => setTimeout(r, SAVE_MS))]);
    if (sessionRef.current) forgetAccount(sessionRef.current.did);
    try {
      await sessionRef.current?.signOut();
    } catch (err) {
      console.error("Sign out failed", err);
    }
    clearDevSession();
    sessionRef.current = null;
    setLoggedOut(true);
    setReconnecting(false);
    setAgent(null);
    setDid(null);
    setHandle(null);
    // Falls back to this browser's stored preferences, which are deliberately
    // NOT cleared: the person logging out is the same reader, reading the same
    // languages — see the note on `clearLocalPrefs`.
    disconnect();
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ status, loggedOut, reconnecting, did, handle, agent, profile, saveProfile, signIn, createAccount, signOut }),
    [status, loggedOut, reconnecting, did, handle, agent, profile, saveProfile, signIn, createAccount, signOut],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error("useSession must be used within <SessionProvider>");
  return ctx;
}
