import type { RatingPoint } from "@leksis/types";

/**
 * At most `max` points of a rating history (oldest first): the first, where the learner started
 * from, then the last one of each of `max - 1` equal spans of time. Days of practice weigh by when
 * they happened, not by how many rounds they held, and the last point is always the latest round.
 */
export function thinHistory(points: RatingPoint[], max: number): RatingPoint[] {
  if (points.length <= max) return points;
  const start = Date.parse(points[0]!.at);
  const span = Date.parse(points[points.length - 1]!.at) - start;
  const slot = (p: RatingPoint) => (span > 0 ? Math.min(max - 2, Math.floor(((Date.parse(p.at) - start) / span) * (max - 1))) : 0);
  return points.filter((p, i) => i === 0 || i === points.length - 1 || slot(points[i + 1]!) !== slot(p));
}
