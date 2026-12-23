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
//
// An apostrophe between two letters is part of the word, as the platform's word segmentation has it,
// except after a word the language elides (French "l'eau"). No text says which is which, so those
// words are data (spelling.ts), as are the letters written with several characters (Breton c'h).

import type { MaskKind } from "./learning.js";
import { spellingOf } from "./spelling.js";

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
const APOSTROPHE = /^['’]$/;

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

/** The apostrophes of the text that stand inside a word, as grapheme indices. */
function innerApostrophes(text: string, g: readonly string[], language: string): Set<number> {
  const inner = new Set<number>();
  if (!/['’]/.test(text)) return inner;
  const cuts = new Set([...wordSegmenter(language).segment(text)].map((w) => w.index));
  const { elided = [] } = spellingOf(language);
  let start = 0; // of the word being read
  let at = 0; // the same place in the text, in code units
  g.forEach((c, i) => {
    if (APOSTROPHE.test(c)) {
      const before = g.slice(start, i).join("").normalize("NFC").toLowerCase();
      const joined = !cuts.has(at) && !cuts.has(at + c.length) && LETTERISH.test(g[i - 1] ?? "") && LETTERISH.test(g[i + 1] ?? "");
      if (joined && !elided.includes(before)) inner.add(i);
      else start = i + 1;
    } else if (!LETTERISH.test(c)) start = i + 1;
    at += c.length;
  });
  return inner;
}

/** The runs of letters (and digits) of the text, each marked spaced or not. */
export function wordRuns(text: string, language: string): WordRun[] {
  const g = graphemes(text);
  const inner = innerApostrophes(text, g, language);
  const out: WordRun[] = [];
  let i = 0;
  while (i < g.length) {
    if (!LETTERISH.test(g[i]!)) {
      i++;
      continue;
    }
    let j = i;
    while (j < g.length && (LETTERISH.test(g[j]!) || inner.has(j))) j++;
    const run = g.slice(i, j).join("");
    out.push({ start: i, end: j, spaced: !splitsInside(run, language) });
    i = j;
  }
  return out;
}

/** A letter of a word, as grapheme indices [start, end). */
interface Letter {
  start: number;
  end: number;
}

/**
 * The letters of a word: its graphemes, those its language writes with several characters taken
 * whole. An apostrophe that belongs to no letter is not one, so a gap never starts or ends on it.
 */
function lettersOf(g: readonly string[], run: WordRun, language: string): Letter[] {
  const long = (spellingOf(language).letters ?? []).map((l) => ({ l, size: graphemes(l).length })).sort((a, b) => b.size - a.size);
  const out: Letter[] = [];
  for (let i = run.start; i < run.end; ) {
    const size = long.find(({ l, size }) => i + size <= run.end && g.slice(i, i + size).join("").replace(/[’ʼ]/g, "'").toLowerCase() === l)?.size ?? 1;
    if (size > 1 || !APOSTROPHE.test(g[i]!)) out.push({ start: i, end: i + size });
    i += size;
  }
  return out;
}

export type GapCheck =
  /** `hidden` of the word's `letters` are in the gap. */
  | { ok: true; kind: MaskKind; answers: string[]; run: WordRun; hidden: number; letters: number }
  | { ok: false; reason: string };

/**
 * Whether a gap [start, end) is allowed in the text, and what it is:
 *  - in a spaced run: one to all-but-one of the word's letters, anywhere in it, so at least one
 *    letter of the word stays visible, and no letter is cut (Breton c'h is hidden whole or not at
 *    all); no word holding a digit (numbers are not language);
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
  if (!run.spaced) {
    if (end - start !== 1) return { ok: false, reason: "a script written without spaces hides one character" };
    if (DIGIT.test(hidden)) return { ok: false, reason: "digits are never hidden" };
    return { ok: true, kind: "letter", answers: [hidden], run, hidden: 1, letters: 1 };
  }
  const word = g.slice(run.start, run.end).join("");
  if (DIGIT.test(word)) return { ok: false, reason: "a word holding a digit is never masked" };
  const letters = lettersOf(g, run, language);
  if (letters.length < 2) return { ok: false, reason: "word too short to mask" };
  const first = letters.findIndex((l) => l.start === start);
  const last = letters.findIndex((l) => l.end === end);
  if (first < 0 || last < 0) return { ok: false, reason: "a gap hides whole letters" };
  const count = last - first + 1;
  if (count >= letters.length) return { ok: false, reason: "at least one letter of the word stays visible" };
  const kind = gapKind(letters, first, count);
  return { ok: true, kind, answers: kind === "word-minus-first" ? [hidden, word] : [hidden], run, hidden: count, letters: letters.length };
}

/** The kind of an allowed gap in a word, read off its shape. */
function gapKind(letters: readonly Letter[], first: number, count: number): MaskKind {
  if (first === 1 && count === letters.length - 1) return "word-minus-first";
  return count === 1 ? "letter" : "word-part";
}

/** A gap, and how many of its word's letters it hides. */
export interface DrawnGap {
  gap: { kind: MaskKind; start: number; end: number };
  hidden: number;
  letters: number;
}

/** Every gap the rules allow in a text, word by word. In a run without spaces, each character stands for a word. */
export function gapsByWord(text: string, language: string): DrawnGap[][] {
  const g = graphemes(text);
  const out: DrawnGap[][] = [];
  for (const r of wordRuns(text, language)) {
    if (!r.spaced) {
      for (let k = r.start; k < r.end; k++) if (!DIGIT.test(g[k]!)) out.push([{ gap: { kind: "letter", start: k, end: k + 1 }, hidden: 1, letters: 1 }]);
      continue;
    }
    const word = lettersOf(g, r, language);
    if (word.length < 2 || DIGIT.test(g.slice(r.start, r.end).join(""))) continue;
    const gaps: DrawnGap[] = [];
    for (let hidden = 1; hidden < word.length; hidden++) {
      for (let first = 0; first + hidden <= word.length; first++) {
        gaps.push({ gap: { kind: gapKind(word, first, hidden), start: word[first]!.start, end: word[first + hidden - 1]!.end }, hidden, letters: word.length });
      }
    }
    out.push(gaps);
  }
  return out;
}

/** One of these gaps: a random word, then a random number of hidden letters, then a random place. */
export function pickGap(words: readonly (readonly DrawnGap[])[], rng: () => number = Math.random): DrawnGap | null {
  const one = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const able = words.filter((w) => w.length > 0);
  if (!able.length) return null;
  const word = one(able);
  const hidden = one([...new Set(word.map((d) => d.hidden))]);
  return one(word.filter((d) => d.hidden === hidden));
}

/** One random gap of a text, whatever its difficulty. Null when the text holds nothing maskable. */
export const randomGap = (text: string, language: string, rng: () => number = Math.random): DrawnGap["gap"] | null =>
  pickGap(gapsByWord(text, language), rng)?.gap ?? null;
