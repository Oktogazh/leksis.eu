// On-the-fly masks (ADR-0022 §14): the front derives the exercises from the item's text. The
// server validates every proposal with the same rules (apps/api/src/learning/masks.ts), so a
// proposal refused there is simply skipped. Positions are Unicode grapheme-cluster indices.

import { MASK_KINDS, type Mask, type MaskKind, type MaskProposal } from "@leksis/types";

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export function graphemes(text: string): string[] {
  return [...graphemeSegmenter.segment(text)].map((s) => s.segment);
}

/** Word-like runs as grapheme ranges [start, end). Locale-aware, so Japanese and Chinese split too. */
export function wordRanges(text: string, language: string): [number, number][] {
  const spans = [...graphemeSegmenter.segment(text)];
  const byOffset = new Map(spans.map((s, i) => [s.index, i]));
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(language, { granularity: "word" });
  } catch {
    segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
  }
  const out: [number, number][] = [];
  for (const w of segmenter.segment(text)) {
    if (!w.isWordLike) continue;
    // Numbers are not language: never hide them.
    if (/\p{N}/u.test(w.segment)) continue;
    const start = byOffset.get(w.index);
    const endOffset = w.index + w.segment.length;
    const end = endOffset >= text.length ? spans.length : byOffset.get(endOffset);
    if (start === undefined || end === undefined || end <= start) continue;
    out.push([start, end]);
  }
  return out;
}

const pick = <T>(xs: T[], rng: () => number): T => xs[Math.floor(rng() * xs.length)]!;

/** One proposal of the given kind on a random suitable word, or null when no word suits it. */
export function proposeMask(text: string, language: string, kind: MaskKind, rng: () => number = Math.random): MaskProposal | null {
  const words = wordRanges(text, language);
  const minLength = kind === "word-part" ? 4 : 2;
  // Prefer longer words: a two-letter word is rarely the point of a sentence.
  const fit = words.filter(([s, e]) => e - s >= minLength);
  const long = fit.filter(([s, e]) => e - s >= 4);
  const pool = long.length ? long : fit;
  if (!pool.length) return null;
  const [ws, we] = pick(pool, rng);
  const wl = we - ws;
  switch (kind) {
    case "word-minus-first":
      return { kind, start: ws + 1, end: we };
    case "word-part": {
      const length = 2 + Math.floor(rng() * (wl - 3)); // 2 … wl − 2
      const start = ws + Math.floor(rng() * (wl - length + 1));
      return { kind, start, end: start + length };
    }
    case "letter": {
      const start = ws + Math.floor(rng() * wl);
      return { kind, start, end: start + 1 };
    }
  }
}

export const maskId = (p: MaskProposal): string => `${p.kind}:${p.start}-${p.end}`;

/** One fresh proposal per kind, in random order, skipping ids already in the exercise document. */
export function freshProposals(text: string, language: string, taken: Set<string>, rng: () => number = Math.random): MaskProposal[] {
  const kinds = [...MASK_KINDS].sort(() => rng() - 0.5);
  const out: MaskProposal[] = [];
  for (const kind of kinds) {
    for (let tries = 0; tries < 4; tries++) {
      const p = proposeMask(text, language, kind, rng);
      if (p && !taken.has(maskId(p))) {
        out.push(p);
        taken.add(maskId(p));
        break;
      }
    }
  }
  return out;
}

/**
 * What to play on an existing exercise document (ADR-0022 §7): proven masks are balanced against
 * trials and new ones; failed masks are never played or re-created. Returns a mask to play, or
 * null when a new proposal should be tried instead.
 */
export function chooseMask(masks: Mask[], learnerRating: number, rng: () => number = Math.random): Mask | null {
  const proven = masks.filter((m) => m.state === "proven");
  const trial = masks.filter((m) => m.state === "trial");
  const r = rng();
  // Closest to the learner among the proven ones: they are what the rating can trust.
  if (proven.length && r < 0.5) {
    return [...proven].sort((a, b) => Math.abs(a.rating.r - learnerRating) - Math.abs(b.rating.r - learnerRating))[0]!;
  }
  if (trial.length && r < 0.85) return pick(trial, rng);
  return null;
}

/**
 * The text split around a mask, for display. Positions are the server's grapheme indices; the
 * browser's ICU may segment differently (Indic conjuncts, Thai words), so when the local split
 * does not hide the server's answer, the answer's occurrence nearest the local position is used.
 */
export function splitAtMask(
  text: string,
  mask: Pick<MaskProposal, "start" | "end"> & { answers?: string[] },
): { before: string; hidden: string; after: string } {
  const g = graphemes(text);
  const local = { before: g.slice(0, mask.start).join(""), hidden: g.slice(mask.start, mask.end).join(""), after: g.slice(mask.end).join("") };
  const expected = mask.answers?.[0];
  if (!expected || local.hidden === expected) return local;
  let best = -1;
  for (let at = text.indexOf(expected); at !== -1; at = text.indexOf(expected, at + 1)) {
    if (best === -1 || Math.abs(at - local.before.length) < Math.abs(best - local.before.length)) best = at;
  }
  if (best === -1) return local;
  return { before: text.slice(0, best), hidden: expected, after: text.slice(best + expected.length) };
}
