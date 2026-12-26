// The stars somebody gives to a course they follow (`eu.leksis.rating`, ADR-0049), on their own PDS. Lexicon:
// lexicons/eu.leksis.rating.json. One record for each course: its key is the plugin's.

export const LEKSIS_RATING_COLLECTION = "eu.leksis.rating";

export const RATINGS = {
  /** From 1 to this many stars. */
  stars: 5,
  /** Under this many ratings, only their number is shown: one person would decide of the mean. */
  meanFrom: 3,
  /** Lessons to finish before rating. */
  lessons: 1,
} as const;

export interface LeksisRatingRecord {
  $type: typeof LEKSIS_RATING_COLLECTION;
  plugin: string;
  stars: number;
  createdAt: string;
}

/** What is shown of a course's ratings. */
export interface CourseRating {
  count: number;
  /** To a tenth. Null under `RATINGS.meanFrom` ratings. */
  mean: number | null;
}

/** `ratings` document: one record, by its address. */
export interface RatingDoc {
  _key: string;
  uri: string;
  did: string;
  plugin: string;
  /** Milliseconds: when the network announced this version of the record. */
  at: number;
  cid?: string;
  /** Absent once taken back, or when the record cannot be read. */
  stars?: number;
}

const PLUGIN = /^[a-z0-9][a-z0-9-]{0,99}$/;

export function parseRatingRecord(v: unknown): LeksisRatingRecord | null {
  if (typeof v !== "object" || v === null) return null;
  const { $type, plugin, stars, createdAt } = v as Record<string, unknown>;
  if ($type !== LEKSIS_RATING_COLLECTION || typeof plugin !== "string" || !PLUGIN.test(plugin)) return null;
  if (typeof stars !== "number" || !Number.isInteger(stars) || stars < 1 || stars > RATINGS.stars) return null;
  if (typeof createdAt !== "string" || Number.isNaN(Date.parse(createdAt))) return null;
  return { $type, plugin, stars, createdAt };
}

export const ratingRecord = (plugin: string, stars: number, at = new Date()): LeksisRatingRecord => ({
  $type: LEKSIS_RATING_COLLECTION, plugin, stars, createdAt: at.toISOString(),
});

/** Null: nobody has rated it. */
export const courseRating = (count: number, sum: number): CourseRating | null =>
  count === 0 ? null : { count, mean: count < RATINGS.meanFrom ? null : Math.round((sum / count) * 10) / 10 };
