// A learner session and the progress record of an account (ADR-0024).
// Pure rules, no database.
//
// The API never knows whose record it is given: no account is attached to the session, and nothing
// is written anywhere but on the session that sent it. The content is a claim, taken up as such.

import { randomBytes } from "node:crypto";
import {
  LEARNING_SETTINGS,
  mergeProgress,
  ownEntry,
  PROGRESS_LIMITS,
  unknownRounds,
  type CourseProgress,
  type LearnerDoc,
  type LearnerLanguage,
  type LearnerProgress,
  type LessonProgress,
  type ProgressCourse,
  type ProgressLanguage,
} from "@leksis/types";
import { newLearnerRating } from "@leksis/glicko";

/** This session's name in the public record: random, unrelated to its key and its secret. */
export const newPart = (): string => `p${randomBytes(8).toString("hex")}`;

const within = (v: number, min: number, max: number) => Math.round(Math.min(Math.max(v, min), max));

function languageProgress(language: string, st: LearnerLanguage, part: string): ProgressLanguage | null {
  if (!st.plays || !st.lastPlayedAt) return null;
  const others = Object.entries(st.others ?? {}).map(([id, p]) => ({ id, ...p }));
  const here = Math.max(0, st.plays - others.reduce((sum, p) => sum + p.rounds, 0));
  return {
    language,
    rating: within(st.rating.r, 0, PROGRESS_LIMITS.rating),
    deviation: within(st.rating.rd, 1, 350),
    volatility: within(st.rating.vol * 1e6, 1, 1_000_000),
    lastPlayedAt: st.lastPlayedAt,
    parts: [...others, ...(here || st.undone ? [{ id: part, rounds: here, undone: st.undone ?? 0 }] : [])],
  };
}

function courseProgress(plugin: string, c: CourseProgress): ProgressCourse | null {
  const changedAt = c.changedAt ?? c.addedAt ?? undefined;
  const lessons = Object.entries(c.lessons).flatMap(([lesson, { doneAt, listened }]) => (doneAt === null ? [] : [{ lesson, listened, doneAt }]));
  if (changedAt === undefined && !lessons.length) return null;
  return { plugin, added: !!c.addedAt, ...(changedAt === undefined ? {} : { changedAt }), lessons };
}

const present = <T>(v: T | null): v is T => v !== null;

/** What this session knows, as the account's record holds it. */
export function progressOf(l: LearnerDoc, part: string): LearnerProgress {
  // A language hidden before the time was noted stays hidden until it is played again.
  const at = (language: string) => l.hiddenAt?.[language] ?? l.languages[language]?.lastPlayedAt ?? l.createdAt;
  const hidden = new Set(l.hidden ?? []);
  return mergeProgress(
    {
      languages: Object.entries(l.languages).map(([language, st]) => languageProgress(language, st, part)).filter(present),
      hidden: [...new Set([...hidden, ...Object.keys(l.hiddenAt ?? {})])].map((language) => ({ language, hidden: hidden.has(language), changedAt: at(language) })),
      courses: Object.entries(l.courses ?? {}).map(([plugin, c]) => courseProgress(plugin, c)).filter(present),
    },
    { languages: [], hidden: [], courses: [] },
  );
}

type Patch = Pick<Partial<LearnerDoc>, "languages" | "hidden" | "hiddenAt" | "courses">;

/**
 * What changes on this session when it takes up `claim`; an empty object when it knows all of it.
 * `closed`: courses that cannot be added (private or gone), left as they are.
 */
export function takeUp(l: LearnerDoc, part: string, claim: LearnerProgress, closed: ReadonlySet<string> = new Set()): Patch {
  const own = progressOf(l, part);
  const merged = mergeProgress(own, claim);
  const patch: Patch = {};

  for (const m of merged.languages) {
    const mine = own.languages.find((x) => x.language === m.language);
    if (!unknownRounds(m.parts, mine?.parts ?? [])) continue;
    const st = l.languages[m.language];
    // The level is a claim: the further it moves this session's, the less certain it is held to be.
    const moved = Math.abs(m.rating - (st?.plays ? st.rating : newLearnerRating()).r);
    const rd = Math.max(m.deviation, Math.min(LEARNING_SETTINGS.takenUpRd, moved));
    const { confirmPoints, confirmRounds } = LEARNING_SETTINGS;
    const here = m.parts.find((p) => p.id === part);
    (patch.languages ??= {})[m.language] = {
      rating: { r: m.rating, rd, vol: m.volatility / 1e6 },
      plays: m.parts.reduce((sum, p) => sum + p.rounds, 0),
      lastPlayedAt: m.lastPlayedAt,
      recent: st?.recent ?? [],
      // Recent success was measured from another level: new gaps wait until it is confirmed here.
      outcomes: [],
      others: Object.fromEntries(m.parts.filter((p) => p.id !== part).map(({ id, rounds, undone }) => [id, { rounds, undone }])),
      undone: here?.undone ?? 0,
      unconfirmed: Math.max(st?.unconfirmed ?? 0, Math.min(confirmRounds, Math.ceil(moved / confirmPoints))),
    };
  }

  const before = new Map(own.hidden.map((h) => [h.language, h]));
  const changed = merged.hidden.filter((h) => before.get(h.language)?.changedAt !== h.changedAt || before.get(h.language)?.hidden !== h.hidden);
  if (changed.length) {
    patch.hidden = merged.hidden.filter((h) => h.hidden).map((h) => h.language);
    patch.hiddenAt = Object.fromEntries(changed.map((h) => [h.language, h.changedAt]));
  }

  for (const m of merged.courses) {
    const known = ownEntry(l.courses, m.plugin);
    if (closed.has(m.plugin)) continue;
    const mine = own.courses.find((c) => c.plugin === m.plugin);
    const lessons: [string, LessonProgress][] = [];
    for (const d of m.lessons) {
      // Compared with the session itself: `own` leaves out what goes beyond a record's limit.
      const st = ownEntry(known?.lessons, d.lesson);
      const listened = d.listened || st?.listened === true;
      const doneAt = st?.doneAt && st.doneAt < d.doneAt ? st.doneAt : d.doneAt;
      if (st && st.doneAt === doneAt && st.listened === listened) continue;
      lessons.push([d.lesson, { openedAt: st?.openedAt ?? doneAt, listened, doneAt, played: listened ? [] : (st?.played ?? []) }]);
    }
    const placed = m.added !== !!known?.addedAt || m.changedAt !== mine?.changedAt;
    if (!lessons.length && !placed) continue;
    (patch.courses ??= {})[m.plugin] = {
      lastLesson: known?.lastLesson ?? null,
      lastOpenedAt: known?.lastOpenedAt ?? null,
      lessons: Object.fromEntries(lessons),
      addedAt: m.added ? (known?.addedAt ?? m.changedAt ?? new Date().toISOString()) : null,
      ...(m.changedAt === undefined ? {} : { changedAt: m.changedAt }),
    };
  }
  return patch;
}
