// Contract for the eu.leksis.progress lexicon (lexicons/eu.leksis.progress.json): a learner's level
// in each language, their hidden languages, courses and finished lessons, in one record on their own
// PDS, so that it follows them from one device to another (ADR-0024).
//
// Two copies merge by themselves, whatever the order and however often: nothing here needs to know
// what was saved before. Rounds are counted per device ("parts"), each device raising only its own
// count, so the copy that knows more rounds of every device is the later one.

import { COURSE_ID_RE, COURSE_LIMITS, LESSON_ID_RE } from "./course.js";
import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";

export const LEKSIS_PROGRESS_COLLECTION = "eu.leksis.progress";
export const LEKSIS_PROGRESS_RKEY = "self";

/**
 * Limits of a record, as in the lexicon. `lessons` was 500 up to v0.36.0, which cannot read a record
 * with more: a page left open since then leaves it untouched, and still saves the practice days.
 * An account's server has its own limit, in bytes (ADR-0024, amendment).
 */
export const PROGRESS_LIMITS = { languages: 1000, parts: 100, hidden: 1000, courses: 100, lessons: COURSE_LIMITS.lessons, rating: 4000, rounds: 10_000_000 } as const;

/** Names a device in the public record: drawn at random for that alone, it gives access to nothing. */
export const PROGRESS_PART_RE = /^p[0-9a-f]{16}$/;

/** What one device added. Both counts only go up. */
export interface ProgressPart {
  id: string;
  /** Rated rounds played there. */
  rounds: number;
  /** Rounds taken back there by a contest. */
  undone: number;
}

/** Whole numbers only: records hold no fractions. */
export interface ProgressLanguage {
  language: string;
  rating: number;
  deviation: number;
  /** Glicko-2 volatility, in millionths. */
  volatility: number;
  lastPlayedAt: string;
  parts: ProgressPart[];
}

/** The last time a language was hidden or shown again. */
export interface ProgressHidden {
  language: string;
  hidden: boolean;
  changedAt: string;
}

export interface ProgressLesson {
  lesson: string;
  /** Its recording was listened to in full. */
  listened: boolean;
  doneAt: string;
}

export interface ProgressCourse {
  plugin: string;
  added: boolean;
  /** When it was added or removed; absent if that was never noted. */
  changedAt?: string;
  /** Finished lessons only. */
  lessons: ProgressLesson[];
}

export interface LearnerProgress {
  languages: ProgressLanguage[];
  hidden: ProgressHidden[];
  courses: ProgressCourse[];
}

export interface LeksisProgressRecord extends LearnerProgress {
  $type: typeof LEKSIS_PROGRESS_COLLECTION;
  createdAt: string;
}

export const NO_PROGRESS: LearnerProgress = { languages: [], hidden: [], courses: [] };

/** PUT /learn/me/progress: what the account's record holds, null when it has none. */
export interface ProgressRequest {
  progress: LearnerProgress | null;
}

// ---- reading ------------------------------------------------------------------------------------

