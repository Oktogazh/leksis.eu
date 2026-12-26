// The public activity page (ADR-0035): totals of the whole of Leksis, counted once a night. No name, no account.

/** Fewer people than this are never counted out loud: somebody could be recognised. */
export const ACTIVITY_FEW = 5;
/** A language with this many active people in `ACTIVITY_MONTH_DAYS` is one that has taken off. */
export const ACTIVITY_BIG = 10;
export const ACTIVITY_MONTH_DAYS = 30;
/** After how many weeks one looks at who came back. */
export const ACTIVITY_BACK_WEEKS = [1, 4, 8] as const;

/** Accounts, or `few`: at least one, and fewer than `ACTIVITY_FEW`. */
export type People = number | "few";

export type ActivityEvent =
  /** First exercise, sentence or vote ever in this language. */
  | { kind: "language"; day: string; language: string }
  | { kind: "plugin"; day: string; key: string; title: string }
  | { kind: "course"; day: string; key: string; title: string; version: string };

/** GET /activity. Days are `YYYY-MM-DD`, in UTC. */
export interface ActivityResponse {
  /** The last day counted, whole. */
  to: string;
  /** Exercises are known since this day. */
  since: string;
  /** The seven days up to `to`. */
  week: {
    from: string;
    /** Accounts. What is done without one is in `sessions`, and in no other figure of the page: it may be anybody, twice. */
    people: People;
    /** The seven days before; null when exercises were not known during all of them. */
    before: People | null;
    /** Without an account: a browser, on a day it finished an exercise. Absent from an API older than v0.51.0. */
    sessions?: { number: People; languages: string[] };
    /** Accounts active for the first time. */
    newcomers: People;
    exercises: number;
    /** Written by people, each counted the first time. */
    sentences: number;
    votes: number;
    /** Every language with some activity, the most active first; those with a few, in the order of their codes. */
    languages: { language: string; people: People }[];
    events: ActivityEvent[];
  };
  growth: {
    /** The first month known first, the present one last and not over. At most twelve. */
    months: { month: string; people: People; sentences: number }[];
    /** Of those who began long enough ago: the share active again in the seven days that start `weeks` weeks later. Null: too few began. */
    back: { weeks: number; share: number | null }[];
    /** Of all who ever played: those who also wrote or judged. Null: too few played. */
    alsoTranslate: number | null;
    /** Languages with `ACTIVITY_BIG` active people or more in the last `ACTIVITY_MONTH_DAYS` days. */
    big: { language: string; people: number }[];
  };
}
