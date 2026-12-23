// What a person translates (translation plan §4, ADR-0026), from the field to the corpus.
//
// Nobody waits for a save. A text goes into an outbox kept in this browser, the next sentence shows,
// and the record is written on the author's PDS behind it, one after the other. Each has its address
// from the start, so sending it again after a lost answer writes the same record, never a second one.
// Once written it shows as saved, and the API is asked until it has heard of it.
//
// Logged out, texts wait here without an owner. They are taken by the account that logs in from the
// page where people translate; to an account that logged in from elsewhere they are only proposed,
// since publishing them puts a name on them.

import type { Agent } from "@atproto/api";
import { LEKSIS_SEGMENT_COLLECTION, type ContributionStatus, type LeksisSegmentRecord, type SentenceVersion } from "@leksis/types";

const STORAGE_KEY = "leksis.translations.v1";
/** Set when logging in was asked for by the pages where people translate. */
const LOGIN_KEY = "leksis.translations.login";
const RETRY_MS = [2_000, 5_000, 15_000, 30_000];
const ASK_MS = [1_500, 2_000, 3_000, 5_000, 15_000, 30_000];

export interface Sent {
  /** The record's key on the PDS, chosen here. */
  id: string;
  /** Null: written logged out, and nobody's yet. */
  did: string | null;
  record: LeksisSegmentRecord;
  /** The sentence had no text in this language before. */
  first: boolean;
  /** `waiting`: to be written on the PDS. `written`: the API has not said yet that it has it. */
  state: "waiting" | "written" | "failed" | "refused";
  /** It was sent at least once, so it may have arrived. */
  tried?: true;
  /** `failed`: what the PDS answered. `refused`: a `ContributionRefusal`. */
  reason?: string;
}

interface Store {
  outbox: Sent[];
  /** Texts typed and not saved, by `placeOf`. */
  drafts: Record<string, string>;
  /** Where the person stopped, by `corpus/language`. */
  places: Record<string, number>;
  /** The language they read. Null: not chosen. */
  from: string | null;
  /** The languages they translate into, the last one first. */
  languages: string[];
  /** The licences they were told about. */
  told: string[];
}

const empty = (): Store => ({ outbox: [], drafts: {}, places: {}, from: null, languages: [], told: [] });
let memory = empty();

/** Read from storage each time: another tab may have written since. */
function read(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Store> | null;
    return s ? { ...empty(), ...s } : memory;
  } catch {
    return memory;
  }
}

const listeners = new Set<() => void>();
let view: TranslationsView | null = null;
function changed(): void {
  view = null;
  listeners.forEach((f) => f());
}
function update(change: (s: Store) => void): void {
  const s = read();
  change(s);
  memory = s;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    // Storage full or unavailable: kept until the page is closed.
  }
  changed();
}

export const placeOf = (corpus: string, language: string, address: number): string => `${corpus}/${language}/${address}`;
const placeOfRecord = (r: LeksisSegmentRecord): string => placeOf(r.renders.corpus, r.language, r.renders.address);

// ---- what the pages show -----------------------------------------------------------------------

/** The person's own text of a sentence, when what the API serves may not have it yet. */
export interface OwnText {
  text: string;
  state: Sent["state"] | "indexed";
  /** Once indexed: `waiting` means that the former text still shows, until someone agrees. */
  version?: SentenceVersion["status"];
}

/** What keeps texts from being sent: no answer, or nobody logged in. */
export type Obstacle = "offline" | "expired" | null;

export interface TranslationsView {
  outbox: Sent[];
  /** Waiting for the network or a login, of this account or of nobody. */
  waiting: Sent[];
  /** Waiting for this account to say that they are its own. */
  unclaimed: Sent[];
  /** Not accepted, by the PDS or by Leksis: `reason` says why. */
  problems: Sent[];
  obstacle: Obstacle;
  connected: boolean;
}

let session: { agent: Agent; did: string } | null = null;
let ask: ((uris: string[]) => Promise<ContributionStatus[]>) | null = null;
let obstacle: Obstacle = null;
/** Own texts the API has, or that were refused: what was fetched before does not show them. */
const settled = new Map<string, OwnText>();

