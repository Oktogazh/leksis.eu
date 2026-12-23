// Where a gap may go (docs "How a gap is made", decided 2026-12-21, cuts of our own since 2026-12-23).
// Shared by the browser, which proposes gaps, and the API, which checks them, so both apply one rule.
//
// A word is cut at everything that is not a letter: spaces, punctuation, apostrophes. The one
// apostrophe that stays is that of a letter written with several characters (Breton c'h, spelling.ts).
// Digits stay with the letters they touch, only so that such a word is never masked.
//
// Where a script writes no space between its words (Japanese, Chinese, Thai…), no word boundary can
// be read off the text: there a gap hides exactly one character. Those scripts are listed below.
//
// Nothing here asks the platform where to cut (`Intl.Segmenter`): its answer changes with the browser.

import { graphemes } from "./graphemes.js";
import type { MaskKind } from "./learning.js";
import { spellingOf } from "./spelling.js";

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

/**
 * A letter and its marks. A spacing mark may stand alone: some Burmese vowels are characters of their own.
 * Unicode counts ʼ (U+02BC) and ʻ (U+02BB) as letters; here they are apostrophes like the others.
 */
const LETTER = /^(?![\u02BB\u02BC])[\p{L}\p{Mc}][\p{L}\p{M}\u200C\u200D]*$/u;
const DIGIT = /\p{N}/u;
const APOSTROPHES = /[’‘ʻʼ]/g;

/**
 * A first letter of the scripts written without spaces between words: the East Asian ones, and those Unicode's
 * line breaking sets apart (class SA, Javanese, Balinese). The signs listed are shared by Japanese and Chinese.
 */
const UNSPACED = new RegExp(
  `^[${["Han", "Hiragana", "Katakana", "Bopomofo", "Thai", "Lao", "Khmer", "Myanmar", "Tai_Le", "New_Tai_Lue", "Tai_Tham", "Tai_Viet", "Ahom", "Javanese", "Balinese"].map((s) => `\\p{Script=${s}}`).join("")}\\u3006\\u3031-\\u3035\\u30FC\\uFF70]`,
  "u",
);

/** A letter of a word, as grapheme indices [start, end). */
interface Letter {
  start: number;
  end: number;
}

/** The letter that starts at `i`: one its language writes with several characters (the longest first), or one grapheme. Null when it is no letter. */
function letterReader(g: readonly string[], language: string): (i: number) => Letter | null {
  const long = (spellingOf(language).letters ?? []).map((l) => ({ l, size: graphemes(l).length })).sort((a, b) => b.size - a.size);
  return (i) => {
    const size = long.find(({ l, size }) => g.slice(i, i + size).join("").replace(APOSTROPHES, "'").toLowerCase() === l)?.size;
    if (size) return { start: i, end: i + size };
    return LETTER.test(g[i] ?? "") ? { start: i, end: i + 1 } : null;
  };
}

interface Word extends WordRun {
  letters: Letter[];
  /** It holds a digit: numbers are not language. */
  digit: boolean;
}

/** The words of a text, cut at everything that is neither a letter nor a digit, and where a script with spaces meets one without. */
function wordsOf(g: readonly string[], language: string): Word[] {
  const letterAt = letterReader(g, language);
  const out: Word[] = [];
  for (let i = 0; i < g.length; ) {
    const letter = letterAt(i);
    const digit = !letter && DIGIT.test(g[i]!);
    if (!letter && !digit) {
      i++;
      continue;
    }
    const last = out.at(-1);
    let word = last?.end === i ? last : undefined;
    // A digit goes with what it touches; digits alone become what follows them.
    const spaced = letter ? !UNSPACED.test(g[i]!) : (word?.spaced ?? true);
    if (word && !word.letters.length) word.spaced = spaced;
    if (word?.spaced !== spaced) out.push((word = { start: i, end: i, spaced, letters: [], digit: false }));
    if (letter) word.letters.push(letter);
    word.digit ||= digit;
    i = word.end = letter?.end ?? i + 1;
  }
  return out;
}

/** The runs of letters (and digits) of the text, each marked spaced or not. */
export const wordRuns = (text: string, language: string): WordRun[] =>
  wordsOf(graphemes(text), language).map(({ start, end, spaced }) => ({ start, end, spaced }));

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
  const found = wordsOf(g, language).find((r) => r.start <= start && end <= r.end);
  if (!found) return { ok: false, reason: "range is not inside one word" };
  const { letters, digit, ...run } = found;
  const hidden = g.slice(start, end).join("");
  if (!run.spaced) {
    if (end - start !== 1) return { ok: false, reason: "a script written without spaces hides one character" };
    if (DIGIT.test(hidden)) return { ok: false, reason: "digits are never hidden" };
    return { ok: true, kind: "letter", answers: [hidden], run, hidden: 1, letters: 1 };
  }
  if (digit) return { ok: false, reason: "a word holding a digit is never masked" };
  if (letters.length < 2) return { ok: false, reason: "word too short to mask" };
  const first = letters.findIndex((l) => l.start === start);
  const last = letters.findIndex((l) => l.end === end);
  if (first < 0 || last < 0) return { ok: false, reason: "a gap hides whole letters" };
  const count = last - first + 1;
  if (count >= letters.length) return { ok: false, reason: "at least one letter of the word stays visible" };
  const kind = gapKind(letters, first, count);
  const word = g.slice(run.start, run.end).join("");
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
  const out: DrawnGap[][] = [];
  for (const { spaced, digit, letters: word } of wordsOf(graphemes(text), language)) {
    if (!spaced) {
      for (const { start, end } of word) out.push([{ gap: { kind: "letter", start, end }, hidden: 1, letters: 1 }]);
      continue;
    }
    if (word.length < 2 || digit) continue;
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

/**
 * One of these gaps: a random word, then a random number of hidden letters, then a random place.
 * `longer`: how much longer words are preferred. 0, all alike; 1, twice the letters, twice the chance;
 * 2, four times.
 */
export function pickGap(words: readonly (readonly DrawnGap[])[], rng: () => number = Math.random, longer = 0): DrawnGap | null {
  const one = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;
  const able = words.filter((w) => w.length > 0);
  if (!able.length) return null;
  const weights = able.map((w) => w[0]!.letters ** longer);
  let at = rng() * weights.reduce((a, b) => a + b, 0);
  const word = able[weights.findIndex((w) => (at -= w) < 0)] ?? able.at(-1)!;
  const hidden = one([...new Set(word.map((d) => d.hidden))]);
  return one(word.filter((d) => d.hidden === hidden));
}

/** One random gap of a text, whatever its difficulty. Null when the text holds nothing maskable. */
export const randomGap = (text: string, language: string, rng: () => number = Math.random): DrawnGap["gap"] | null =>
  pickGap(gapsByWord(text, language), rng)?.gap ?? null;
