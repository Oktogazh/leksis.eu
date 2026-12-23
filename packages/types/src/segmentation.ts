// Where a gap may go (docs "How a gap is made", decided 2026-12-21). Shared by the browser,
// which proposes gaps, and the API, which checks them, so both apply one rule.
//
// A word is cut by what the text itself shows: spaces and punctuation. Where a script writes no
// space between its words (Japanese, Chinese, Thai…), punctuation only delimits clauses, and no
// word boundary can be read off the text: there a gap hides exactly one character. Which kind a
// run is, is not a list of languages: the run is written twice in a row and handed to the
// language's own word segmenter (ICU). An alphabetic script glues the two copies into one word
// ("auteurauteur"), a script segmented by dictionary splits them ("大学|大学"), so the test holds
// for any language and any script, including those nobody listed.

import type { MaskKind } from "./learning.js";

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The text's grapheme clusters. Mask positions are indices into this list. */
export function graphemes(text: string): string[] {
  return [...graphemeSegmenter.segment(text)].map((s) => s.segment);
}

/** A run of letters between spaces and punctuation, as grapheme indices [start, end). */
export interface WordRun {
  start: number;
  end: number;
  /**
   * True when the script marks its word boundaries with spaces or punctuation, so the run is
   * one word and a gap may hide several of its letters. False for a run of a script written
   * without spaces: the run may hold several words, and a gap hides one character.
   */
  spaced: boolean;
}

const LETTERISH = /[\p{L}\p{M}\p{N}]/u;
const DIGIT = /\p{N}/u;

const wordSegmenters = new Map<string, Intl.Segmenter>();
function wordSegmenter(language: string): Intl.Segmenter {
  let s = wordSegmenters.get(language);
  if (!s) {
    try {
      s = new Intl.Segmenter(language, { granularity: "word" });
    } catch {
      s = new Intl.Segmenter(undefined, { granularity: "word" });
    }
    wordSegmenters.set(language, s);
  }
  return s;
}

/** True when the language's segmenter finds a word boundary inside the run written twice. */
function splitsInside(run: string, language: string): boolean {
  const doubled = run + run;
  for (const w of wordSegmenter(language).segment(doubled)) {
    if (w.index > 0 && w.index < doubled.length) return true;
  }
  return false;
}

/** The runs of letters (and digits) of the text, each marked spaced or not. */
export function wordRuns(text: string, language: string): WordRun[] {
  const g = graphemes(text);
  const out: WordRun[] = [];
  let i = 0;
  while (i < g.length) {
    if (!LETTERISH.test(g[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < g.length && LETTERISH.test(g[j]!)) j++;
    const run = g.slice(i, j).join("");
    out.push({ start: i, end: j, spaced: !splitsInside(run, language) });
    i = j;
  }
  return out;
}

export type GapCheck =
  | { ok: true; kind: MaskKind; answers: string[]; run: WordRun }
  | { ok: false; reason: string };

/**
 * Whether a gap [start, end) is allowed in the text, and what it is:
 *  - in a spaced run: one to all-but-one of the word's letters, anywhere in it, so at least one
 *    letter of the word stays visible; no word holding a digit (numbers are not language);
 *  - in a run without spaces: exactly one character, never a digit.
 * The kind is read off the shape: one letter (`letter`), the word after its first letter
 * (`word-minus-first`, which also accepts the whole word), or any other part (`word-part`).
 */
export function checkGap(text: string, language: string, start: number, end: number): GapCheck {
  if (!Number.isInteger(start) || !Number.isInteger(end)) return { ok: false, reason: "start and end must be integers" };
  const g = graphemes(text);
  if (start < 0 || end > g.length || start >= end) return { ok: false, reason: "range out of the text" };
  const run = wordRuns(text, language).find((r) => r.start <= start && end <= r.end);
  if (!run) return { ok: false, reason: "range is not inside one word" };
  const hidden = g.slice(start, end).join("");
  const length = end - start;
  if (!run.spaced) {
    if (length !== 1) return { ok: false, reason: "a script written without spaces hides one character" };
    if (DIGIT.test(hidden)) return { ok: false, reason: "digits are never hidden" };
    return { ok: true, kind: "letter", answers: [hidden], run };
  }
  const word = g.slice(run.start, run.end).join("");
  if (DIGIT.test(word)) return { ok: false, reason: "a word holding a digit is never masked" };
  if (run.end - run.start < 2) return { ok: false, reason: "word too short to mask" };
  if (length >= run.end - run.start) return { ok: false, reason: "at least one letter of the word stays visible" };
  const kind = gapKind(run, start, end);
  return { ok: true, kind, answers: kind === "word-minus-first" ? [hidden, word] : [hidden], run };
}

/** The kind of an allowed gap, read off its shape. */
function gapKind(run: WordRun, start: number, end: number): MaskKind {
  if (run.spaced && start === run.start + 1 && end === run.end) return "word-minus-first";
  return end - start === 1 ? "letter" : "word-part";
}

/** A gap with the run of letters it sits in. */
export interface DrawnGap {
  gap: { kind: MaskKind; start: number; end: number };
  run: WordRun;
}

/**
 * Random gaps of a text, as the docs describe them: a random word, then a random number of hidden
 * letters (one to all but one), then a random start. In a run without spaces every character is a
 * candidate, so a sentence's chance of each character does not depend on its punctuation.
 * Null when the text holds nothing maskable.
 */
export function gapDrawer(text: string, language: string): ((rng: () => number) => DrawnGap) | null {
  const g = graphemes(text);
  const units: WordRun[] = [];
  for (const r of wordRuns(text, language)) {
    if (r.spaced) {
      if (r.end - r.start >= 2 && !DIGIT.test(g.slice(r.start, r.end).join(""))) units.push(r);
    } else {
      for (let k = r.start; k < r.end; k++) if (!DIGIT.test(g[k]!)) units.push({ start: k, end: k + 1, spaced: false });
    }
  }
  if (!units.length) return null;
  return (rng) => {
    const run = units[Math.floor(rng() * units.length)]!;
    const len = run.end - run.start;
    const count = run.spaced ? 1 + Math.floor(rng() * (len - 1)) : 1;
    const start = run.start + Math.floor(rng() * (len - count + 1));
    return { gap: { kind: gapKind(run, start, start + count), start, end: start + count }, run };
  };
}

/** One random gap of a text, every length and place alike (`newGap` favours the shorter ones). */
export const randomGap = (text: string, language: string, rng: () => number = Math.random): DrawnGap["gap"] | null =>
  gapDrawer(text, language)?.(rng).gap ?? null;
