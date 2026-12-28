// The learner's activity grid (plugin plan §4, ADR-0023): one `eu.leksis.practice` record per day on
// their own PDS, written and read here directly.
//
// What was done is noted in this browser first, as a part not saved yet. Saving a day adds that part
// to what the PDS holds, on condition that the record has not changed since it was read
// (`swapRecord`): another device's rounds are added to, never replaced. The part is then taken away
// from this browser, so a day is never counted twice.
//
// An account that is logged in has its days there: nothing is asked (ADR-0032). Logged out, the grid stays here.
//
// Where the learner stands (levels, hidden languages, courses, finished lessons) goes with it, in one
// `eu.leksis.progress` record. It needs no part kept aside: two copies of it merge by themselves
// (packages/types/src/progress.ts).

import type { Agent } from "@atproto/api";
import {
  addPractice,
  isEmptyProgress,
  LEKSIS_PRACTICE_COLLECTION,
  LEKSIS_PROGRESS_COLLECTION,
  LEKSIS_PROGRESS_RKEY,
  mergePracticeDays,
  mergeProgress,
  NO_PROGRESS,
  parsePracticeRecord,
  parseProgress,
  practiceDate,
  sameProgress,
  subtractPractice,
  type LearnerProgress,
  type LeksisPracticeRecord,
  type LeksisProgressRecord,
  type PracticeDay,
  type PracticeDays,
} from "@leksis/types";
import { reasonOf } from "./translations";

const STORAGE_KEY = "leksis.practice.v1";
/** Rounds follow each other quickly: they are saved together. */
const SAVE_AFTER_MS = 20_000;
/** A page shown again reads the PDS anew after this long: another device may have written. */
const READ_AFTER_MS = 5 * 60_000;
const MAX_PAGES = 50;

/** One attempt to save a day, kept until it is known whether it arrived. */
interface Sending {
  date: string;
  /** The version it was built on; null when the day had no record. */
  base: string | null;
  part: PracticeDay;
  record: LeksisPracticeRecord;
  /** Its first try was answered "the record has changed". */
  refused?: boolean;
}

/** What a browser of before ADR-0032 noted of the answers it was given is no longer read. */
interface Account {
  /** The days on its PDS, as last read or written. */
  saved: Record<string, PracticeDay>;
  sending?: Sending;
}

interface Store {
  /**
   * Days, or parts of days, that only this browser has: by account, "" as long as none ever connected.
   * As for the learner session (learner-owner.ts), the next account to connect takes those if it has none.
   */
  unsaved: Record<string, Record<string, PracticeDay>>;
  accounts: Record<string, Account>;
  /** The account last connected here: its grid shows while its login cannot be opened. Null once logged out. */
  last: string | null;
}

let memory: Store = { unsaved: {}, accounts: {}, last: null };

/** Read from storage each time: another tab may have written since. */
function read(): Store {
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Store> | null;
    return s ? { unsaved: s.unsaved ?? {}, accounts: s.accounts ?? {}, last: s.last ?? null } : memory;
  } catch {
    return memory;
  }
}

const listeners = new Set<() => void>();
function changed(): void {
  snapshot = null;
  listeners.forEach((f) => f());
}

/** Change the store in one step: nothing else runs between the reading and the writing. */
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

const accountOf = (s: Store, did: string): Account => (s.accounts[did] ??= { saved: {} });

/**
 * The learner session of this browser: takes up what the account's record holds (null: no record)
 * and gives back what it then knows.
 */
export type ExchangeProgress = (did: string, record: LearnerProgress | null) => Promise<LearnerProgress>;

/** Tell the server that this browser's session is the account's (account.ts). May be said again. */
export type LinkSession = () => Promise<void>;

/** Told once the account was read: whether it had any practice day or progress before this browser wrote to it. */
export type DecideSession = (hasProgress: boolean) => void;

let session: { agent: Agent; did: string; exchange: ExchangeProgress | null; link: LinkSession | null; decide: DecideSession | null } | null = null;
/** The PDS was read since this account connected. */
let known = false;
let failed = false;
/** It failed because the login is over: only logging in again helps. */
let expired = false;
/** The account's server refused the progress record for its size. */
let tooLarge = false;
/** `PracticeView.had`. */
let had: boolean | null = false;

// ---- what the pages show -----------------------------------------------------------------------