type Fields = Record<string, unknown>;
const isObject = (v: unknown): v is Fields => typeof v === "object" && v !== null && !Array.isArray(v);
const count = (v: unknown, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= max;
const language = (v: unknown): v is string => typeof v === "string" && isValidLanguageTag(v) && normalizeLanguageTag(v) === v;
/** Dates are compared as text, so only the one form `toISOString` gives is accepted. */
const date = (v: unknown): v is string => typeof v === "string" && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;

/** Every item read by `read`, or null when one is wrong, repeated, or there are too many. */
function list<T>(v: unknown, max: number, key: (t: T) => string, read: (f: Fields) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out = new Map<string, T>();
  for (const item of v as unknown[]) {
    const t = isObject(item) ? read(item) : null;
    if (t === null || out.has(key(t))) return null;
    out.set(key(t), t);
  }
  return [...out.values()];
}

/** Read progress from a PDS or a request, where anything may be stored; null when it is not that. */
export function parseProgress(v: unknown): LearnerProgress | null {
  if (!isObject(v)) return null;
  const L = PROGRESS_LIMITS;
  const languages = list<ProgressLanguage>(v.languages, L.languages, (x) => x.language, (f) => {
    const parts = list<ProgressPart>(f.parts, L.parts, (p) => p.id, ({ id, rounds, undone }) =>
      typeof id === "string" && PROGRESS_PART_RE.test(id) && count(rounds, L.rounds) && count(undone, L.rounds) ? { id, rounds, undone } : null,
    );
    const { rating, deviation, volatility, lastPlayedAt } = f;
    if (!language(f.language) || !parts || !date(lastPlayedAt)) return null;
    if (!count(rating, L.rating) || !count(deviation, 350) || deviation < 1 || !count(volatility, 1_000_000) || volatility < 1) return null;
    return { language: f.language, rating, deviation, volatility, lastPlayedAt, parts };
  });
  const hidden = list<ProgressHidden>(v.hidden, L.hidden, (x) => x.language, (f) =>
    language(f.language) && typeof f.hidden === "boolean" && date(f.changedAt) ? { language: f.language, hidden: f.hidden, changedAt: f.changedAt } : null,
  );
  const courses = list<ProgressCourse>(v.courses, L.courses, (x) => x.plugin, (f) => {
    const lessons = list<ProgressLesson>(f.lessons, L.lessons, (l) => l.lesson, ({ lesson, listened, doneAt }) =>
      typeof lesson === "string" && LESSON_ID_RE.test(lesson) && typeof listened === "boolean" && date(doneAt) ? { lesson, listened, doneAt } : null,
    );
    if (typeof f.plugin !== "string" || !COURSE_ID_RE.test(f.plugin) || typeof f.added !== "boolean" || !lessons) return null;
    if (f.changedAt !== undefined && !date(f.changedAt)) return null;
    return { plugin: f.plugin, added: f.added, ...(f.changedAt === undefined ? {} : { changedAt: f.changedAt }), lessons };
  });
  return languages && hidden && courses ? { languages, hidden, courses } : null;
}

// ---- merging ------------------------------------------------------------------------------------

/** Items of both lists, put together by key, in the order of the keys. */
function join<T>(a: readonly T[], b: readonly T[], key: (t: T) => string, both: (a: T, b: T) => T): T[] {
  const out = new Map(a.map((t) => [key(t), t]));
  for (const t of b) {
    const known = out.get(key(t));
    out.set(key(t), known ? both(known, t) : t);
  }
  return [...out].sort(([x], [y]) => (x < y ? -1 : 1)).map(([, t]) => t);
}

const later = (a: string, b: string) => (a > b ? a : b);

/** Rounds of `a`, taken back ones included, that `b` does not know. */
export function unknownRounds(a: readonly ProgressPart[], b: readonly ProgressPart[]): number {
  return a.reduce((sum, p) => {
    const q = b.find((x) => x.id === p.id);
    return sum + Math.max(0, p.rounds - (q?.rounds ?? 0)) + Math.max(0, p.undone - (q?.undone ?? 0));
  }, 0);
}

/**
 * Two copies of a level. The one that knows every round of the other is the later one and stands
 * alone. If each has rounds the other lacks (two devices played apart), the level lies between the
 * two, nearer the one that played more: both measured the same person.
 */
function mergeLanguage(a: ProgressLanguage, b: ProgressLanguage): ProgressLanguage {
  const [ofA, ofB] = [unknownRounds(a.parts, b.parts), unknownRounds(b.parts, a.parts)];
  const parts = join(a.parts, b.parts, (p) => p.id, (p, q) => ({ id: p.id, rounds: Math.max(p.rounds, q.rounds), undone: Math.max(p.undone, q.undone) }));
  // Beyond the limit the devices that played least are forgotten; the level itself is kept.
  if (parts.length > PROGRESS_LIMITS.parts) parts.sort((p, q) => q.rounds - p.rounds || (p.id < q.id ? -1 : 1)).length = PROGRESS_LIMITS.parts;
  const rest = { language: a.language, lastPlayedAt: later(a.lastPlayedAt, b.lastPlayedAt), parts };
  const level = ({ rating, deviation, volatility }: ProgressLanguage) => ({ rating, deviation, volatility });
  if (ofA && ofB) {
    const mean = (x: number, y: number) => Math.round((x * ofA + y * ofB) / (ofA + ofB));
    return { ...rest, rating: mean(a.rating, b.rating), deviation: mean(a.deviation, b.deviation), volatility: mean(a.volatility, b.volatility) };
  }
  if (ofA || ofB) return { ...rest, ...level(ofA ? a : b) };
  // The same rounds: any fixed choice does, so that all copies end up the same.
  const first = a.deviation - b.deviation || a.rating - b.rating || a.volatility - b.volatility;
  return { ...rest, ...level(first <= 0 ? a : b) };
}

function mergeCourse(a: ProgressCourse, b: ProgressCourse): ProgressCourse {
  const [x, y] = [a.changedAt ?? "", b.changedAt ?? ""];
  // The last change wins; at the same time, or at unknown times, the course is kept.
  const { added, changedAt } = x === y ? { added: a.added || b.added, changedAt: a.changedAt } : x > y ? a : b;
  const lessons = join(a.lessons, b.lessons, (l) => l.lesson, (l, m) => ({
    lesson: l.lesson,
    listened: l.listened || m.listened,
    doneAt: l.doneAt < m.doneAt ? l.doneAt : m.doneAt,
  }));
  return { plugin: a.plugin, added, ...(changedAt === undefined ? {} : { changedAt }), lessons };
}

/**
 * In a fixed order. Lessons taken out of a course stay finished, so there can be more than a course
 * has: those finished first are then left out, since a record beyond the limit could not be read.
 */
function inLimit(lessons: readonly ProgressLesson[]): ProgressLesson[] {
  const kept = [...lessons];
  if (kept.length > PROGRESS_LIMITS.lessons) {
    kept.sort((l, m) => (l.doneAt === m.doneAt ? (l.lesson < m.lesson ? -1 : 1) : l.doneAt > m.doneAt ? -1 : 1)).length = PROGRESS_LIMITS.lessons;
  }
  return kept.sort((l, m) => (l.lesson < m.lesson ? -1 : 1));
}

/**
 * Two copies of a learner's progress, put together. `mergeProgress(a, b)` equals
 * `mergeProgress(b, a)`, and merging again changes nothing. The result is in a fixed order.
 */
export function mergeProgress(a: LearnerProgress, b: LearnerProgress): LearnerProgress {
  const languages = join(a.languages, b.languages, (x) => x.language, mergeLanguage).map((x) => ({ ...x, parts: [...x.parts].sort((p, q) => (p.id < q.id ? -1 : 1)) }));
  const played = new Map(languages.map((x) => [x.language, x.lastPlayedAt]));
  const hidden = join(a.hidden, b.hidden, (x) => x.language, (x, y) =>
    x.changedAt === y.changedAt ? (x.hidden ? y : x) : x.changedAt > y.changedAt ? x : y,
  ).map((x) => {
    // Playing a hidden language shows it again, wherever it was played.
    const at = played.get(x.language) ?? "";
    return x.hidden && at > x.changedAt ? { language: x.language, hidden: false, changedAt: at } : x;
  });
  const courses = join(a.courses, b.courses, (x) => x.plugin, mergeCourse).map((c) => ({ ...c, lessons: inLimit(c.lessons) }));
  return { languages, hidden, courses };
}

const key = (p: LearnerProgress) => {
  const m = mergeProgress(p, NO_PROGRESS);
  return JSON.stringify([
    m.languages.map((x) => [x.language, x.rating, x.deviation, x.volatility, x.lastPlayedAt, x.parts.map((q) => [q.id, q.rounds, q.undone])]),
    m.hidden.map((x) => [x.language, x.hidden, x.changedAt]),
    m.courses.map((x) => [x.plugin, x.added, x.changedAt, x.lessons.map((l) => [l.lesson, l.listened, l.doneAt])]),
  ]);
};

/** Whether two copies say the same, whatever their order. */
export const sameProgress = (a: LearnerProgress, b: LearnerProgress): boolean => key(a) === key(b);
export const isEmptyProgress = (p: LearnerProgress): boolean => !p.languages.length && !p.hidden.length && !p.courses.length;
