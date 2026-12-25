// The leaderboards (ADR-0030): six lists, holding everybody who logged in (ADR-0032).

/** In the order of the menu. `gap`: fill the gap, the only exercise that is rated today. */
export const LEADERBOARDS = ["rating", "gap", "translations", "exercises", "progress", "votes"] as const;
export type Leaderboard = (typeof LEADERBOARDS)[number];

/** A calendar week from Monday, a calendar month, or all that is known. */
export const LEADERBOARD_PERIODS = ["week", "month", "all"] as const;
export type LeaderboardPeriod = (typeof LEADERBOARD_PERIODS)[number];

/** The lists that come from exercises: a browser's session has a place in them without an account. */
export const EXERCISE_BOARDS: readonly Leaderboard[] = ["rating", "gap", "exercises", "progress"];

export const LEADERBOARD = {
  /** Rated exercises needed in the period, in one language, to be in `progress`. */
  progressExercises: 20,
  /** The longest list sent. Places are counted over everybody listed. */
  rows: 50,
  /** Exercises are kept since this day: the lists that count them say nothing of what came before. */
  since: "2026-12-21",
} as const;

/** When a period began. In UTC, the same moment for everybody; null for `all`. */
export function periodStart(period: LeaderboardPeriod, now = new Date()): Date | null {
  if (period === "all") return null;
  const [year, month, day] = [now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()];
  return new Date(period === "month" ? Date.UTC(year, month, 1) : Date.UTC(year, month, day - ((now.getUTCDay() + 6) % 7)));
}

/** What somebody has done, as one list counts it. */
export interface LeaderboardFigure {
  /** Whole: people with the same value share a place. */
  value: number;
  /** Rated exercises of the period. Null in the lists that do not come from exercises. */
  exercises: number | null;
  /** The language the figure is about. Null when it adds several up. */
  language: string | null;
}

export interface LeaderboardRow extends LeaderboardFigure {
  did: string;
  /** Among those listed: 1, 2, 2, 4. */
  rank: number;
}

/** GET /leaderboards?list=&period=&language= (no language: all of them). Every account in use that logged in. */
export interface LeaderboardResponse {
  list: Leaderboard;
  period: LeaderboardPeriod;
  language: string | null;
  /** When the period began; null for `all`. */
  from: string | null;
  rows: LeaderboardRow[];
}

/**
 * Why one has no place: nothing done, a level that exercises have not settled, too few exercises for
 * `progress`, or no gain there.
 */
export type NoPlace = "none" | "unsettled" | "few" | "no-gain";

/** One's own place in one list. */
export type OwnPlace =
  | (LeaderboardFigure & { rank: number; /** Listed people do not see it: the language is hidden on one's progress page. */ hidden?: true })
  | { rank: null; why: NoPlace; /** Rated exercises of the period. */ exercises: number };

/** GET /leaderboards/me?period=&language=: told to nobody else. */
export interface OwnPlacesResponse {
  /** The account is in the lists: this browser is linked to it. Null without an account. */
  listed: boolean | null;
  /** By list. Without an account, only those of `EXERCISE_BOARDS`. */
  places: Partial<Record<Leaderboard, OwnPlace>>;
}

/** `leaderboardMembers` document: what the network said of an account. Without one, it is in use. */
export interface LeaderboardMemberDoc {
  _key: string;
  did: string;
  /** Before ADR-0032: when it asked to appear. */
  since?: string;
  /** Its server says it is not in use now (deactivated, suspended): not listed meanwhile. */
  inactive?: true;
}
