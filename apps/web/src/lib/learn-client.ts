// Client of the `/learn/*` and `/corpora/*` API (ADR-0022), ported from apps/elo-web's api.js.
//
// Usage tiers, as in elo-web:
//  1. an anonymous learner session drawn by the server (POST /learn/sessions); its secret is
//     kept in this browser's localStorage, every round is kept server-side;
//  2. offline: a small reserve of ready rounds (item + exercise document + chosen mask) per
//     studied language, and a queue of answers that is sent when the network returns;
//  3. an AT Proto account: the session is kept under its name (learner-owner.ts), and where they stand
//     follows them through their PDS (`exchangeProgress`, practice.ts).

import { comparer } from "@leksis/glicko";
import {
  checkGap,
  chooseGap,
  declareSpelling,
  LEARNER_SESSION_HEADER,
  learnerTarget,
  LEARNING_SETTINGS,
  type AttemptRequest,
  type AttemptResponse,
  type AttemptVerdict,
  type ContestReason,
  type ContestRequest,
  type ContestResponse,
  type CorpusViewResponse,
  type LearnerSessionResponse,
  type LearnerCourseRequest,
  type LearnerProgress,
  type LearnerView,
  type LearnItem,
  type Mask,
  type NextItemResponse,
  type NotificationDevice,
  type NotificationKeyResponse,
  type PlayableLanguagesResponse,
  type PluginSummary,
  type PluginsResponse,
  type ProgressRequest,
  type ProgressResponse,
  type Rating,
  type RatingHistoryResponse,
  type Spelling,
} from "@leksis/types";
import { HttpError, OfflineError } from "./http-error";
import { clearLearnerOwner, removeLearner, learnerKey, learnerOwner, setLearnerOwner } from "./learner-owner";
import { provisionalMask } from "./learn-masks";

export { HttpError, OfflineError };

const BASE = (import.meta.env?.VITE_API_URL ?? "/api").replace(/\/$/, "");
const STORAGE_KEY = "leksis.learn.v1";
const RESERVE_SIZE = 3;
const RESERVE_MAX_AGE_MS = 23 * 3600e3;

/** A round ready to play: what the play screen needs, online or not. */
export interface Round {
  item: LearnItem;
  hint: { language: string; text: string } | null;
  /** The item's exercise key (`s:…` / `e:…`), whether or not the document exists yet. */
  key: string;
  /** The exercise's stored masks, as drawn (shown after the round). */
  masks: Mask[];
  mask: Mask;
  /** The mask is a new gap drawn for this round: stored by the server only if the round is rated. */
  isNew: boolean;
  learner: Rating;
  /** Drawn from the offline reserve. */
  offline?: boolean;
  receivedAt: number;
  /** The language wanted for the hint, which may be in another. */
  hintLanguage: string | null;
}

interface QueuedAttempt extends AttemptRequest {
  queuedAt: string;
  /** The language played. Absent from answers kept before 2026-12-23. */
  language?: string;
}

export interface LocalState {
  secret: string | null;
  learner: string | null;
  queue: QueuedAttempt[];
  reserve: Record<string, Round[]>;
  /** The latest known level per studied language: the one every page shows (`moved`, `takeLearner`). */
  ratings: Record<string, Rating>;
  /** The learner as the server last gave them, brought up to date by each answer. */
  me: LearnerView | null;
  study: string | null;
  /** The hint's language chosen by hand; "" for none, null when nothing was chosen. */
  hint: string | null;
  /** On a computer, our own keyboard is shown. */
  keyboard: boolean;
  /** On a touch screen the device's keyboard comes first: the languages for which ours was asked for. */
  ownKeyboards: string[];
  /** Contests earned by correct answers and not spent yet (docs: "Saying what is wrong"). */
  contests: number;
  /** What each language's record last said of its spelling, for the rounds played offline. */
  spellings: Record<string, Spelling>;
  /** Done logged out, and taken by an account that may turn out to have its own progress (`decideLearner`). */
  undecided?: true;
}