export interface PracticeView {
  days: PracticeDays;
  /** Where the grid is kept. */
  place: "browser" | "account";
  /** Days are waiting here to be saved, and the last attempt failed. */
  failed: boolean;
  /** And it will fail until they log in again. */
  expired: boolean;
  /** This browser holds days the account does not have. */
  unsaved: boolean;
  /** The latest levels, courses and lessons are not on the account: the record is larger than its server accepts. */
  progressTooLarge: boolean;
  /** Whether the account held any practice day or progress when it connected; null until its server has said so. False without one. */
  had: boolean | null;
}

let snapshot: PracticeView | null = null;
export function practiceView(): PracticeView {
  if (snapshot) return snapshot;
  const s = read();
  const did = session?.did ?? s.last;
  const account = did === null ? undefined : s.accounts[did];
  const own = did === null ? undefined : s.unsaved[did];
  const days = mergePracticeDays(account?.saved, own, s.unsaved[""]);
  const unsaved = Object.keys({ ...own, ...s.unsaved[""] }).length > 0;
  snapshot = { days, place: session ? "account" : "browser", failed: failed && unsaved, expired: failed && expired, unsaved, progressTooLarge: tooLarge, had };
  return snapshot;
}

export function onPracticeChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

// ---- noting what was done ----------------------------------------------------------------------

function note(part: PracticeDay): void {
  const date = practiceDate(new Date());
  update((s) => {
    const days = (s.unsaved[session?.did ?? s.last ?? ""] ??= {});
    days[date] = addPractice(days[date], part);
  });
  saveSoon();
}

/** An exercise was answered. */
export const noteRound = (): void => note({ rounds: 1, lessons: [] });
/** A lesson was opened, or its recording listened to in full. */
export const noteLesson = (plugin: string, lesson: string, listened: boolean): void => note({ rounds: 0, lessons: [{ plugin, lesson, listened }] });

// ---- the account -------------------------------------------------------------------------------

/** Called when the connected account changes. Without `exchange`, only the days are saved. `loggedOut`: the last account is gone. */
export function connectPractice(agent: Agent | null, did: string | null, exchange: ExchangeProgress | null = null, loggedOut = false, link: LinkSession | null = null, decide: DecideSession | null = null): void {
  session = agent && did ? { agent, did, exchange, link, decide } : null;
  had = session ? null : false;
  known = false;
  failed = false;
  expired = false;
  tooLarge = false;
  if (session && did) {
    update((s) => void (s.last = did));
  } else if (loggedOut) {
    // What is on the account is read there again. Days not saved yet wait for its next login.
    update((s) => {
      for (const account of Object.values(s.accounts)) account.saved = {};
      s.last = null;
    });
  }
  else changed();
  void syncPractice();
}

/** A level, a course, a finished lesson or a hidden language changed: saved with the next days. */
export const progressChanged = (): void => saveSoon();

let timer: ReturnType<typeof setTimeout> | undefined;
function saveSoon(): void {
  if (!session) return;
  timer ??= setTimeout(() => void syncPractice(false), SAVE_AFTER_MS);
}

/** One tab at a time: two would send the same part. */
export async function alone(work: () => Promise<void>): Promise<void> {
  await (navigator.locks ? navigator.locks.request("leksis.practice", work) : work());
}

let queue: Promise<unknown> = Promise.resolve();
let readAt = 0;

/** Read the days on the PDS (unless `reread` is false and they are known), then save what is waiting. Never throws. */
export function syncPractice(reread = true): Promise<void> {
  clearTimeout(timer);
  timer = undefined;
  const run = queue.then(async () => {
    const current = session;
    if (!current) return;
    try {
      await alone(async () => {
        const connected = () => session === current;
        const { agent, did, exchange, link, decide } = current;
        try {
          const found = exchange && (await readProgress(agent, did));
          if (found && had === null && connected()) {
            had = true;
            changed();
          }
          if (reread || !known) await readDays(agent, did);
          if (!connected()) return;
          // Once, on connecting: what is done logged out afterwards, in another tab, is not this account's.
          if (!known) {
            const hasProgress = !!found || Object.keys(read().accounts[did]?.saved ?? {}).length > 0;
            had = hasProgress;
            takeDays(did, hasProgress);
            decide?.(hasProgress);
          }
          known = true;
          changed();
          await saveDays(agent, did, connected);
          if (exchange) await saveProgress(agent, did, exchange, found, connected);
        } finally {
          // Whatever became of the rest: it says itself when it could not, and is tried again with the next save.
          if (connected()) await link?.();
        }
      });
      failed = false;
    } catch (err) {
      console.error("practice days not synchronized:", err);
      if (session === current) {
        failed = true;
        expired = reasonOf(err) === "expired";
      }
    }
    changed();
  });
  queue = run;
  return run;
}

