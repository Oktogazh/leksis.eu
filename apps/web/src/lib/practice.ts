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
//
// Where the learner stands (levels, hidden languages, courses, finished lessons) goes with it, in one
// `eu.leksis.progress` record. It needs no part kept aside: two copies of it merge by themselves
// (packages/types/src/progress.ts). It is agreed to apart, as `progress`, since someone may have
// agreed to the days alone.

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
import { deleteRecords, type RepoRecord } from "./pds-repo";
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

interface Account {
  choice?: "agreed" | "refused";
  /** The same for the progress record. Absent: not asked yet. */
  progress?: "agreed" | "refused";
  /**
   * The same for the weight of their votes: the server is told whose session this is (ADR-0027). Absent: not asked in
   * this browser, since they agreed before the notice spoke of it, or on another device.
   */
  weighing?: "agreed" | "refused";
  /**
   * The same for their name, seen by the owners of the courses they follow (ADR-0031). Absent: not asked, as above. Until
   * they agree they are a number to them.
   */
  naming?: "agreed" | "refused";
  /** The server has their agreement about their votes; about their name. */
  weighed?: true;
  named?: true;
  /** The server is still to be told that no levels weigh in their votes any more. Kept until it answers. */
  unweigh?: true;
  /** The server is still to be told that no owner sees their name any more. Kept until it answers. */
  unname?: true;
  /** The server is still to be told that no session is this account's any more. Kept until it answers. */
  detach?: true;
  /** The progress record was on the PDS when last looked at. */
  progressSaved?: boolean;
  /**
   * Its records were removed from another device, and the learner has not been asked again since. Days
   * still there (a removal cut short, or under way) then say nothing about what they agreed to.
   */
  removed?: true;
  /** The days on its PDS, as last read or written. */
  saved: Record<string, PracticeDay>;
  sending?: Sending;
  /** Days whose records are being deleted: they come back here once the records are gone. */
  leaving?: Record<string, PracticeDay>;
}

