// The letters of a language while they are edited: a text, with a space between two letters
// (packages/types/src/spelling.ts).

import { isValidSpelling, letterProblem, plainLetter, SPELLING_LIMITS, spellingOf, type LetterProblem, type Spelling } from "@leksis/types";

export interface SpellingDraft {
  text: string;
  capitalNouns: boolean;
  /** As the record has it, with what this form does not know of it. */
  from?: Spelling;
}

/** What the record says or, when it says nothing that can be followed, what Leksis follows for the language today. */
export function spellingDraft(value: unknown, language: string): SpellingDraft {
  const from = isValidSpelling(value) ? value : undefined;
  const now = from ?? spellingOf(language);
  return { text: (now.letters ?? []).join(" "), capitalNouns: now.capitalNouns ?? false, ...(from && { from }) };
}

const written = (text: string): string[] => text.split(/\s+/).filter(Boolean);

export function spellingFrom({ text, capitalNouns, from }: SpellingDraft): Spelling {
  const { letters: _letters, capitalNouns: _capitalNouns, ...rest } = from ?? {};
  void _letters;
  void _capitalNouns;
  const letters = written(text).map((l) => l.toLowerCase());
  return { ...rest, ...(letters.length > 0 && { letters }), ...(capitalNouns && { capitalNouns }) };
}

export type SpellingProblem = { problem: LetterProblem; letter: string } | { problem: "twice"; letter: string } | { problem: "tooMany"; n: number; max: number };

/** What the lexicon would refuse, letter by letter. */
export function spellingProblems({ text }: SpellingDraft): SpellingProblem[] {
  const letters = written(text);
  const seen = new Set<string>();
  const problems: SpellingProblem[] = [];
  for (const letter of letters) {
    const problem = letterProblem(letter);
    if (problem) problems.push({ problem, letter });
    else if (seen.has(plainLetter(letter))) problems.push({ problem: "twice", letter });
    seen.add(plainLetter(letter));
  }
  if (letters.length > SPELLING_LIMITS.letters) problems.push({ problem: "tooMany", n: letters.length, max: SPELLING_LIMITS.letters });
  return problems;
}
