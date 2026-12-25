// What a language's spelling says that no text shows, for the letters of the exercises
// (segmentation.ts). A language says it on its record (`spelling`, ADR-0037); the list below is for
// those whose record does not yet.

import { graphemes } from "./graphemes.js";

export interface Spelling {
  /**
   * The letters of the alphabet written with several characters, in lowercase. The apostrophe of such
   * a letter is the only one that does not cut a word; however it is written, it is the same one.
   */
  letters?: readonly string[];
  /** Every noun takes a capital, so a capital says nothing about names. */
  capitalNouns?: boolean;
}

/** What the lexicon allows; the characters of one letter, and its bytes of UTF-8. */
export const SPELLING_LIMITS = { letters: 64, characters: 8, bytes: 80 } as const;

const APOSTROPHES = /[’‘ʻʼ]/g;
/** A letter as it is compared: in lowercase, with a straight apostrophe. */
export const plainLetter = (text: string): string => text.replace(APOSTROPHES, "'").toLowerCase();

const WRITTEN = /^['\p{L}\p{M}\u200C\u200D]+$/u;
export type LetterProblem = "single" | "sign" | "long";

/** Why this cannot be a letter written with several characters; null when it can. */
export function letterProblem(text: string): LetterProblem | null {
  const plain = plainLetter(text);
  if (!WRITTEN.test(plain) || !/\p{L}/u.test(plain)) return "sign";
  const size = graphemes(plain).length;
  if (size < 2) return "single";
  return size > SPELLING_LIMITS.characters || new TextEncoder().encode(text).length > SPELLING_LIMITS.bytes ? "long" : null;
}

/** Whether a record's `spelling` can be followed as it is. Absent is not asked here. */
export function isValidSpelling(value: unknown): value is Spelling {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const { letters, capitalNouns } = value as Record<string, unknown>;
  if (capitalNouns !== undefined && typeof capitalNouns !== "boolean") return false;
  if (letters === undefined) return true;
  if (!Array.isArray(letters) || letters.length > SPELLING_LIMITS.letters) return false;
  if (!letters.every((l): l is string => typeof l === "string" && letterProblem(l) === null)) return false;
  return new Set(letters.map(plainLetter)).size === letters.length;
}

/** By language tag, or its first part. Uzbek: the two letters its alphabet writes with an apostrophe, to be checked by a speaker. */
export const SPELLINGS: Readonly<Record<string, Spelling>> = {
  br: { letters: ["ch", "c'h"] },
  bar: { capitalNouns: true },
  de: { capitalNouns: true },
  gsw: { capitalNouns: true },
  lb: { capitalNouns: true },
  nds: { capitalNouns: true },
  uz: { letters: ["o'", "g'"] },
};

/**
 * What the current records say, by tag: the API reads them from its index, a browser gets that of a
 * sentence with it, so that both cut it alike.
 */
const declared = new Map<string, Spelling>();

/** From now on, follow this for the language; null: its record says nothing. */
export function declareSpelling(language: string, spelling: Spelling | null): void {
  const tag = language.toLowerCase();
  if (spelling) declared.set(tag, { ...spelling, letters: (spelling.letters ?? []).map(plainLetter) });
  else declared.delete(tag);
}

/** The language's own, then that of its first part ("br" for "br-gw"); a record's before the list above. */
export function spellingOf(language: string): Spelling {
  const tag = language.toLowerCase();
  for (const t of [tag, tag.split("-")[0]!]) {
    const found = declared.get(t) ?? (Object.hasOwn(SPELLINGS, t) ? SPELLINGS[t] : undefined);
    if (found) return found;
  }
  return {};
}