export const empty = (): LocalState => ({ secret: null, learner: null, queue: [], reserve: {}, ratings: {}, me: null, study: null, hint: null, keyboard: true, ownKeyboards: [], contests: 0, spellings: {} });

let S: LocalState = load();
function load(): LocalState {
  try {
    const s = { ...empty(), ...(JSON.parse(localStorage.getItem(learnerKey(STORAGE_KEY)) ?? "{}") as Partial<LocalState>) };
    // Rounds kept ahead by an older version (before v0.33.0) lack `key`, `masks` and `isNew`:
    // drop them rather than play a round the page and the server can no longer read.
    const reserve: LocalState["reserve"] = {};
    for (const [lang, rounds] of Object.entries(s.reserve ?? {})) {
      reserve[lang] = (rounds ?? []).filter((r) => typeof r?.key === "string" && Array.isArray(r?.masks) && typeof r?.isNew === "boolean");
    }
    for (const [language, spelling] of Object.entries(s.spellings)) declareSpelling(language, spelling);
    return { ...s, reserve };
  } catch {
    return empty();
  }
}
function save(): void {
  try {
    localStorage.setItem(learnerKey(STORAGE_KEY), JSON.stringify(S));
  } catch {
    // Storage full or unavailable: play goes on, only offline play is lost.
  }
  listeners.forEach((f) => f());
}
const listeners = new Set<() => void>();
export function onLocalChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}
export const localState = (): Readonly<LocalState> => S;
export function setPreference(p: Partial<Pick<LocalState, "study" | "hint" | "keyboard" | "ownKeyboards">>): void {
  S = { ...S, ...p };
  save();
}

/** An account connected: the learner session is theirs from now on. Call it before any page is shown. */
export function connectLearner(did: string): void {
  const { changed, undecided } = setLearnerOwner(did);
  if (changed) S = load();
  if (undecided) S = { ...S, undecided: true };
  if (changed || undecided) save();
}

/** It is not known yet whether what is here is the account's: its session must not be linked to it. */
export const undecidedLearner = (): boolean => S.undecided === true;

/** Whether the account already had progress of its own: what was done here logged out is then dropped (ADR-0033). */
export function decideLearner(hasProgress: boolean): void {
  if (!S.undecided) return;
  // Another tab may have decided already: what is stored is then the account's.
  const stored = load();
  if (stored.secret && !stored.undecided) {
    S = stored;
    listeners.forEach((f) => f());
    return;
  }
  const { undecided: _undecided, ...kept } = S;
  void _undecided;
  const did = learnerOwner();
  if (hasProgress && did) {
    removeLearner(did);
    const { study, hint, keyboard, ownKeyboards, spellings } = S;
    S = { ...empty(), study, hint, keyboard, ownKeyboards, spellings };
    // Answers to calls made with the former session are about nobody here.
    dropped++;
  } else S = kept;
  save();
}
let dropped = 0;
/** Whose session is in use: an answer that comes once it has changed is not for the pages. */
const whose = (): string => `${dropped} ${learnerOwner()}`;

let deleted: string | null = null;
/** Their data was deleted: what this browser keeps for the account goes too, when it logs out. */
export const forgetLearner = (did: string): void => void (deleted = did);

/** Logged out: the levels, courses and lessons of the account leave the pages, and this browser. True when there were some. */
export function disconnectLearner(): boolean {
  const did = learnerOwner();
  if (!did) return false;
  if (did === deleted) {
    clearLearnerOwner();
    removeLearner(did);
  } else {
    if (!S.undecided) {
      const { secret, learner, queue, contests } = S;
      S = { ...empty(), secret, learner, queue, contests };
      save();
      keepUnsentLessons();
    }
    clearLearnerOwner();
  }
  deleted = null;
  S = load();
  listeners.forEach((f) => f());
  return true;
}