/** The days of a browser nobody was logged in to: for an account that has nothing yet, else dropped (ADR-0033). */
function takeDays(did: string, hasProgress: boolean): void {
  if (!read().unsaved[""]) return;
  update((s) => {
    if (!hasProgress) s.unsaved[did] = mergePracticeDays(s.unsaved[did], s.unsaved[""]);
    delete s.unsaved[""];
  });
}

async function readDays(agent: Agent, did: string): Promise<void> {
  const saved: Record<string, PracticeDay> = {};
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const { data } = await agent.com.atproto.repo.listRecords({ repo: did, collection: LEKSIS_PRACTICE_COLLECTION, limit: 100, cursor });
    for (const { uri, value } of data.records) {
      const r = parsePracticeRecord(value);
      if (r && uri.endsWith(`/${r.date}`)) saved[r.date] = { rounds: r.rounds, lessons: r.lessons };
    }
    cursor = data.cursor;
    if (!cursor || !data.records.length) break;
  }
  readAt = Date.now();
  update((s) => void (accountOf(s, did).saved = saved));
}

async function saveDays(agent: Agent, did: string, connected: () => boolean): Promise<void> {
  const s = read();
  // An attempt cut short is settled first, whatever its day.
  const dates = new Set([...(s.accounts[did]?.sending ? [s.accounts[did].sending.date] : []), ...Object.keys(s.unsaved[did] ?? {}).sort()]);
  for (const date of dates) {
    if (!connected()) return;
    await saveDay(agent, did, date);
  }
}

const errorName = (err: unknown): unknown => (err as { error?: unknown } | null)?.error;

async function saveDay(agent: Agent, did: string, date: string): Promise<void> {
  const where = { repo: did, collection: LEKSIS_PRACTICE_COLLECTION, rkey: date };
  for (let turn = 0; turn < 6; turn++) {
    const found = await agent.com.atproto.repo.getRecord(where).then(
      ({ data }) => ({ cid: data.cid ?? null, record: parsePracticeRecord(data.value) }),
      (err: unknown) => {
        if (errorName(err) === "RecordNotFound") return { cid: null, record: null };
        throw err;
      },
    );

    // An earlier attempt whose answer never came: did it arrive?
    const before = read().accounts[did]?.sending;
    if (before && found.cid !== before.base) {
      if (arrived(before, found.record)) settle(did, before, found.record!);
      else update((s) => void delete accountOf(s, did).sending);
    }

    const s = read();
    const part = s.unsaved[did]?.[date];
    let sending = s.accounts[did]?.sending;
    const firstTime = !sending;
    // Not arrived, and the record is still the one it was built on: exactly the same one again, so
    // that at most one of the two is accepted.
    if (!sending) {
      if (!part) return;
      const record: LeksisPracticeRecord = { $type: LEKSIS_PRACTICE_COLLECTION, date, ...addPractice(found.record ?? undefined, part), createdAt: new Date().toISOString() };
      const next: Sending = { date, base: found.cid, part, record };
      sending = next;
      update((st) => void (accountOf(st, did).sending = next));
    }
    try {
      await agent.com.atproto.repo.putRecord({ ...where, record: { ...sending.record }, swapRecord: sending.base });
    } catch (err) {
      if (errorName(err) !== "InvalidSwap") throw err;
      // Another device wrote in between: the next turn adds to what it wrote. Or the browser itself
      // sent this twice over a broken connection, and the first one arrived: the next turn sees it.
      const refused = { ...sending, refused: true };
      if (firstTime) update((st) => void (accountOf(st, did).sending = refused));
      continue;
    }
    settle(did, sending, sending.record);
    // More may have been noted meanwhile: it goes with the next save.
    return;
  }
  throw new Error(`the record of ${date} keeps changing`);
}

