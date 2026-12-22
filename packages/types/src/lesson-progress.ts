// A learner's progress in a lesson (plugin plan §4), judged the same way by the page and the
// server. A lesson is over when its recording was listened to in full, or when the learner says so.

/** A stretch of a recording that was really played: `[from, to]`, in seconds. */
export type PlayedRange = [number, number];

/** "In full": this share of the seconds was played, over any number of sittings. */
export const LISTENED_SHARE = 0.95;

/** Stretches closer than this are one: two sittings never meet to the millisecond. */
const JOIN_GAP = 0.5;
/** Stretches kept per lesson; the shortest are forgotten first. */
export const MAX_PLAYED_RANGES = 200;

/** Any stretches → sorted, joined and inside the recording. Merging twice changes nothing. */
export function mergePlayed(ranges: readonly PlayedRange[], duration: number): PlayedRange[] {
  const out: PlayedRange[] = [];
  const round = (s: number) => Math.round(Math.min(Math.max(s, 0), duration) * 10) / 10;
  const sorted = ranges.map(([from, to]): PlayedRange => [round(from), round(to)]).filter(([from, to]) => to > from);
  for (const [from, to] of sorted.sort((a, b) => a[0] - b[0])) {
    const last = out[out.length - 1];
    if (last && from - last[1] <= JOIN_GAP) last[1] = Math.max(last[1], to);
    else out.push([from, to]);
  }
  if (out.length <= MAX_PLAYED_RANGES) return out;
  return out
    .sort((a, b) => b[1] - b[0] - (a[1] - a[0]))
    .slice(0, MAX_PLAYED_RANGES)
    .sort((a, b) => a[0] - b[0]);
}

/** Seconds covered by merged stretches. */
export const playedSeconds = (merged: readonly PlayedRange[]): number => merged.reduce((sum, [from, to]) => sum + to - from, 0);

export const listenedInFull = (merged: readonly PlayedRange[], duration: number): boolean =>
  duration > 0 && playedSeconds(merged) >= duration * LISTENED_SHARE;

/** What is kept of a lesson, on the learner's document. */
export interface LessonProgress {
  openedAt: string;
  /** The recording was listened to in full. */
  listened: boolean;
  /** When the lesson was over: listened to in full, or "I have finished". Null until then. */
  doneAt: string | null;
  /** What was played so far; emptied once `listened`. */
  played: PlayedRange[];
}

/** A learner's place in one course. Opening a lesson creates it: it does not mean the course was added. */
export interface CourseProgress {
  lastLesson: string | null;
  lastOpenedAt: string | null;
  lessons: Record<string, LessonProgress>;
}

/** PUT /learn/me/courses/:plugin/lessons/:lesson. Sending the same thing twice changes nothing. */
export interface LessonProgressRequest {
  /** The learner has just opened the lesson: it becomes the last one opened. */
  opened?: boolean;
  /** Added to what the server already holds. */
  played?: PlayedRange[];
  /** "I have finished". */
  finished?: boolean;
}
