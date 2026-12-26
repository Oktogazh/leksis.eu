// The totals of the activity page (ADR-0035), from what each person did each day. Pure: the test counts by hand.

import {
  ACTIVITY_BACK_WEEKS, ACTIVITY_BIG, ACTIVITY_FEW, ACTIVITY_MONTH_DAYS, LEADERBOARD,
  type ActivityEvent, type ActivityResponse, type People,
} from "@leksis/types";

/** What somebody did in a language on a day. */
export interface Did {
  /** An account, or a browser without one. Never leaves the server. */
  who: string;
  /** Without an account. */
  browser?: boolean;
  day: string;
  language: string;
  exercises?: number;
  sentences?: number;
  votes?: number;
}

const DAY_MS = 86_400_000;
export const dayOf = (at: Date | number): string => new Date(at).toISOString().slice(0, 10);
export const shiftDay = (day: string, by: number): string => dayOf(Date.parse(day) + by * DAY_MS);

const people = (n: number): People => (n > 0 && n < ACTIVITY_FEW ? "few" : n);
const distinct = (list: readonly Did[]): number => new Set(list.map((d) => d.who)).size;
const sum = (list: readonly Did[], what: "exercises" | "sentences" | "votes"): number => list.reduce((n, d) => n + (d[what] ?? 0), 0);
function byLanguage(list: readonly Did[]): [string, number][] {
  const who = new Map<string, Set<string>>();
  for (const d of list) {
    const of = who.get(d.language) ?? new Set();
    who.set(d.language, of.add(d.who));
  }
  return [...who].map(([language, of]) => [language, of.size]);
}

/** `events`: courses and plugins of any day; `to`: the last whole day. */
export function countActivity(all: readonly Did[], events: readonly ActivityEvent[], to: string): ActivityResponse {
  const since = LEADERBOARD.since;
  const known = all.filter((d) => d.day <= to);
  // Without an account, one may be anybody, twice: only the sessions of the week and their languages are told.
  const done = known.filter((d) => !d.browser);
  const between = (from: string, until: string) => done.filter((d) => d.day >= from && d.day <= until);
  const from = shiftDay(to, -6);
  const week = between(from, to);
  const tried = known.filter((d) => d.browser && d.exercises && d.day >= from);

  const first = new Map<string, string>();
  const firstIn = new Map<string, string>();
  const days = new Map<string, Set<string>>();
  for (const d of done) {
    if (d.day < (firstIn.get(d.language) ?? "9")) firstIn.set(d.language, d.day);
    if (d.day < (first.get(d.who) ?? "9")) first.set(d.who, d.day);
    days.set(d.who, (days.get(d.who) ?? new Set()).add(d.day));
  }

  const months: ActivityResponse["growth"]["months"] = [];
  const start = done.reduce((a, { day }) => (a < day ? a : day), to);
  for (let m = to.slice(0, 7); m >= start.slice(0, 7) && months.length < 12; m = shiftDay(`${m}-01`, -1).slice(0, 7)) {
    const of = done.filter((d) => d.day.startsWith(m));
    months.unshift({ month: m, people: people(distinct(of)), sentences: sum(of, "sentences") });
  }

  const back = ACTIVITY_BACK_WEEKS.map((weeks) => {
    // Their seven days must be over.
    const began = [...first].filter(([, day]) => shiftDay(day, 7 * weeks + 6) <= to);
    const again = began.filter(([who, day]) => Array.from({ length: 7 }, (_, i) => shiftDay(day, 7 * weeks + i)).some((d) => days.get(who)!.has(d)));
    return { weeks, share: began.length < ACTIVITY_FEW ? null : again.length / began.length };
  });

  const players = new Set(done.filter((d) => d.exercises).map((d) => d.who));
  const translators = new Set(done.filter((d) => d.sentences || d.votes).map((d) => d.who));
  const order = (a: [string, number], b: [string, number]) => {
    const seen = (n: number) => (n < ACTIVITY_FEW ? 0 : n);
    return seen(b[1]) - seen(a[1]) || (a[0] < b[0] ? -1 : 1);
  };

  return {
    to, since,
    week: {
      from,
      people: people(distinct(week)),
      before: shiftDay(from, -7) < since ? null : people(distinct(between(shiftDay(from, -7), shiftDay(from, -1)))),
      sessions: { number: people(new Set(tried.map((d) => `${d.day} ${d.who}`)).size), languages: [...new Set(tried.map((d) => d.language))].sort() },
      newcomers: people([...first.values()].filter((day) => day >= from).length),
      exercises: sum(week, "exercises"), sentences: sum(week, "sentences"), votes: sum(week, "votes"),
      languages: byLanguage(week).sort(order).map(([language, n]) => ({ language, people: people(n) })),
      events: [...events, ...[...firstIn].map(([language, day]) => ({ kind: "language" as const, day, language }))]
        .filter((e) => e.day >= from && e.day <= to).sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0)),
    },
    growth: {
      months, back,
      alsoTranslate: players.size < ACTIVITY_FEW ? null : [...players].filter((w) => translators.has(w)).length / players.size,
      big: byLanguage(between(shiftDay(to, 1 - ACTIVITY_MONTH_DAYS), to)).filter(([, n]) => n >= ACTIVITY_BIG).sort(order).map(([language, n]) => ({ language, people: n })),
    },
  };
}
