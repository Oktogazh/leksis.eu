// What a person translates (translation plan §4, ADR-0026), from the field to the corpus.
//
// Nobody waits for a save. A text goes into an outbox kept in this browser, the next sentence shows,
// and the record is written on the author's PDS behind it, one after the other. Each has its address
// from the start, so sending it again after a lost answer writes the same record, never a second one.
// Once written it shows as saved, and the API is asked until it has heard of it.
//
// Votes go the same way. Theirs is one record for each version, written over or deleted when
// the person changes their mind (`voteKey`): only the last word on each is kept to be sent.
//
// Every text saved is one more version, beside the others of the same person (ADR-0044). To take one
// out is to delete its record: that waits in line with the votes.
//
// Logged out, texts and votes wait here without an owner. They are taken by the account that logs in from the
// page where people translate; to an account that logged in from elsewhere they are only proposed,
// since publishing them puts a name on them.

import type { Agent } from "@atproto/api";
import {
  JUDGE_ORDERS, LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION, parseVoteRecord, voteKey,
  type ContributionStatus, type JudgeOrder, type ProfileSettings, type LeksisSegmentRecord, type LeksisVoteRecord, type SentenceVersion,
} from "@leksis/types";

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

/** A vote, its withdrawal, or the withdrawal of a text, on its way. */
export interface SentVote {
  id: string;
  did: string | null;
  /** The key of its record. */
  key: string;
  /** The vote; the one taken back when `remove`. */
  record: LeksisVoteRecord;
  remove?: true;
  /** With `remove`: `key` is that of a text, which `record` quotes. */
  written?: true;
  state: Sent["state"];
  reason?: string;
  /** What the PDS answered: the API may still know the vote it replaces. */
  cid?: string;
  at: number;
}

interface Store {
  outbox: Sent[];
  votes: SentVote[];
  /** Texts typed and not saved, by `placeOf`. */
  drafts: Record<string, string>;
  /** The sentence each page of Translate shows, `corpus.address`, by `tab/language/corpus`. */
  at: Record<string, string>;
  settings: TranslateSettings;
  /** The language they read. Null: not chosen. */
  from: string | null;
  /** The languages they translate into, the last one first. */
  languages: string[];
  /** The licences they were told about. */
  told: string[];
}

/** What the person set in the panel of the Translate home. */
export interface TranslateSettings {
  /** `near`: sentences near one's level come first. */
  difficulty: "near" | "any";
  order: JudgeOrder;
  /** The languages each sentence is shown in. Null: not chosen. */
  help: string[] | null;
}
const usual = (): TranslateSettings => ({ difficulty: "near", order: "mixed", help: null });

const empty = (): Store => ({ outbox: [], votes: [], drafts: {}, at: {}, settings: usual(), from: null, languages: [], told: [] });
let memory = empty();
/** The storage would not take the last change: `memory` is ahead of it. */
let unsaved = false;

/** A vote kept here since before v0.41.0 named two versions. */
function inPresentShape(x: SentVote): SentVote[] {
  if (x.record.vote) return [x];
  const record = parseVoteRecord(x.record);
  return record ? [{ ...x, record }] : [];
}

/** Read from storage each time: another tab may have written since. */
function read(): Store {
  if (unsaved) return memory;
  try {
    const s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<Store> | null;
    return s ? { ...empty(), ...s, votes: (s.votes ?? []).flatMap(inPresentShape) } : memory;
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
    unsaved = false;
  } catch {
    unsaved = true;
    // Storage full or unavailable: kept until the page is closed.
  }
  changed();
}

export const placeOf = (corpus: string, language: string, address: number): string => `${corpus}/${language}/${address}`;
const placeOfRecord = (r: LeksisSegmentRecord | LeksisVoteRecord): string => placeOf(r.renders.corpus, r.language, r.renders.address);

// ---- what the pages show -----------------------------------------------------------------------

/** The person's own text of a sentence, when what the API serves may not have it yet. */
export interface OwnText {
  text: string;
  /** The key of its record. */
  id: string;
  state: Sent["state"] | "indexed";
  /** Once indexed: `waiting` means that another text has a higher score. */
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
  /** The same three, for votes. */
  votes: { waiting: SentVote[]; unclaimed: SentVote[]; problems: SentVote[] };
  obstacle: Obstacle;
  connected: boolean;
  settings: TranslateSettings;
}

let session: { agent: Agent; did: string } | null = null;
let ask: ((uris: string[]) => Promise<ContributionStatus[]>) | null = null;
let obstacle: Obstacle = null;
/** Own texts the API has, or that were refused: what was fetched before does not show them. */
const settled = new Map<string, OwnText[]>();