interface Store {
  /**
   * Days, or parts of days, that only this browser has: by account, "" as long as none ever connected.
   * As for the learner session (learner-owner.ts), the next account to connect takes those.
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

/** What the server is told of this account's agreements (account.ts). All of it may be said again. */
export interface LevelsOwner {
  /** This browser's levels weigh in its votes: see `linkAccount`. No browser's do. */
  link: (before: boolean) => Promise<"done" | "gone" | null>;
  unweigh: () => Promise<void>;
  /** The same for the name shown to the owners of courses. */
  show: (before: boolean) => Promise<"done" | "gone" | null>;
  hide: () => Promise<void>;
  /** No browser is linked to the account in any way. */
  unlink: () => Promise<void>;
}

let session: { agent: Agent; did: string; exchange: ExchangeProgress | null; owner: LevelsOwner | null } | null = null;
/** The PDS was read since this account connected: only then is it known whether to ask. */
let known = false;
let failed = false;
/** It failed because the login is over: only logging in again helps. */
let expired = false;
/** The account's server refused the progress record for its size. */
let tooLarge = false;

// ---- what the pages show -----------------------------------------------------------------------

export interface PracticeView {
  days: PracticeDays;
  /** Where the grid is kept. `ask`: connected, and the learner has not been asked yet. */
  place: "browser" | "loading" | "ask" | "agreed" | "refused";
  /** Days are waiting here to be saved, and the last attempt failed. */
  failed: boolean;
  /** And it will fail until they log in again. */
  expired: boolean;
  /** This browser holds days the account does not have. */
  unsaved: boolean;
  /** Days known to be on the account's PDS. */
  saved: number;
  /** Levels, courses and finished lessons. `ask`: the days are saved, and the learner has not been asked about these. */
  progress: "browser" | "ask" | "agreed" | "refused";
  /** Votes weigh by these levels. `ask`: they are saved, and the learner has not been asked about this. */
  weighing: "browser" | "ask" | "agreed" | "refused";
  /** The owners of their courses see their name. `ask`: as above. */
  naming: "browser" | "ask" | "agreed" | "refused";
  /** They are known to be on the account's PDS. */
  progressSaved: boolean;
  /** Its latest changes are not: the record is larger than the account's server accepts. */
  progressTooLarge: boolean;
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
  const progress = place === "agreed" ? (account?.progress ?? (known ? "ask" : "browser")) : place === "refused" ? "refused" : "browser";
  snapshot = {
    days, place, failed: failed && unsaved, expired: failed && expired, unsaved, saved: Object.keys(account?.saved ?? {}).length,
    progress, weighing: progress === "agreed" ? (account?.weighing ?? "ask") : "browser", naming: progress === "agreed" ? (account?.naming ?? "ask") : "browser",
    progressSaved: account?.progressSaved === true, progressTooLarge: tooLarge,
  };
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
export function connectPractice(agent: Agent | null, did: string | null, exchange: ExchangeProgress | null = null, loggedOut = false, owner: LevelsOwner | null = null): void {
  session = agent && did ? { agent, did, exchange, owner } : null;
  known = false;
  failed = false;
  expired = false;
  tooLarge = false;
  if (session && did) {
    update((s) => {
      s.last = did;
      if (!s.unsaved[""]) return;
      s.unsaved[did] = mergePracticeDays(s.unsaved[did], s.unsaved[""]);
      delete s.unsaved[""];
    });
  } else if (loggedOut) update((s) => void (s.last = null));
  else changed();
  void syncPractice();
}

/** The answer to a notice that also speaks of votes. */
function answered(account: Account, choice: "agreed" | "refused"): void {
  account.weighing = choice;
  delete account.weighed;
  delete account.unweigh;
  if (choice === "agreed") delete account.detach;
}

/** …and of the owners of courses. */
function nameAnswered(account: Account, choice: "agreed" | "refused"): void {
  account.naming = choice;
  delete account.named;
  delete account.unname;
}

/** The learner's answer to the notice, for the days and for where they stand. */
export function choosePractice(choice: "agreed" | "refused"): void {
  if (!session) return;
  const { did } = session;
  update((s) => {
    const account = accountOf(s, did);
    Object.assign(account, { choice, progress: choice });
    answered(account, choice);
    nameAnswered(account, choice);
    delete account.removed;
  });
  if (choice === "agreed") void syncPractice();
}

/** The answer of someone who had agreed to the days alone. */
export function chooseProgress(choice: "agreed" | "refused"): void {
  if (!session) return;
  const { did } = session;
  update((s) => {
    const account = accountOf(s, did);
    account.progress = choice;
    answered(account, choice);
    nameAnswered(account, choice);
  });
  if (choice === "agreed") void syncPractice();
}

/** The answer of someone whose progress was saved before the notice spoke of votes, or from another device, or a change of mind. */
export function chooseWeighing(choice: "agreed" | "refused"): void {
  if (!session) return;
  const { did } = session;
  update((s) => {
    const account = accountOf(s, did);
    answered(account, choice);
    // They may have agreed on another device: the last answer counts for all.
    if (choice === "refused") account.unweigh = true;
  });
  void syncPractice();
}

/** The answer of someone whose progress was saved before the notice spoke of the owners of courses, or a change of mind. */
export function chooseNaming(choice: "agreed" | "refused"): void {
  if (!session) return;
  const { did } = session;
  update((s) => {
    const account = accountOf(s, did);
    nameAnswered(account, choice);
    // As above.
    if (choice === "refused") account.unname = true;
  });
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
        const connected = () => session === current;
        const { agent, did, exchange } = current;
        // First, and whatever becomes of the rest: they asked for it.
        if (read().accounts[did]?.unweigh) await unweigh(current).catch((err: unknown) => console.warn("votes still weigh by levels:", err));
        if (read().accounts[did]?.unname) await unname(current).catch((err: unknown) => console.warn("name not hidden yet:", err));
        // Before anything is written: the records may have been removed from another device, the days
        // with them.
        const found = exchange && (await readProgress(agent, did));
        // Without a progress record, only the days can tell.
        if (reread || !known || !found) await readDays(agent, did, !found);
        if (!connected()) return;
        if (exchange) noteProgress(did, found);
        known = true;
        changed();
        await saveDays(agent, did, connected);
        if (exchange) await saveProgress(agent, did, exchange, found, connected);
        if (!connected()) return;
        const now = read().accounts[did];
        if (now?.detach) return detach(current);
        if (now?.progress !== "agreed") return;
        if (now.weighing === "agreed") await agreement(current, "weighing", "weighed", (o) => o.link(now.weighed === true), answered);
        if (now.naming === "agreed") await agreement(current, "naming", "named", (o) => o.show(now.named === true), nameAnswered);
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

/** On every device: one that is not in use would otherwise stay the account's. */
async function detach({ did, owner }: { did: string; owner: LevelsOwner | null }): Promise<void> {
  if (!owner) return;
  await owner.unlink();
  // The rest went with it.
  update((s) => {
    const account = accountOf(s, did);
    delete account.detach;
    delete account.unname;
    delete account.named;
    delete account.unweigh;
    delete account.weighed;
  });
}

async function unweigh({ did, owner }: { did: string; owner: LevelsOwner | null }): Promise<void> {
  if (!owner) return;
  await owner.unweigh();
  update((s) => void delete accountOf(s, did).unweigh);
}

async function unname({ did, owner }: { did: string; owner: LevelsOwner | null }): Promise<void> {
  if (!owner) return;
  await owner.hide();
  update((s) => void delete accountOf(s, did).unname);
}

/** Tell the server of a yes, about votes or the name. One taken back from another device is not given again. */
async function agreement(
  { did, owner }: { did: string; owner: LevelsOwner | null }, about: "weighing" | "naming", heard: "weighed" | "named",
  say: (owner: LevelsOwner) => Promise<"done" | "gone" | null>, answer: (account: Account, choice: "refused") => void,
): Promise<void> {
  const now = owner && (await say(owner));
  if (!now) return;
  update((s) => {
    const account = accountOf(s, did);
    // Answered otherwise meanwhile.
    if (account[about] !== "agreed") return;
    if (now === "done") account[heard] = true;
    else answer(account, "refused");
  });
}

/** `alone`: the account has no progress record, so a saved day that is gone means everything was removed. */
async function readDays(agent: Agent, did: string, alone = false): Promise<void> {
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
    const gone = Object.keys(account.saved).some((date) => !saved[date] && !account.leaving?.[date]);
    if (alone && gone) removedElsewhere(account);
    account.saved = saved;
    comeBack(s, did);
    // Records are there: this learner has already agreed, on another device.
    if (!account.choice && !account.removed && Object.keys(saved).length) account.choice = "agreed";
  });
}

/** Removed from another device: nothing goes back without asking again. */
function removedElsewhere(account: Account): void {
  if (account.choice !== "agreed") return;
  delete account.choice;
  delete account.progress;
  delete account.weighing;
  delete account.weighed;
  delete account.unweigh;
  delete account.naming;
  delete account.named;
  account.removed = true;
  // The device that removed them says it too, unless it was cut short.
  account.detach = true;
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

function noteProgress(did: string, found: FoundProgress | null): void {
  update((s) => {
    const account = accountOf(s, did);
    if (found) {
      // The record is there: this learner has already agreed, to it and to the days, on another device.
      delete account.removed;
      account.choice ??= "agreed";
      if (account.choice === "agreed") account.progress ??= "agreed";
      if (account.progress === "agreed") delete account.detach;
    } else if (account.progressSaved) removedElsewhere(account);
    account.progressSaved = found !== null;
  });
}

async function saveProgress(agent: Agent, did: string, exchange: ExchangeProgress, first: FoundProgress | null, connected: () => boolean): Promise<void> {
  const agreed = () => connected() && read().accounts[did]?.progress === "agreed";
  let found = first;
  for (let turn = 0; turn < 6; turn++) {
    if (!agreed()) return;
    const theirs = found ? found.progress : NO_PROGRESS;
    // Never overwritten with the little that was understood of it. "Remove from my account" clears it.
    if (!theirs) throw new Error("the progress record cannot be read");
    const merged = mergeProgress(theirs, await exchange(did, found && theirs));
    if (!agreed()) return;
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
      update((s) => void (accountOf(s, did).progressSaved = true));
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
      noteProgress(did, found);
    }
  }
  throw new Error("the progress record keeps changing");
}

/**
 * Keep everything in this browser only: no levels are the account's any more on the server, the progress record is
 * deleted (the learner session holds the same), the days saved on the PDS come back here and their records are deleted. Throws when it could
 * not finish; what is left can be deleted by calling it again.
 */
export function withdrawPractice(): Promise<void> {
  const current = session;
  if (!current) return Promise.resolve();
  const { agent, did } = current;
  choosePractice("refused");
  update((s) => void (accountOf(s, did).detach = true));
  const run = queue.then(() =>
    alone(async () => {
      await detach(current);
      // Nothing to do when there is none: deleting twice is accepted.
      await agent.com.atproto.repo.deleteRecord({ repo: did, collection: LEKSIS_PROGRESS_COLLECTION, rkey: LEKSIS_PROGRESS_RKEY });
      update((s) => void (accountOf(s, did).progressSaved = false));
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