/** Of the lessons kept here, those the server has not heard of. */
function keepUnsentLessons(): void {
  try {
    const key = learnerKey("leksis.lessons.v1");
    const all = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, { unsent?: unknown }>;
    const left = Object.entries(all).filter(([, p]) => p.unsent);
    if (left.length) localStorage.setItem(key, JSON.stringify(Object.fromEntries(left)));
    else localStorage.removeItem(key);
  } catch {
    // No storage: nothing was kept.
  }
}

/** The network is down, or the API is (5xx): either way, play from the reserve and queue answers. */
const unreachable = (err: unknown) => err instanceof OfflineError || (err instanceof HttpError && err.status >= 500);

const online = () => navigator.onLine !== false;

export async function raw<T>(method: string, path: string, body?: unknown, withSession = true, extra: Record<string, string> = {}): Promise<T> {
  const headers: Record<string, string> = { "content-type": "application/json", ...extra };
  if (withSession && S.secret) headers[LEARNER_SESSION_HEADER] = S.secret;
  let res: Response;
  try {
    res = await fetch(BASE + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new OfflineError("network unreachable");
  }
  const json = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok) throw new HttpError(res.status, json?.error ?? res.statusText, json);
  return json as T;
}

let opening: Promise<void> | null = null;
/** Calls made at the same time share one session: each would otherwise create its own learner. */
function ensureSession(): Promise<void> {
  if (S.secret) return Promise.resolve();
  opening ??= raw<LearnerSessionResponse>("POST", "/learn/sessions", undefined, false)
    .then((s) => {
      S = { ...S, secret: s.secret, learner: s.learner };
      save();
    })
    .finally(() => {
      opening = null;
    });
  return opening;
}

/** An authenticated call; a session the server no longer knows (database reset) is replaced once. */
export async function http<T>(method: string, path: string, body?: unknown, extra: Record<string, string> = {}): Promise<T> {
  const owner = whose();
  await ensureSession();
  const used = S.secret;
  try {
    const answer = await raw<T>(method, path, body, true, extra);
    // They logged out meanwhile: the answer is about somebody who is no longer here.
    if (whose() !== owner) throw new Error("another learner's session");
    return answer;
  } catch (err) {
    if (whose() !== owner) throw err;
    if (err instanceof HttpError && err.status === 401) {
      // Unless another call replaced it meanwhile.
      // Its levels are gone with it: their data was deleted from another device, or the database was reset.
      if (S.secret === used) S = { ...S, secret: null, learner: null, me: null, ratings: {} };
      await ensureSession();
      return raw<T>(method, path, body, true, extra);
    }
    if (err instanceof HttpError && err.status === 429) {
      await new Promise((r) => setTimeout(r, 1000));
      return raw<T>(method, path, body, true, extra);
    }
    throw err;
  }
}

// ---- levels --------------------------------------------------------------------------------

// The server's answers can cross on a slow network. One that left before a round was rated, and
// arrives after, holds an older level: it must not be shown over the newer one.
let rating = 0;
let ratingChanges = 0;
/** Run a call that moves a level, `S` included. */
async function ratingCall<T>(f: () => Promise<T>): Promise<T> {
  rating++;
  ratingChanges++;
  try {
    return await f();
  } finally {
    rating--;
    ratingChanges++;
  }
}
/** Call it before a read: it then tells whether the levels read are still the latest. */
function levelReader(): () => boolean {
  const at = rating ? null : ratingChanges;
  return () => at === ratingChanges;
}

/** A round or a contest moved a level. */
function moved(language: string, r: Rating, played: boolean): void {
  const me = S.me ?? { learner: S.learner ?? "", did: null, known: [], languages: {} };
  const before = me.languages[language];
  const plays = (before?.plays ?? 0) + (played ? 1 : 0);
  const lastPlayedAt = played ? new Date().toISOString() : (before?.lastPlayedAt ?? null);
  S = {
    ...S,
    ratings: { ...S.ratings, [language]: r },
    // Reading a level is not playing: a language never played stays out of the learner's list.
    me: played || before ? { ...me, languages: { ...me.languages, [language]: { rating: r, plays, lastPlayedAt } } } : S.me,
  };
}

