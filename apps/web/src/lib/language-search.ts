// Finding a language by its name in any language, or by its code (translation plan §4). The
// app's own names are searched (language-names.ts), with others in nine languages (language-more-names.ts)
// and those the browser has. A name in itself, in the reader's
// languages or in English is found at once; the browser's other languages are read only when those give nothing.

import { isContributionLanguage, normalizeLanguageTag } from "@leksis/types";
import i18n from "i18next";
import { languageName, loadLanguageNames, translatedName } from "./language-names";
import { KNOWN_LANGUAGES } from "./language-list";

export interface FoundLanguage {
  tag: string;
  /** The name the query matched; null when it was the code. */
  match: string | null;
}

/** Without accents, case or punctuation: "bretón", "Breton" and "BRETON" are one. */
export const fold = (s: string): string =>
  s.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** 0: the whole name; 1: its beginning; 2: the beginning of one of its words; null: no match. */
function rank(name: string, q: string): number | null {
  const n = fold(name);
  if (n === q) return 0;
  if (n.startsWith(q)) return 1;
  return n.includes(` ${q}`) ? 2 : null;
}

const readers = new Map<string, Intl.DisplayNames | null>();
/** A language's name in `locale`, when this browser has one: to search, never to show. */
function nameIn(locale: string, tag: string): string | undefined {
  let reader = readers.get(locale);
  if (reader === undefined) {
    reader = Intl.DisplayNames.supportedLocalesOf([locale]).length ? new Intl.DisplayNames([locale], { type: "language", fallback: "none" }) : null;
    readers.set(locale, reader);
  }
  try {
    return reader?.of(tag);
  } catch {
    return undefined;
  }
}

/**
 * The languages a typed text may mean, the best first. `corpus`: those the corpus has, which come
 * before others that match as well.
 */
export async function findLanguages(query: string, corpus: readonly string[], limit = 8): Promise<FoundLanguage[]> {
  const q = fold(query);
  if (!q) return [];
  const present = new Set(corpus);
  const tags = [...new Set([...corpus, ...KNOWN_LANGUAGES.keys()])];
  const best = new Map<string, FoundLanguage & { score: number }>();
  const note = (tag: string, name: string | undefined, penalty: number) => {
    const r = name ? rank(name, q) : null;
    if (r === null) return;
    const score = r * 10 + penalty;
    const before = best.get(tag);
    if (!before || score < before.score) best.set(tag, { tag, match: name!, score });
  };

  const typed = normalizeLanguageTag(query);
  if (isContributionLanguage(typed) && tags.includes(typed)) best.set(typed, { tag: typed, match: null, score: -1 });

  const near = [...new Set([i18n.language || "en", ...navigator.languages.map((l) => l.split("-")[0]!), "en"])];
  // Not reached: the browser's own names still do.
  await loadLanguageNames();
  const more = await import("./language-more-names").then((m) => m.MORE_NAMES, () => null);
  for (const tag of tags) {
    note(tag, languageName(tag), 0);
    note(tag, KNOWN_LANGUAGES.get(tag), 0);
    note(tag, translatedName(tag), 1);
    note(tag, translatedName(tag, "en"), 1);
    for (const name of more?.get(tag) ?? []) note(tag, name, 1);
    for (const locale of near) note(tag, nameIn(locale, tag), 1);
  }
  if (q.length > 2 && ![...best.values()].some((b) => b.score < 20)) {
    const others = Intl.DisplayNames.supportedLocalesOf([...KNOWN_LANGUAGES.keys()]).filter((l) => !near.includes(l));
    for (const [i, locale] of others.entries()) {
      // Reading a language's names takes a few milliseconds: typing stays smooth.
      if (i % 4 === 3) await new Promise((r) => setTimeout(r));
      for (const tag of tags) note(tag, nameIn(locale, tag), 2);
    }
  }
  // A code nobody has a name for: it can still be added.
  if (!best.size && isContributionLanguage(typed)) return [{ tag: typed, match: null }];
  return [...best.values()]
    .sort((a, b) => a.score - b.score || Number(present.has(b.tag)) - Number(present.has(a.tag)) || a.tag.length - b.tag.length || a.tag.localeCompare(b.tag))
    .slice(0, limit)
    .map(({ tag, match }) => ({ tag, match }));
}

const RTL_SCRIPTS = new Set(["Arab", "Hebr", "Thaa", "Syrc", "Nkoo", "Adlm", "Rohg", "Samr", "Mand"]);
/** Which way a language is written, before anything is typed in it. */
export function textDirection(tag: string): "ltr" | "rtl" {
  try {
    return RTL_SCRIPTS.has(new Intl.Locale(tag).maximize().script ?? "") ? "rtl" : "ltr";
  } catch {
    return "ltr";
  }
}