export function translations(): TranslationsView {
  if (view) return view;
  const { outbox, votes, settings } = read();
  const did = session?.did ?? null;
  const sorted = <T extends Pick<Sent, "did" | "state">>(all: T[]) => {
    const own = all.filter((x) => x.did === null || x.did === did || did === null);
    return {
      waiting: own.filter((x) => x.state === "waiting" && (did === null || x.did === did)),
      unclaimed: did === null ? [] : own.filter((x) => x.did === null),
      problems: own.filter((x) => x.state === "failed" || x.state === "refused"),
    };
  };
  view = { outbox, ...sorted(outbox), votes: sorted(votes), obstacle, connected: did !== null, settings };
  return view;
}
export function onTranslationsChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** The first one written comes first. */
export function ownTexts(corpus: string, language: string, address: number): OwnText[] {
  const place = placeOf(corpus, language, address);
  const did = session?.did ?? null;
  // One that was not accepted is shown apart, with its reason.
  const going = translations().outbox.filter((x) => placeOfRecord(x.record) === place && (did === null || x.did === null || x.did === did) && x.state !== "refused" && x.state !== "failed");
  return [...(settled.get(place) ?? []), ...going.map((x) => ({ text: x.record.text, id: x.id, state: x.state }))];
}
/** The last one. */
export const ownText = (corpus: string, language: string, address: number): OwnText | null => ownTexts(corpus, language, address).at(-1) ?? null;

/** The person's votes on a sentence that the API may not have yet, the last one last. */
export function ownVotes(corpus: string, language: string, address: number): SentVote[] {
  const place = placeOf(corpus, language, address);
  const did = session?.did ?? null;
  return read().votes.filter((x) => placeOfRecord(x.record) === place && (did === null || x.did === null || x.did === did) && x.state !== "failed" && x.state !== "refused");
}

/** What of the person's is still on its way for a sentence. Once empty, the API has it all. */
export function onItsWay(corpus: string, language: string, address: number): string {
  const place = placeOf(corpus, language, address);
  const s = read();
  return [...s.outbox, ...s.votes].filter((x) => placeOfRecord(x.record) === place && (x.state === "waiting" || x.state === "written")).map((x) => x.id).join(" ");
}