/** Keep a view of the learner the server gave; the levels in it only if they are the latest. */
function takeLearner(me: LearnerView, latest: boolean): LearnerView {
  if (!latest) me = { ...me, languages: { ...me.languages, ...S.me?.languages } };
  const ratings = latest ? Object.fromEntries(Object.entries(me.languages).map(([language, v]) => [language, v.rating])) : {};
  S = { ...S, me, ratings: { ...S.ratings, ...ratings } };
  save();
  return me;
}

// ---- offline queue ---------------------------------------------------------------------

let syncing: Promise<void> | null = null;
export function synchronize(): Promise<void> {
  if (syncing || !S.queue.length || !online()) return syncing ?? Promise.resolve();
  syncing = (async () => {
    const owner = whose();
    while (S.queue.length) {
      const { queuedAt: _q, language, ...attempt } = S.queue[0]!;
      void _q;
      try {
        await ratingCall(async () => {
          const res = await http<AttemptResponse>("POST", "/learn/attempts", attempt);
          if (language) moved(language, res.learner.after, res.score !== null);
        });
      } catch (err) {
        if (whose() !== owner || err instanceof OfflineError) break;
        if (err instanceof HttpError && (err.status === 429 || err.status >= 500)) break;
        // 404 (mask gone), 409 (mask failed meanwhile), 400: the answer is dropped.
      }
      S = { ...S, queue: S.queue.slice(1) };
      save();
    }
    syncing = null;
  })();
  return syncing;
}
if (typeof window !== "undefined") window.addEventListener("online", () => void synchronize());

// ---- rounds ------------------------------------------------------------------------------

/**
 * Turn a /learn/next answer into a playable round (docs "Which gap you play"): a stored mask
 * in the learner's range, otherwise a new gap in that range (`chooseGap`). Nothing
 * is written to the server here: a new gap is sent with the answer.
 */
function prepare(next: NextItemResponse, hintLanguage: string | null): Round {
  const { item, exercise } = next;
  const key = `${item.kind === "segment" ? "s" : "e"}:${item.key}`;
  const text = exercise?.text ?? item.text;
  const masks = exercise?.masks ?? [];
  const target = learnerTarget(next.learner.rating.r);
  if (next.spelling) declareSpelling(item.language, next.spelling);
  // An API older than this page (a deploy in progress) does not say which masks were played lately.
  const pick = chooseGap({ text, language: item.language, difficulty: item.difficulty }, masks, target, next.lately ?? []);
  const isNew = !!pick && "gap" in pick;
  const mask = pick && ("gap" in pick ? provisionalMask(text, item.language, pick.gap) : pick.mask);
  if (!mask) throw new HttpError(404, "no playable gap on this item");
  return { item, hint: next.hint, key, masks, mask, isNew, learner: next.learner.rating, receivedAt: Date.now(), hintLanguage };
}

/** Where rounds come from: a language, the lessons done in a course that teaches it, or one plugin. */
export interface RoundSource {
  language: string;
  course?: string | null;
  plugin?: string | null;
}
/** The key of the offline reserve: a course keeps its own, and so does a plugin. No language tag or plugin holds a slash. */
const reserveKey = ({ language, course, plugin }: RoundSource) => (course ? `${language}/${course}` : plugin ? `${language}//${plugin}` : language);

/** `hints`: the languages of the translation, the first wanted most (`hintLanguages`). */
async function fetchRound({ language, course, plugin }: RoundSource, hints: readonly string[]): Promise<Round> {
  const q = new URLSearchParams({ language });
  if (course) q.set("course", course);
  else if (plugin) q.set("plugin", plugin);
  const [hint = null, ...others] = hints;
  if (hint) {
    q.set("hint", hint);
    q.set("hintElse", others.join(","));
  }
  return roundFrom(async () => {
    const next = await http<NextItemResponse>("GET", `/learn/next?${q}`);
    if (next.spelling) S = { ...S, spellings: { ...S.spellings, [next.item.language]: next.spelling } };
    return next;
  }, hint);
}

