// On-the-fly masks (ADR-0022 §14): the front derives the exercises from the item's text. The
// server validates every proposal with the same rules (apps/api/src/learning/masks.ts), so a
// proposal refused there is simply skipped. Positions are Unicode grapheme-cluster indices.

import { LEARNING_SETTINGS, MASK_KINDS, type Mask, type MaskKind, type MaskProposal } from "@leksis/types";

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
      // Strictly inside the word: its first and last graphemes stay visible.
      const length = 2 + Math.floor(rng() * (wl - 3)); // 2 … wl − 2
      const start = ws + 1 + Math.floor(rng() * (wl - 1 - length)); // ws + 1 … we − 1 − length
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
 * What to play on an existing exercise document (ADR-0022 §7, docs "Mask choice"): rounds are
 * shared between measuring the learner on a proven mask, calibrating a mask on trial and
 * creating a new mask, by `LEARNING_SETTINGS.maskMix`; an empty bucket passes its share on, in
 * that order. Failed masks are never played or re-created, and no new mask is created while the
 * exercise holds `maxTrialMasks` trials. Returns a mask to play, or null when a new proposal
 * should be tried instead.
 *
 * `playable` filters out masks the current display rules no longer allow (a word-part touching
 * its word's edge, created before the rule existed).
 */
export function chooseMask(
  masks: Mask[],
  learnerRating: number,
  rng: () => number = Math.random,
  playable: (m: Mask) => boolean = () => true,
): Mask | null {
  const { proven: pShare, trial: tShare } = LEARNING_SETTINGS.maskMix;
  const live = masks.filter(playable);
  const proven = live.filter((m) => m.state === "proven");
  const trial = live.filter((m) => m.state === "trial");
  // Only trials still allowed by the rules hold a slot (the server counts the same way).
  const canCreate = trial.length < LEARNING_SETTINGS.maxTrialMasks;
  const r = rng();
  const closest = (xs: Mask[]) => [...xs].sort((a, b) => Math.abs(a.rating.r - learnerRating) - Math.abs(b.rating.r - learnerRating))[0]!;
  // Proven first (closest to the learner: they are what the rating can trust), then trials, then new.
  if (proven.length && (r < pShare || (!trial.length && !canCreate))) return closest(proven);
  if (trial.length && (r < pShare + tShare || !canCreate || !proven.length)) return pick(trial, rng);
  if (canCreate) return null;
  return proven.length ? closest(proven) : null;
}

/** False for a word-part mask that starts or ends its word (allowed before 2026-12-21). */
export function maskFitsRules(text: string, language: string, m: Pick<Mask, "kind" | "start" | "end">): boolean {
  if (m.kind !== "word-part") return true;
  const w = wordRanges(text, language).find(([ws, we]) => ws <= m.start && m.end <= we);
  return !!w && m.start > w[0] && m.end < w[1];
}

/** The text around a mask, cut at the masked word so that word is drawn as one unbreakable unit. */
export interface MaskedParts {
  /** Text before the masked word. */
  before: string;
  /** Visible graphemes of the masked word before the hidden run (may be empty). */
  wordBefore: string;
  hidden: string;
  /** Visible graphemes of the masked word after the hidden run (may be empty). */
  wordAfter: string;
  /** Text after the masked word. */
  after: string;
  /** Number of hidden graphemes: what the slots show. */
  slots: number;
}

/** Cut the split around the word that contains the hidden run. */
export function splitAtMaskWord(
  text: string,
  language: string,
  mask: Pick<MaskProposal, "start" | "end"> & { answers?: string[] },
): MaskedParts {
  const p = splitAtMask(text, mask);
  const slots = graphemes(p.hidden).length;
  // The unit is the word as the language's own word segmentation sees it (the same ranges the
  // mask rules use), so it works for every language, with or without spaces between words.
  const g = graphemes(text);
  const local = g.slice(mask.start, mask.end).join("") === p.hidden;
  const word = local ? wordRanges(text, language).find(([ws, we]) => ws <= mask.start && mask.end <= we) : undefined;
  if (!word) return { before: p.before, wordBefore: "", hidden: p.hidden, wordAfter: "", after: p.after, slots };
  const [ws, we] = word;
  return {
    before: g.slice(0, ws).join(""),
    wordBefore: g.slice(ws, mask.start).join(""),
    hidden: p.hidden,
    wordAfter: g.slice(mask.end, we).join(""),
    after: g.slice(we).join(""),
    slots,
  };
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