/** How many texts and votes the API has not heard of yet. */
export function leftToArrive(): number {
  const { outbox, votes } = read();
  return [...outbox, ...votes].filter((x) => x.state === "waiting" || x.state === "written").length;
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
/** Every text typed and not sent, by `placeOf`; those of the comments left out. */
export const drafts = (): string[] => Object.keys(read().drafts).filter((k) => !k.startsWith("comments/"));
export const stoppedAt = (page: string): string | null => read().at[page] ?? null;
export function stopAt(page: string, language: string, sentence: string): void {
  if (read().at[page] === sentence && read().languages[0] === language) return;
  update((s) => {
    s.at[page] = sentence;
    s.languages = [language, ...s.languages.filter((l) => l !== language)].slice(0, 10);
  });
}
/** Read each time, but the same object as long as nothing changed. */
export const settings = (): TranslateSettings => translations().settings;
export const changeSettings = (change: Partial<TranslateSettings>): void => update((s) => void (s.settings = { ...s.settings, ...change }));
/** What the account keeps of them (account-settings.ts): only what was chosen. */
export function translateChoices(): NonNullable<ProfileSettings["translate"]> {
  const { settings: { difficulty, order, help }, from, languages, told } = read();
  const { difficulty: usualDifficulty, order: usualOrder } = usual();
  return {
    ...(difficulty !== usualDifficulty && { difficulty }),
    ...(order !== usualOrder && { order }),
    ...(help && { help }),
    ...(from && { from }),
    ...(languages.length && { languages }),
    ...(told.length && { told }),
  };
}
export function takeTranslateChoices(c: NonNullable<ProfileSettings["translate"]>): void {
  update((s) => {
    const { difficulty, order } = usual();
    s.settings = {
      difficulty: c.difficulty === "any" || c.difficulty === "near" ? c.difficulty : difficulty,
      order: JUDGE_ORDERS.find((o) => o === c.order) ?? order,
      help: c.help ?? null,
    };
    s.from = c.from ?? null;
    s.languages = (c.languages ?? []).slice(0, 10);
    s.told = [...new Set([...s.told, ...(c.told ?? [])])];
  });
}
export const readLanguage = (): string | null => read().from;
export const chooseReadLanguage = (tag: string): void => update((s) => void (s.from = tag));
export const chooseLanguage = (tag: string): void => update((s) => void (s.languages = [tag, ...s.languages.filter((l) => l !== tag)].slice(0, 10)));
export const translatedLanguages = (): string[] => read().languages;
/** The person was told that what they write under this licence, or in a comment (`comments`), is public. */
export const tell = (about: string): void => update((s) => void (s.told.includes(about) || s.told.push(about)));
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

/** Save a text, one more version of the sentence: it is kept here at once, and written on the PDS behind. `licence`: what the person was told; undefined when it was not known. */
export function saveTranslation(record: LeksisSegmentRecord, first: boolean, licence: string | null | undefined): void {
  const place = placeOfRecord(record);
  const did = session?.did ?? null;
  update((s) => {
    delete s.drafts[place];
    if (licence !== undefined && !s.told.includes(licence ?? "")) s.told.push(licence ?? "");
    // What was refused is replaced by the new try.
    s.outbox = s.outbox.filter((x) => !(placeOfRecord(x.record) === place && x.did === did && (x.state === "failed" || x.state === "refused")));
    if (s.outbox.some((x) => placeOfRecord(x.record) === place && x.did === did && x.record.text === record.text)) return;
    s.outbox.push({ id: newRecordKey(), did, record, first, state: "waiting" });
  });
  void send();
}

/**
 * Take one's own version out: its records are deleted from the account, and Leksis forgets the text. `known`: the keys of those the API
 * knows; those on their way are found here. `about` quotes the text.
 */
export function withdrawText(about: LeksisVoteRecord, known: readonly string[]): void {
  const place = placeOfRecord(about);
  const did = session?.did ?? null;
  const here = (settled.get(place) ?? []).filter((x) => x.text === about.text).map((x) => x.id);
  settled.set(place, (settled.get(place) ?? []).filter((x) => x.text !== about.text));
  update((s) => {
    const going = s.outbox.filter((x) => placeOfRecord(x.record) === place && x.did === did && x.record.text === about.text);
    s.outbox = s.outbox.filter((x) => !going.includes(x));
    // One that never left has no record to delete.
    const keys = new Set([...known, ...here, ...going.filter((x) => x.state !== "waiting" || x.tried).map((x) => x.id)]);
    s.votes = [
      ...s.votes.filter((x) => !keys.has(x.key)),
      ...[...keys].map((key): SentVote => ({ id: newRecordKey(), did, key, record: about, remove: true, written: true, state: "waiting", at: Date.now() })),
    ];
  });
  void send();
}

/** Vote, or change one's mind: `cast` is what the person says now, `withdrawn` the records that no longer hold. */
export function vote(cast: LeksisVoteRecord[], withdrawn: Pick<SentVote, "key" | "record">[]): void {
  const did = session?.did ?? null;
  const keys = new Set(cast.map(voteKey));
  const fresh: SentVote[] = [
    ...withdrawn.filter((x) => !keys.has(x.key)).map(({ key, record }) => ({ key, record, remove: true as const })),
    ...cast.map((record) => ({ key: voteKey(record), record })),
  ].map((x) => ({ ...x, id: newRecordKey(), did, state: "waiting", at: Date.now() }));
  update((s) => {
    // One being sent is forgotten too: what replaces it is sent after it.
    s.votes = [...s.votes.filter((x) => !(x.did === did && fresh.some((f) => f.key === x.key))), ...fresh];
  });
  void send();
}
export const dismissVote = (id: string): void => update((s) => void (s.votes = s.votes.filter((x) => x.id !== id)));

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

/** They closed the prompt: whoever logs in later did not come for these texts. */
export function loginDropped(): void {
  try {
    sessionStorage.removeItem(LOGIN_KEY);
  } catch {
    // As above.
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
    // Without a session too: they came back without having logged in.
    sessionStorage.removeItem(LOGIN_KEY);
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

/** Logged out: the languages, places and settings of the account are forgotten. Its texts not sent yet stay, for its next login. */
export const forgetPlaces = (): void => update((s) => Object.assign(s, { at: {}, languages: [], from: null, told: [], settings: usual() }));

/** Nothing is written on the account any more, until it connects again or what this gives is called. What was under way ends first. */
export async function stopTranslations(): Promise<() => void> {
  const stopped = session;
  session = null;
  clearTimeout(retry);
  await sending;
  return () => {
    if (session || !stopped) return;
    session = stopped;
    changed();
    void send();
  };
}

/** Their data was deleted: their texts, sent or not, and those being typed are forgotten. */
export const forgetTranslations = (did: string): void =>
  update((s) => {
    s.outbox = s.outbox.filter((x) => x.did !== did);
    s.votes = s.votes.filter((x) => x.did !== did);
    s.drafts = {};
  });

/** The texts written logged out are this account's. */
export function claimTranslations(): void {
  const did = session?.did;
  if (!did) return;
  update((s) => [...s.outbox, ...s.votes].forEach((x) => (x.did ??= did)));
  void send();
}

/** Why a record was not written: nothing answered, the login is over, or the PDS will not have it. */
export function reasonOf(err: unknown): "offline" | "expired" | "failed" {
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
    const mine = (x: Pick<Sent, "did" | "state">) => x.did === current?.did && x.state === "waiting";
    const kept = read();
    const text = kept.outbox.find(mine);
    const said = text ? undefined : kept.votes.find(mine);
    const next = text ?? said;
    if (!current || !next) return;
    const note = (change: Partial<Sent & SentVote>) => update((s) => void Object.assign([...s.outbox, ...s.votes].find((x) => x.id === next.id) ?? {}, change));
    // Known to be offline: it is not even tried.
    if (navigator.onLine === false) return later("offline");
    if (text) note({ tried: true });
    let cid: string | undefined;
    try {
      const { repo } = current.agent.com.atproto;
      if (said?.remove) await repo.deleteRecord({ repo: current.did, collection: said.written ? LEKSIS_SEGMENT_COLLECTION : LEKSIS_VOTE_COLLECTION, rkey: said.key });
      else if (said) cid = (await repo.putRecord({ repo: current.did, collection: LEKSIS_VOTE_COLLECTION, rkey: said.key, record: { ...said.record } })).data.cid;
      else await repo.putRecord({ repo: current.did, collection: LEKSIS_SEGMENT_COLLECTION, rkey: next.id, record: { ...next.record } });
    } catch (err) {
      const why = reasonOf(err);
      if (why !== "failed") {
        console.warn("kept, to be sent later:", err);
        // A login that changed meanwhile has its own state.
        return session === current ? later(why) : undefined;
      }
      note({ state: "failed", reason: err instanceof Error ? err.message : String(err) });
      continue;
    }
    failures = 0;
    obstacle = null;
    note({ state: "written", ...(cid && { cid }) });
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
  const { outbox, votes } = read();
  if ([...outbox, ...votes].some((x) => x.state === "written")) asking = setTimeout(() => void askNow(), ASK_MS[Math.min(asks++, ASK_MS.length - 1)]);
}

/** Votes are on the PDS once written: past this, the page stops waiting for the API to say so. */
const VOTE_WAIT_MS = 10 * 60_000;

/** Whether the API's answer is about this vote, and not about the one it replaces. */
function heard(x: SentVote, f: ContributionStatus | undefined): boolean {
  if (x.remove) return f?.state !== "indexed" && f?.state !== "refused";
  return !!f && (f.state === "indexed" || f.state === "refused") && (f.cid === undefined || x.cid === undefined || f.cid === x.cid);
}

async function askNow(): Promise<void> {
  const uriOf = (x: Sent) => `at://${x.did}/${LEKSIS_SEGMENT_COLLECTION}/${x.id}`;
  const uriOfVote = (x: SentVote) => `at://${x.did}/${x.written ? LEKSIS_SEGMENT_COLLECTION : LEKSIS_VOTE_COLLECTION}/${x.key}`;
  const isWritten = (x: Pick<Sent, "state">) => x.state === "written";
  const { outbox, votes } = read();
  const written = [...outbox.filter(isWritten).map(uriOf), ...votes.filter(isWritten).map(uriOfVote)].slice(0, 50);
  const found = await ask?.(written).catch(() => null);
  const by = new Map((found ?? []).filter((f) => f.state !== "unknown").map((f) => [f.uri, f]));
  const before = outbox.length + votes.length;
  if (found) {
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
        if (f.state === "indexed") settled.set(place, [...(settled.get(place) ?? []), { text: x.record.text, id: x.id, state: "indexed", ...(f.version && { version: f.version }) }]);
        return false;
      });
      s.votes = s.votes.filter((x) => {
        if (x.state !== "written" || !written.includes(uriOfVote(x))) return true;
        const f = by.get(uriOfVote(x));
        if (!heard(x, f)) return Date.now() - x.at < VOTE_WAIT_MS;
        if (f?.state !== "refused" || x.remove) return false;
        Object.assign(x, { state: "refused", reason: f.reason });
        return true;
      });
    });
  }
  const after = read();
  askSoon(after.outbox.length + after.votes.length < before);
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
