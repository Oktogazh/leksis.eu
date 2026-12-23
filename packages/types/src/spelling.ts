// What a language's spelling says that no text shows, for the letters of the exercises
// (segmentation.ts). Data only: a language absent from it follows the general rule, and adding one
// changes no code. To move to the language records once they can hold it.

export interface Spelling {
  /**
   * The letters of the alphabet written with several characters, in lowercase, with a straight
   * apostrophe. The apostrophe of such a letter is the only one that does not cut a word.
   */
  letters?: readonly string[];
}

/** By language tag, or its first part. Uzbek: the two letters its alphabet writes with an apostrophe, to be checked by a speaker. */
export const SPELLINGS: Readonly<Record<string, Spelling>> = {
  br: { letters: ["ch", "c'h"] },
  uz: { letters: ["o'", "g'"] },
};

export const spellingOf = (language: string): Spelling =>
  SPELLINGS[language.toLowerCase()] ?? SPELLINGS[language.toLowerCase().split("-")[0]!] ?? {};