export function translations(): TranslationsView {
  if (view) return view;
  const { outbox } = read();
  const did = session?.did ?? null;
  const own = outbox.filter((x) => x.did === null || x.did === did || did === null);
  view = {
    outbox,
    waiting: own.filter((x) => x.state === "waiting" && (did === null || x.did === did)),
    unclaimed: did === null ? [] : own.filter((x) => x.did === null),
    problems: own.filter((x) => x.state === "failed" || x.state === "refused"),
    obstacle, connected: did !== null,
  };
  return view;
}
export function onTranslationsChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function ownText(corpus: string, language: string, address: number): OwnText | null {
  const place = placeOf(corpus, language, address);
  const did = session?.did ?? null;
  const last = translations().outbox.filter((x) => placeOfRecord(x.record) === place && (did === null || x.did === null || x.did === did)).at(-1);
  // One that was not accepted is shown apart, with its reason: the sentence keeps the text it had.
  return last && last.state !== "refused" && last.state !== "failed" ? { text: last.record.text, state: last.state } : (settled.get(place) ?? null);
}

// ---- the field, and where the person is --------------------------------------------------------

export const draft = (place: string): string | null => read().drafts[place] ?? null;
export function keepDraft(place: string, text: string | null): void {
  if ((read().drafts[place] ?? null) === text) return;
  update((s) => {
    if (text === null) delete s.drafts[place];
    else s.drafts[place] = text;
  });
}
export const stoppedAt = (corpus: string, language: string): number | null => read().places[`${corpus}/${language}`] ?? null;
export function stopAt(corpus: string, language: string, address: number): void {
  update((s) => {
    s.places[`${corpus}/${language}`] = address;
    s.languages = [language, ...s.languages.filter((l) => l !== language)].slice(0, 10);
  });
}
export const readLanguage = (): string | null => read().from;
export const chooseReadLanguage = (tag: string): void => update((s) => void (s.from = tag));
export const translatedLanguages = (): string[] => read().languages;
export const wasTold = (licence: string | null): boolean => read().told.includes(licence ?? "");

// ---- saving ------------------------------------------------------------------------------------

const ALPHABET = "234567abcdefghijklmnopqrstuvwxyz";
let lastTid = 0;
/** A record key as PDSs make them: the time in microseconds, so that keys sort by time. */
export function newRecordKey(): string {
  lastTid = Math.max(Date.now() * 1000, lastTid + 1);
  const encode = (n: number, length: number) => {
    let out = "";
    for (let i = 0; i < length; i++) {
      out = ALPHABET[n % 32]! + out;
      n = Math.floor(n / 32);
    }
    return out;
  };
  return encode(lastTid, 11) + encode(Math.floor(Math.random() * 1024), 2);
}

/** Save a text: it is kept here at once, and written on the PDS behind. `licence`: what the person was told. */
export function saveTranslation(record: LeksisSegmentRecord, first: boolean, licence: string | null): void {
  const place = placeOfRecord(record);
  const did = session?.did ?? null;
  update((s) => {
    delete s.drafts[place];
    if (!s.told.includes(licence ?? "")) s.told.push(licence ?? "");
    // What was refused is replaced by the new try.
    s.outbox = s.outbox.filter((x) => !(placeOfRecord(x.record) === place && x.did === did && (x.state === "failed" || x.state === "refused")));
    const last = s.outbox.filter((x) => placeOfRecord(x.record) === place && x.did === did).at(-1);
    if (last?.record.text === record.text) return;
    // Nobody can have seen it yet: corrected on the spot, without a second record.
    if (last?.state === "waiting" && !last.tried) last.record = { ...last.record, text: record.text, createdAt: record.createdAt };
    else s.outbox.push({ id: newRecordKey(), did, record, first, state: "waiting" });
  });
  settled.delete(place);
  void send();
}

/** Forget a text that was not accepted; it goes back to the field if `keep`. */
export function dismiss(id: string, keep: boolean): void {
  update((s) => {
    const x = s.outbox.find((y) => y.id === id);
    if (!x) return;
    if (keep) s.drafts[placeOfRecord(x.record)] = x.record.text;
    s.outbox = s.outbox.filter((y) => y !== x);
  });
}

// ---- the account -------------------------------------------------------------------------------

/** Logging in was asked for by a page where people translate: what waits here is then the account's. */
export function loginAsked(): void {
  try {
    sessionStorage.setItem(LOGIN_KEY, "1");
  } catch {
    // They will be asked instead.
  }
}

/** Called when the connected account changes. `statuses` asks the API what became of records. */
export function connectTranslations(agent: Agent | null, did: string | null, statuses: (uris: string[]) => Promise<ContributionStatus[]>): void {
  session = agent && did ? { agent, did } : null;
  ask = statuses;
  obstacle = null;
  settled.clear();
  let asked = false;
  try {
    asked = sessionStorage.getItem(LOGIN_KEY) !== null;
    if (session) sessionStorage.removeItem(LOGIN_KEY);
  } catch {
    // As above.
  }
  if (session && asked) claimTranslations();
  else {
    changed();
    void send();
  }
  askSoon(true);
}

