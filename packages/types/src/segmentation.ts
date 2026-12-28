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
import { LEARNING_SETTINGS, type MaskKind } from "./learning.js";
import { plainLetter, spellingOf } from "./spelling.js";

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
    const size = long.find(({ l, size }) => plainLetter(g.slice(i, i + size).join("")) === l)?.size;
    if (size) return { start: i, end: i + size };
    return LETTER.test(g[i] ?? "") ? { start: i, end: i + 1 } : null;
  };
}

interface Word extends WordRun {
  letters: Letter[];
  /** It holds a digit: numbers are not language. */
  digit: boolean;
  /** It starts with a capital that its place does not explain: most often a name, which nobody can work out. */
  name: boolean;
}

const CAPITAL = /^[\p{Lu}\p{Lt}]/u;
const LOWERCASE = /\p{Ll}/u;
/** Between two words: the second one starts a sentence, or what is quoted after a colon. */
const SENTENCE_START = /[.!?…:։\n]/;

/** Marks the names. Nothing is said of a text all in capitals, nor of a language that gives every noun one. */
function markNames(g: readonly string[], words: Word[], language: string): Word[] {
  if (spellingOf(language).capitalNouns || !LOWERCASE.test(g.join(""))) return words;
  const capital = (w: Word) => w.letters.length > 0 && CAPITAL.test(g[w.letters[0]!.start]!);
  words.forEach((w, i) => {
    const last = words[i - 1];
    if (!last || !capital(w)) return;
    const between = g.slice(last.end, w.start).join("");
    // "M. Dupont", "J. R. Tolkien": the full stop of a short form ends no sentence.
    const shortened = between.startsWith(".") && capital(last) && last.letters.length <= 3;
    w.name = shortened || !SENTENCE_START.test(between);
  });
  return words;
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
    if (word?.spaced !== spaced) out.push((word = { start: i, end: i, spaced, letters: [], digit: false, name: false }));
    if (letter) word.letters.push(letter);
    word.digit ||= digit;
    i = word.end = letter?.end ?? i + 1;
  }
  return markNames(g, out, language);
}

/** The runs of letters (and digits) of the text, each marked spaced or not. */
export const wordRuns = (text: string, language: string): WordRun[] =>
  wordsOf(graphemes(text), language).map(({ start, end, spaced }) => ({ start, end, spaced }));

export type GapCheck =
  /** `hidden` of the word's `letters` are in the gap. `name`: the word looks like a name (`markNames`). */
  | { ok: true; kind: MaskKind; answers: string[]; run: WordRun; hidden: number; letters: number; name: boolean }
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
  const { letters, digit, name, ...run } = found;
  const hidden = g.slice(start, end).join("");
  if (!run.spaced) {
    if (end - start !== 1) return { ok: false, reason: "a script written without spaces hides one character" };
    if (DIGIT.test(hidden)) return { ok: false, reason: "digits are never hidden" };
    return { ok: true, kind: "letter", answers: [hidden], run, hidden: 1, letters: 1, name };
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
  return { ok: true, kind, answers: kind === "word-minus-first" ? [hidden, word] : [hidden], run, hidden: count, letters: letters.length, name };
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
  /** The word looks like a name. */
  name: boolean;
}

/** Every gap the rules allow in a text, word by word. In a run without spaces, each character stands for a word. */
export function gapsByWord(text: string, language: string): DrawnGap[][] {
  const out: DrawnGap[][] = [];
  for (const { spaced, digit, name, letters: word } of wordsOf(graphemes(text), language)) {
    if (!spaced) {
      for (const { start, end } of word) out.push([{ gap: { kind: "letter", start, end }, hidden: 1, letters: 1, name }]);
      continue;
    }
    if (word.length < 2 || digit) continue;
    const gaps: DrawnGap[] = [];
    for (let hidden = 1; hidden < word.length; hidden++) {
      for (let first = 0; first + hidden <= word.length; first++) {
        gaps.push({ gap: { kind: gapKind(word, first, hidden), start: word[first]!.start, end: word[first + hidden - 1]!.end }, hidden, letters: word.length, name });
      }
    }
    out.push(gaps);
  }
  return out;
}

/** The gap of the welcome (ADR-0052): the last letters of the first word, two of them when it has five or more. Null: no word can hold a gap. */
export function firstGap(text: string, language: string): DrawnGap["gap"] | null {
  const word = gapsByWord(text, language)[0];
  if (!word) return null;
  const hidden = word[0]!.letters >= 5 ? 2 : 1;
  return word.filter((g) => g.hidden === hidden).at(-1)!.gap;
}

/**
 * One of these gaps, by three separate draws: the word, how many of its letters are hidden, and where. Each leans with `lean`, from
 * 0 to 1 (`leanOf`): half of the time any choice may come, all alike; the other half gives the hardest one (the longest word, all
 * letters but one, the beginning) with the chance `lean`, and otherwise the easiest (the shortest word, one letter, the end). So no
 * choice is ever certain, and none is ever excluded, but for the first rounds: `ease`, from 0 to 1, gives the easiest that much more
 * often, and always at 1. `lean` null: no leaning at all. A word that looks like a name is `nameWeight` times
 * as likely as another in the first half, and comes in the second only when there is no other.
 */
export function pickGap(words: readonly (readonly DrawnGap[])[], rng: () => number = Math.random, lean: number | null = null, ease = 0): DrawnGap | null {
  const able = words.filter((w) => w.length > 0);
  if (!able.length) return null;
  const weighted = <T>(xs: readonly T[], weight: (x: T) => number): T => {
    let at = rng() * xs.reduce((sum, x) => sum + weight(x), 0);
    return xs.find((x) => (at -= weight(x)) < 0) ?? xs.at(-1)!;
  };
  /** `hardness`: what the leaning looks at, the hardest highest. `weight`: when it does not lean; 0 to 1. */
  const draw = <T>(xs: readonly T[], hardness: (x: T) => number, weight: (x: T) => number = () => 1): T => {
    if (lean === null || rng() >= LEARNING_SETTINGS.leanShare + (1 - LEARNING_SETTINGS.leanShare) * ease) return weighted(xs, weight);
    const usual = xs.filter((x) => weight(x) === 1);
    const among = usual.length ? usual : xs;
    const wanted = rng() < lean * (1 - ease) ? Math.max(...among.map(hardness)) : Math.min(...among.map(hardness));
    return weighted(among.filter((x) => hardness(x) === wanted), () => 1);
  };
  const word = draw(able, (w) => w[0]!.letters, (w) => (w[0]!.name ? LEARNING_SETTINGS.nameWeight : 1));
  const hidden = draw([...new Set(word.map((d) => d.hidden))], (n) => n);
  return draw(word.filter((d) => d.hidden === hidden), (d) => -d.gap.start);
}

/** One random gap of a text, whatever its difficulty. Null when the text holds nothing maskable. */
export const randomGap = (text: string, language: string, rng: () => number = Math.random): DrawnGap["gap"] | null =>
  pickGap(gapsByWord(text, language), rng)?.gap ?? null;
