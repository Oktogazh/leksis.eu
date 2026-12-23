import { isValidLanguageTag, normalizeLanguageTag } from "@leksis/types";

/** What the languages of a hint are chosen from. */
export interface HintSources {
  /** The language studied: never a hint. */
  study: string | null;
  /** Chosen by hand: a tag, "" for no hint, null when nothing was chosen. */
  chosen: string | null;
  /** Inside a course, the language its lessons are written in. */
  lessons?: string | null;
  /** The language of the interface. */
  shown: string;
  /** The languages the person says they know. */
  known: readonly string[];
  browser: readonly string[];
}

/**
 * The languages to give a hint in, the first wanted most; empty for no hint. The server takes the
 * first the sentence is translated into, and any other when it is in none of them.
 */
export function hintLanguages({ study, chosen, lessons, shown, known, browser }: HintSources): string[] {
  if (chosen === "") return [];
  const wanted = [chosen, lessons, shown, ...known, ...browser].flatMap((tag) => {
    const full = normalizeLanguageTag(tag ?? "");
    // A corpus may only have "pt" for a browser in "pt-BR".
    return isValidLanguageTag(full) ? [full, full.split("-")[0]!] : [];
  });
  return [...new Set(wanted)].filter((tag) => tag !== study).slice(0, 20);
}
