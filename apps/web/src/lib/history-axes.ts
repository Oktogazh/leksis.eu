import type { RatingPoint } from "@leksis/types";

/* The two axes of a rating history: round numbers on one, dates or hours on the other. */

const RATING_STEPS = [25, 50, 100, 200, 250, 500, 1000];

/** The rating axis: from the lowest to the highest uncertainty bound, on round numbers, never below 0. */
export function ratingScale(points: RatingPoint[]): { low: number; high: number; ticks: number[] } {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    min = Math.min(min, p.r - p.rd);
    max = Math.max(max, p.r + p.rd);
  }
  min = Math.max(0, min);
  const step = RATING_STEPS.find((s) => (max - min) / s <= 5) ?? 1000;
  const low = Math.floor(min / step) * step;
  const high = Math.max(low + step, Math.ceil(max / step) * step);
  return { low, high, ticks: Array.from({ length: (high - low) / step + 1 }, (_, i) => low + i * step) };
}

const MINUTE = 60_000;
const DAY = 1440 * MINUTE;
const HOUR_STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720].map((m) => m * MINUTE);
const DAY_STEPS = [1, 2, 7, 14, 30, 60, 90, 180, 365, 730, 1825];

/** About `max` marks, one more at most, between two instants: hours within a day or so, dates beyond. */
export function timeTicks(start: number, end: number, max: number, locale: string): { time: number; label: string }[] {
  const span = end - start;
  const midnight = new Date(start);
  midnight.setHours(0, 0, 0, 0);
  const hours = span < 2 * DAY;
  const format = new Intl.DateTimeFormat(
    locale,
    hours
      ? { ...(span < DAY ? {} : { weekday: "short" }), hour: "numeric", minute: "2-digit" }
      : span < 300 * DAY
        ? { day: "numeric", month: "short" }
        : { month: "short", year: "numeric" },
  );
  const times: number[] = [];
  if (hours) {
    const step = HOUR_STEPS.find((s) => span / s <= max) ?? DAY;
    for (let k = Math.ceil((start - midnight.getTime()) / step); midnight.getTime() + k * step <= end; k++) times.push(midnight.getTime() + k * step);
  } else {
    const step = DAY_STEPS.find((s) => span / (s * DAY) <= max) ?? 3650;
    // By calendar day, so a change of clocks does not shift the marks. The first day is marked where it begins on the chart.
    for (const d = midnight; d.getTime() <= end; d.setDate(d.getDate() + step)) times.push(Math.max(start, d.getTime()));
  }
  // A few seconds of practice hold no round hour: mark the start.
  if (!times.length) times.push(start);
  return times.map((time) => ({ time, label: format.format(time) }));
}