/** A playable round, from what `draw` gives. An item too short to mask is skipped: a few draws are tried. */
export async function roundFrom(draw: () => Promise<NextItemResponse>, hint: string | null): Promise<Round> {
  for (let i = 0; ; i++) {
    const next = await draw();
    try {
      return prepare(next, hint);
    } catch (err) {
      // 404: nothing maskable; 400: every proposal refused by the server.
      if (i >= 3 || !(err instanceof HttpError) || (err.status !== 404 && err.status !== 400)) throw err;
    }
  }
}

/** Whether a round kept ahead can still be played: not for long, nor with a gap today's rules refuse. */
const playable = (r: Round): boolean =>
  Date.now() - r.receivedAt < RESERVE_MAX_AGE_MS && checkGap(r.item.text, r.item.language, r.mask.start, r.mask.end).ok;

/** The next round: from the server when online, from the reserve otherwise. Null when nothing is left. */
export async function nextRound(source: RoundSource, hints: readonly string[]): Promise<Round | null> {
  const { language } = source;
  const key = reserveKey(source);
  await synchronize();
  if (online()) {
    try {
      const latest = levelReader();
      const round = await fetchRound(source, hints);
      if (latest()) moved(language, round.learner, false);
      save();
      return round;
    } catch (err) {
      if (!unreachable(err)) throw err;
    }
  }
  const reserve = (S.reserve[key] ?? []).filter(playable);
  const round = reserve.shift() ?? null;
  S = { ...S, reserve: { ...S.reserve, [key]: reserve } };
  save();
  return round ? { ...round, offline: true, learner: S.ratings[language] ?? round.learner } : null;
}

/** The kept view with a language shown again: answering in it does that on the server too. */
const unhidden = (me: LearnerView, language: string): LearnerView => ({ ...me, hidden: (me.hidden ?? []).filter((l) => l !== language) });

let filling = false;
/** Keep a few rounds ahead for offline play. Called after a round is over. */
export async function fillReserve(source: RoundSource, hints: readonly string[]): Promise<void> {
  const hint = hints[0] ?? null;
  const key = reserveKey(source);
  if (filling || !online()) return;
  filling = true;
  try {
    const kept = (S.reserve[key] ?? []).filter((r) => playable(r) && r.hintLanguage === hint);
    const fresh: Round[] = [];
    while (kept.length + fresh.length < RESERVE_SIZE) {
      const round = await fetchRound(source, hints).catch(() => null);
      if (!round) break;
      if ([...kept, ...fresh].some((r) => r.key === round.key)) break;
      fresh.push(round);
    }
    // Re-read the reserve: a round may have been taken from it while we were fetching.
    const now = (S.reserve[key] ?? []).filter((r) => playable(r) && r.hintLanguage === hint);
    S = { ...S, reserve: { ...S.reserve, [key]: [...now, ...fresh].slice(0, RESERVE_SIZE) } };
    save();
  } finally {
    filling = false;
  }
}

export interface AnswerResult {
  verdict: AttemptVerdict;
  solution: string | null;
  /** The server's answer, or null when the attempt waits in the offline queue or was refused. */
  server: AttemptResponse | null;
  /** The server no longer takes this gap: nothing is kept of the round, and the gap is not played again. */
  refused?: true;
}

/** The server's scoring (apps/api/src/learning/masks.ts), for a verdict shown offline. */
export function localVerdict(round: Round, answer: string, helped: boolean): AttemptVerdict {
  if (compared(round, answer).juste) return "correct";
  return round.hint && !helped ? "retry" : "wrong";
}