/**
 * Whether an attempt is in the record found since. Refused at once, it is only there if the record is
 * that very one. Otherwise another device may have written after it: its rounds are then in the
 * total, and a total that could not hold them shows that it never arrived.
 */
function arrived(sent: Sending, found: LeksisPracticeRecord | null): boolean {
  if (!found) return false;
  if (found.createdAt === sent.record.createdAt) return true;
  if (sent.refused) return false;
  return found.rounds >= sent.record.rounds && subtractPractice({ rounds: 0, lessons: sent.record.lessons }, found) === null;
}

/** The part is on the PDS: it leaves this browser in the same step as the saved day is noted. */
function settle(did: string, sent: Sending, now: LeksisPracticeRecord): void {
  update((s) => {
    const account = accountOf(s, did);
    account.saved[sent.date] = { rounds: now.rounds, lessons: now.lessons };
    delete account.sending;
    const days = s.unsaved[did];
    const day = days?.[sent.date];
    if (!days || !day) return;
    const left = subtractPractice(day, sent.part);
    if (left) days[sent.date] = left;
    else delete days[sent.date];
  });
}

// ---- where the learner stands ------------------------------------------------------------------

interface FoundProgress {
  cid: string | null;
  /** Null when what is stored cannot be understood: written by something newer, or by hand. */
  progress: LearnerProgress | null;
}

/** The account's progress record; null when it has none. */
async function readProgress(agent: Agent, did: string): Promise<FoundProgress | null> {
  let data: { cid?: string; value: unknown };
  try {
    ({ data } = await agent.com.atproto.repo.getRecord({ repo: did, collection: LEKSIS_PROGRESS_COLLECTION, rkey: LEKSIS_PROGRESS_RKEY }));
  } catch (err) {
    if (errorName(err) === "RecordNotFound") return null;
    throw err;
  }
  return { cid: data.cid ?? null, progress: parseProgress(data.value) };
}

async function saveProgress(agent: Agent, did: string, exchange: ExchangeProgress, first: FoundProgress | null, connected: () => boolean): Promise<void> {
  let found = first;
  for (let turn = 0; turn < 6; turn++) {
    if (!connected()) return;
    const theirs = found ? found.progress : NO_PROGRESS;
    // Never overwritten with the little that was understood of it.
    if (!theirs) throw new Error("the progress record cannot be read");
    const merged = mergeProgress(theirs, await exchange(did, found && theirs));
    if (!connected()) return;
    if (isEmptyProgress(merged) || (found && sameProgress(merged, theirs))) {
      tooLarge = false;
      return;
    }
    const record: LeksisProgressRecord = { $type: LEKSIS_PROGRESS_COLLECTION, ...merged, createdAt: new Date().toISOString() };
    try {
      await agent.com.atproto.repo.putRecord({
        repo: did, collection: LEKSIS_PROGRESS_COLLECTION, rkey: LEKSIS_PROGRESS_RKEY, record: { ...record }, swapRecord: found?.cid ?? null,
      });
      tooLarge = false;
      return;
    } catch (err) {
      if ((err as { status?: unknown } | null)?.status === 413) {
        // Nothing is cut to make it fit: the record stays as it was, and the learner session has it all.
        tooLarge = connected();
        return;
      }
      if (errorName(err) !== "InvalidSwap") throw err;
      // Another device wrote in between: put together with what it wrote.
      found = await readProgress(agent, did);
    }
  }
  throw new Error("the progress record keeps changing");
}

/** Nothing is saved on the account any more, until it connects again or what this gives is called. What was under way ends first. */
export async function stopPractice(): Promise<() => void> {
  const stopped = session;
  session = null;
  clearTimeout(timer);
  timer = undefined;
  await queue;
  return () => {
    if (session || !stopped) return;
    session = stopped;
    changed();
    void syncPractice();
  };
}

/** Their data was deleted: nothing of the account is kept here. */
export function forgetPractice(did: string): void {
  update((s) => {
    delete s.accounts[did];
    delete s.unsaved[did];
    if (s.last === did) s.last = null;
  });
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void syncPractice());
  // Another tab noted or saved something.
  window.addEventListener("storage", (e) => e.key === STORAGE_KEY && changed());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      if (timer !== undefined) void syncPractice(false);
    } else if (session && Date.now() - readAt > READ_AFTER_MS) void syncPractice();
  });
}
