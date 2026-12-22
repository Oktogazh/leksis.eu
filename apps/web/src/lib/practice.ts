// The learner's activity grid (plugin plan §4, ADR-0023): one `eu.leksis.practice` record per day on
// their own PDS, written and read here directly.
//
// What was done is noted in this browser first, as a part not saved yet. Saving a day adds that part
// to what the PDS holds, on condition that the record has not changed since it was read
// (`swapRecord`): another device's rounds are added to, never replaced. The part is then taken away
// from this browser, so a day is never counted twice.
//
// Nothing is written before the learner has agreed, since a PDS is public. Logged out, or refused,
// the grid stays here.

import type { Agent } from "@atproto/api";
import {
  addPractice,
  LEKSIS_PRACTICE_COLLECTION,
  mergePracticeDays,
  parsePracticeRecord,
  practiceDate,
  subtractPractice,
  type LeksisPracticeRecord,
  type PracticeDay,
  type PracticeDays,
} from "@leksis/types";
import { deleteRecords, type RepoRecord } from "./pds-repo";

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

interface Account {
  choice?: "agreed" | "refused";
  /** The days on its PDS, as last read or written. */
  saved: Record<string, PracticeDay>;
  sending?: Sending;
  /** Days whose records are being deleted: they come back here once the records are gone. */
  leaving?: Record<string, PracticeDay>;
}

interface Store {
  /** Days, or parts of days, that only this browser has: by account, "" for those done logged out. */
  unsaved: Record<string, Record<string, PracticeDay>>;
  accounts: Record<string, Account>;
  /** The account last connected here: logged out, its grid still shows. */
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

let session: { agent: Agent; did: string } | null = null;
/** The PDS was read since this account connected: only then is it known whether to ask. */
let known = false;
let failed = false;

// ---- what the pages show -----------------------------------------------------------------------

export interface PracticeView {
  days: PracticeDays;
  /** Where the grid is kept. `ask`: connected, and the learner has not been asked yet. */
  place: "browser" | "loading" | "ask" | "agreed" | "refused";
  /** Days are waiting here to be saved, and the last attempt failed. */
  failed: boolean;
  /** This browser holds days the account does not have. */
  unsaved: boolean;
  /** Days known to be on the account's PDS. */
  saved: number;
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
  const place = !session ? "browser" : (account?.choice ?? (known ? "ask" : "loading"));
  snapshot = { days, place, failed: failed && unsaved, unsaved, saved: Object.keys(account?.saved ?? {}).length };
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
    const days = (s.unsaved[session?.did ?? ""] ??= {});
    days[date] = addPractice(days[date], part);
  });
  saveSoon();
}

/** An exercise was answered. */
export const noteRound = (): void => note({ rounds: 1, lessons: [] });
/** A lesson was opened, or its recording listened to in full. */
export const noteLesson = (plugin: string, lesson: string, listened: boolean): void => note({ rounds: 0, lessons: [{ plugin, lesson, listened }] });

// ---- the account -------------------------------------------------------------------------------

/** Called when the connected account changes. */
export function connectPractice(agent: Agent | null, did: string | null): void {
  session = agent && did ? { agent, did } : null;
  known = false;
  failed = false;
  if (session) update((s) => void (s.last = did));
  else changed();
  void syncPractice();
}

/** The learner's answer to the notice. */
export function choosePractice(choice: "agreed" | "refused"): void {
  if (!session) return;
  const { did } = session;
  update((s) => void (accountOf(s, did).choice = choice));
  if (choice === "agreed") void syncPractice();
}

let timer: ReturnType<typeof setTimeout> | undefined;
function saveSoon(): void {
  if (!session) return;
  timer ??= setTimeout(() => void syncPractice(false), SAVE_AFTER_MS);
}

/** One tab at a time: two would send the same part. */
async function alone(work: () => Promise<void>): Promise<void> {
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
        if (reread || !known) await readDays(current.agent, current.did);
        if (session !== current) return;
        known = true;
        changed();
        await saveDays(current.agent, current.did, () => session === current);
      });
      failed = false;
    } catch (err) {
      console.error("practice days not synchronized:", err);
      if (session === current) failed = true;
    }
    changed();
  });
  queue = run;
  return run;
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
  update((s) => {
    const account = accountOf(s, did);
    account.saved = saved;
    comeBack(s, did);
    // Records are there: this learner has already agreed, on another device.
    if (!account.choice && Object.keys(saved).length) account.choice = "agreed";
  });
}

/** The days being withdrawn that are no longer on the PDS belong to this browser again. */
function comeBack(s: Store, did: string): void {
  const account = accountOf(s, did);
  const gone = Object.entries(account.leaving ?? {}).filter(([date]) => !account.saved[date]);
  if (gone.length) s.unsaved[did] = mergePracticeDays(Object.fromEntries(gone), s.unsaved[did]);
  delete account.leaving;
}

async function saveDays(agent: Agent, did: string, connected: () => boolean): Promise<void> {
  const agreed = () => connected() && read().accounts[did]?.choice === "agreed";
  if (!agreed()) return;
  // What was done logged out now belongs to this account.
  update((s) => {
    s.unsaved[did] = mergePracticeDays(s.unsaved[did], s.unsaved[""]);
    delete s.unsaved[""];
  });
  const s = read();
  // An attempt cut short is settled first, whatever its day.
  const dates = new Set([...(s.accounts[did]?.sending ? [s.accounts[did].sending.date] : []), ...Object.keys(s.unsaved[did] ?? {}).sort()]);
  for (const date of dates) {
    if (!agreed()) return;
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

/**
 * Keep the grid in this browser only: the days saved on the PDS come back here and their records are
 * deleted. Throws when it could not finish; what is left can be deleted by calling it again.
 */
export function withdrawPractice(): Promise<void> {
  const current = session;
  if (!current) return Promise.resolve();
  const { agent, did } = current;
  choosePractice("refused");
  const run = queue.then(() =>
    alone(async () => {
      // An attempt cut short may have arrived: settle it before reading the days.
      const sending = read().accounts[did]?.sending;
      await readDays(agent, did);
      if (sending) {
        const { data } = await agent.com.atproto.repo
          .getRecord({ repo: did, collection: LEKSIS_PRACTICE_COLLECTION, rkey: sending.date })
          .catch((err: unknown) => {
            if (errorName(err) === "RecordNotFound") return { data: { value: null } };
            throw err;
          });
        const found = parsePracticeRecord(data.value);
        if (arrived(sending, found)) settle(did, sending, found!);
        else update((s) => void delete accountOf(s, did).sending);
      }
      const dates = Object.keys(read().accounts[did]?.saved ?? {}).sort();
      for (let i = 0; i < dates.length; i += 50) {
        const batch = dates.slice(i, i + 50);
        // Noted first: if the answer is lost, the next reading of the PDS tells which are gone.
        update((s) => {
          const account = accountOf(s, did);
          account.leaving = Object.fromEntries(batch.map((date) => [date, account.saved[date]!]));
        });
        await deleteRecords(
          agent,
          did,
          batch.map((rkey): RepoRecord => ({ uri: `at://${did}/${LEKSIS_PRACTICE_COLLECTION}/${rkey}`, cid: "", collection: LEKSIS_PRACTICE_COLLECTION, rkey, value: {}, createdAt: null })),
        );
        update((s) => {
          for (const date of batch) delete accountOf(s, did).saved[date];
          comeBack(s, did);
        });
      }
    }),
  );
  queue = run.catch(() => undefined);
  return run;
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