const compared = (round: Round, answer: string) =>
  comparer(answer, round.mask.answers, round.item.language.split("-")[0] ?? round.item.language, round.mask.kind !== "word-minus-first");

/** One letter off. */
export const nearly = (round: Round, answer: string): boolean => compared(round, answer).presque;

/**
 * The right to take a lost round back by contesting it is earned in the front, by answering right
 * without the translation: one per such answer, at most `maxContests` banked. Counted here only, so it
 * can be cheated; that is accepted, since a contest can only remove an exercise (docs: "Saying what is wrong").
 */
function earned(verdict: AttemptVerdict, hintShown: boolean): number {
  const gain = verdict === "correct" && !hintShown ? 1 : 0;
  return Math.min(LEARNING_SETTINGS.maxContests, S.contests + gain);
}

/**
 * Say what is wrong with a round (it needs the server's attempt key, so it is online only). A lost one
 * is taken back if a contest is left, and that spends it; without one, the reason counts all the same.
 */
export async function contest(attempt: string, reason: ContestReason, language: string, lost: boolean): Promise<ContestResponse> {
  const body: ContestRequest = { reason, ...(lost && S.contests < 1 ? { keep: true } : {}) };
  return ratingCall(async () => {
    const res = await http<ContestResponse>("POST", `/learn/attempts/${encodeURIComponent(attempt)}/contest`, body);
    if (res.takenBack) {
      moved(language, res.learner, false);
      S = { ...S, contests: Math.max(0, S.contests - 1) };
      save();
    }
    return res;
  });
}

/** `helped`: the second try, with the translation shown; `skipped`: the first one was. The first one is asked again after a miss, when there is a translation. */
export async function answer(round: Round, text: string, helped: boolean, skipped = false): Promise<AnswerResult> {
  const hintShown = helped && round.hint !== null;
  const where: Pick<AttemptRequest, "exercise" | "mask" | "item" | "proposal"> = round.isNew
    ? { item: { kind: round.item.kind, key: round.item.key }, proposal: { kind: round.mask.kind, start: round.mask.start, end: round.mask.end } }
    : { exercise: round.key, mask: round.mask.id };
  const body: AttemptRequest = {
    ...where,
    answer: text,
    try: helped ? 2 : 1,
    hintShown,
    ...(hintShown ? { skipped } : { retry: !helped && round.hint !== null }),
    hintLanguage: hintShown ? (round.hint?.language ?? null) : null,
    playedAt: new Date().toISOString(),
  };
  const queue = (): AnswerResult => {
    S = { ...S, queue: [...S.queue, { ...body, language: round.item.language, queuedAt: new Date().toISOString() }] };
    save();
    const verdict = localVerdict(round, text, helped);
    S = { ...S, contests: earned(verdict, hintShown) };
    save();
    return { verdict, solution: verdict === "retry" ? null : (round.mask.answers[0] ?? null), server: null };
  };
  if (round.offline || !online()) return queue();
  // Rounds played offline first, in the order they were played.
  await synchronize();
  try {
    return await ratingCall(async () => {
      const res = await http<AttemptResponse>("POST", "/learn/attempts", body);
      const language = round.item.language;
      moved(language, res.learner.after, res.score !== null);
      S = { ...S, contests: earned(res.verdict, hintShown), me: S.me && unhidden(S.me, language) };
      save();
      return { verdict: res.verdict, solution: res.solution, server: res };
    });
  } catch (err) {
    if (unreachable(err)) return queue();
    // A gap the server refuses: a new one its rules or a full exercise leave out, or a stored one
    // somebody rejected while it was on this screen. The round was still played, so show its
    // verdict locally instead of losing it. Nothing is rated or stored.
    if (err instanceof HttpError && (err.status === 400 || err.status === 404 || err.status === 409)) {
      const verdict = localVerdict(round, text, helped);
      return { verdict, solution: verdict === "retry" ? null : (round.mask.answers[0] ?? null), server: null, refused: true };
    }
    throw err;
  }
}