/** The texts written logged out are this account's. */
export function claimTranslations(): void {
  const did = session?.did;
  if (!did) return;
  update((s) => s.outbox.forEach((x) => (x.did ??= did)));
  void send();
}

/** Why a record was not written: nothing answered, the login is over, or the PDS will not have it. */
function reasonOf(err: unknown): "offline" | "expired" | "failed" {
  const e = err as { status?: number; error?: string; name?: string; cause?: unknown };
  const names = [e.error, e.name, (e.cause as { name?: string } | undefined)?.name].join(" ");
  if (e.status === 401 || /Token|AuthMissing|AuthenticationRequired|InsufficientScope|ScopeMissing/i.test(names)) return "expired";
  // Without an answer, `@atproto/api` gives 1.
  if (!e.status || e.status < 400 || e.status >= 500 || e.status === 429 || e.status === 408) return "offline";
  return "failed";
}

let sending: Promise<void> | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let failures = 0;

/** Write what is waiting, in order. Never throws. */
export function send(): Promise<void> {
  sending ??= (navigator.locks ? navigator.locks.request("leksis.translations", sendAll) : sendAll()).then(
    () => undefined,
    (err: unknown) => console.error("translations not sent:", err),
  ).finally(() => {
    sending = null;
  });
  return sending;
}

async function sendAll(): Promise<void> {
  clearTimeout(retry);
  for (;;) {
    const current = session;
    const next = current && read().outbox.find((x) => x.did === current.did && x.state === "waiting");
    if (!current || !next) return;
    const note = (change: Partial<Sent>) => update((s) => void Object.assign(s.outbox.find((x) => x.id === next.id) ?? {}, change));
    // Known to be offline: it is not even tried, and can still be corrected on the spot.
    if (navigator.onLine === false) return later("offline");
    note({ tried: true });
    try {
      await current.agent.com.atproto.repo.putRecord({
        repo: current.did, collection: LEKSIS_SEGMENT_COLLECTION, rkey: next.id, record: { ...next.record },
      });
    } catch (err) {
      const why = reasonOf(err);
      if (why !== "failed") {
        console.warn("translation kept, to be sent later:", err);
        // A login that changed meanwhile has its own state.
        return session === current ? later(why) : undefined;
      }
      note({ state: "failed", reason: err instanceof Error ? err.message : String(err) });
      continue;
    }
    failures = 0;
    obstacle = null;
    note({ state: "written" });
    askSoon(true);
  }
}

function later(why: "offline" | "expired"): void {
  obstacle = why;
  changed();
  if (why === "offline") retry = setTimeout(() => void send(), RETRY_MS[Math.min(failures++, RETRY_MS.length - 1)]);
}

// ---- what became of them -----------------------------------------------------------------------

let asking: ReturnType<typeof setTimeout> | undefined;
let asks = 0;
function askSoon(fresh: boolean): void {
  if (fresh) asks = 0;
  clearTimeout(asking);
  if (read().outbox.some((x) => x.state === "written")) asking = setTimeout(() => void askNow(), ASK_MS[Math.min(asks++, ASK_MS.length - 1)]);
}

async function askNow(): Promise<void> {
  const written = read().outbox.filter((x) => x.state === "written").slice(0, 50);
  const uriOf = (x: Sent) => `at://${x.did}/${LEKSIS_SEGMENT_COLLECTION}/${x.id}`;
  const found = (await ask?.(written.map(uriOf)).catch(() => null)) ?? [];
  const by = new Map(found.filter((f) => f.state !== "unknown").map((f) => [f.uri, f]));
  if (by.size) {
    update((s) => {
      s.outbox = s.outbox.filter((x) => {
        const f = by.get(uriOf(x));
        if (!f || x.state !== "written") return true;
        if (f.state === "refused") {
          Object.assign(x, { state: "refused", reason: f.reason });
          return true;
        }
        // Known by the API, or deleted by its author.
        const place = placeOfRecord(x.record);
        if (f.state === "indexed") settled.set(place, { text: x.record.text, state: "indexed", ...(f.version && { version: f.version }) });
        return false;
      });
    });
  }
  askSoon(by.size > 0);
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void send());
  // Another tab typed or saved something.
  window.addEventListener("storage", (e) => e.key === STORAGE_KEY && changed());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void send();
    askSoon(true);
  });
}