/** The learner's rating in every language played (GET /learn/me). */
export async function fetchMe(): Promise<LearnerView> {
  const before = courseWrites;
  const latest = levelReader();
  let me = await http<LearnerView>("GET", "/learn/me");
  // A course was added, removed or put away meanwhile: this answer may be older than that.
  if (courseWrites !== before) me = { ...me, courses: S.me?.courses ?? me.courses };
  return takeLearner(me, latest());
}

/**
 * Give the server what the account's record holds, and get back what this session then knows.
 * Answers waiting to be sent go first, so that they are in it.
 */
export async function exchangeProgress(did: string, progress: LearnerProgress | null): Promise<LearnerProgress> {
  await synchronize();
  if (learnerOwner() !== did) throw new Error("this browser holds another learner's session");
  const before = courseWrites;
  const latest = levelReader();
  const res = await http<ProgressResponse>("PUT", "/learn/me/progress", { progress } satisfies ProgressRequest);
  takeLearner(courseWrites === before ? res.me : { ...res.me, courses: S.me?.courses ?? res.me.courses }, latest());
  return res.progress;
}

/** Say whose session this is. `authorization`: the account's own word. */
export async function setAccount(authorization: string): Promise<void> {
  const latest = levelReader();
  const me = await http<LearnerView>("PUT", "/learn/me/account", undefined, { authorization });
  if (S.me) S = { ...S, me: { ...S.me, did: me.did } };
  else takeLearner(me, latest());
  save();
}

let courseWrites = 0;
/** Change a course of the learner. */
export async function updateCourse(plugin: string, change: LearnerCourseRequest): Promise<void> {
  courseWrites++;
  const latest = levelReader();
  const me = await http<LearnerView>("PUT", `/learn/me/courses/${encodeURIComponent(plugin)}`, change);
  courseWrites++;
  takeLearner(me, latest());
}

/** Hide a language from the progress page and the language bar, or show it again. */
export async function setHidden(language: string, hidden: boolean): Promise<LearnerView> {
  // The server's own list, since another tab may have changed it.
  const others = ((await fetchMe()).hidden ?? []).filter((l) => l !== language);
  const latest = levelReader();
  const me = await http<LearnerView>("PUT", "/learn/me", { hidden: hidden ? [...others, language] : others });
  return takeLearner(me, latest());
}

/** The languages with at least one rated round, without the hidden ones unless asked for. */
export function playedLanguages(me: LearnerView, which: "shown" | "hidden" = "shown") {
  return Object.entries(me.languages)
    .filter(([language, v]) => v.plays > 0 && (me.hidden ?? []).includes(language) === (which === "hidden"))
    .map(([language, v]) => ({ language, ...v }));
}

/** This device's address for messages (ADR-0043). */
export const saveDevice = (device: NotificationDevice) => http<unknown>("PUT", "/learn/me/notifications", device);
export const removeDevice = (endpoint: string) => http<unknown>("DELETE", "/learn/me/notifications", { endpoint });
export const fetchNoticeKey = () => raw<NotificationKeyResponse>("GET", "/learn/notifications/key", undefined, false);

/** The learner's rating in a language after each rated round. */
export const fetchHistory = (language: string) =>
  http<RatingHistoryResponse>("GET", `/learn/me/history?language=${encodeURIComponent(language)}`);

// ---- corpora -------------------------------------------------------------------------------

export const fetchPlayableLanguages = () => raw<PlayableLanguagesResponse>("GET", "/corpora/languages", undefined, false);
export const fetchPlugins = () => raw<PluginsResponse>("GET", "/corpora/plugins", undefined, false);
export const fetchPlugin = (key: string) => raw<PluginSummary>("GET", `/corpora/plugins/${encodeURIComponent(key)}`, undefined, false);
export const fetchCorpus = (key: string) => raw<CorpusViewResponse>("GET", `/corpora/${encodeURIComponent(key)}`, undefined, false);
