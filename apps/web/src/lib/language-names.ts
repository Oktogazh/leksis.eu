import { useSyncExternalStore } from "react";
import i18n from "i18next";
import { normalizeLanguageTag, type LanguageView } from "@leksis/types";

/*
 * How a language is named in the app: **in itself**, everywhere (Christmas plan, 2026-12-22).
 *
 *  1. the endonym on the language's own record, as `GET /languages` serves it;
 *  2. otherwise the browser's name for the language, in that language;
 *  3. otherwise, the browser having no data in that language, its name in the interface
 *     language, and at last the tag. A record on the dictionary is what fixes these.
 *
 * The endonyms are kept in localStorage, so names are right at the first paint and offline.
 * `fetchLanguages` refreshes them whenever any page asks for the list.
 */

const STORAGE_KEY = "leksis.languageNames.v1";

type Endonyms = Readonly<Record<string, string>>;

function restore(): Endonyms {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (typeof value !== "object" || value === null || Array.isArray(value)) return {};
    return Object.fromEntries(
      Object.entries(value).filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== ""),
    );
  } catch {
    return {};
  }
}

let endonyms: Endonyms = restore();
const listeners = new Set<() => void>();

/** The API serves the bare tag as the endonym of a language nobody has named. */
function declared(language: LanguageView): string | null {
  const name = language.endonym?.trim();
  return name && name.toLowerCase() !== language.tag.toLowerCase() ? name : null;
}

/** Keep the endonyms of a fresh, complete language list: a language gone from it is forgotten. */
export function rememberEndonyms(languages: LanguageView[]): void {
  const next: Record<string, string> = {};
  for (const l of languages) {
    const name = declared(l);
    if (name !== null) next[l.tag] = name;
  }
  const serialized = JSON.stringify(next);
  if (serialized === JSON.stringify(endonyms)) return;
  endonyms = next;
  try {
    localStorage.setItem(STORAGE_KEY, serialized);
  } catch {
    // Storage full or refused: the names still hold for this visit.
  }
  listeners.forEach((notify) => notify());
}

/**
 * CLDR writes names as they stand inside a sentence ("français"); here they stand alone. Left as
 * they are: names with a capital further in ("isiZulu"), and Georgian, whose capitals are a style.
 */
function standalone(name: string, tag: string): string {
  if (!/^\p{Ll}[^\p{Lu}]*$/u.test(name) || /^\p{Script=Georgian}/u.test(name)) return name;
  const first = String.fromCodePoint(name.codePointAt(0)!);
  return first.toLocaleUpperCase(tag) + name.slice(first.length);
}

const browserNames = new Map<string, string>();

function browserName(tag: string): string {
  const locale = i18n.language || "en";
  const key = `${locale} ${tag}`;
  let name = browserNames.get(key);
  if (name === undefined) {
    try {
      // Without data for `tag`, Intl silently answers in the browser's default language.
      const itself = Intl.DisplayNames.supportedLocalesOf([tag]).length
        ? new Intl.DisplayNames([tag], { type: "language", fallback: "none" }).of(tag)
        : undefined;
      name = itself
        ? standalone(itself, tag)
        : (new Intl.DisplayNames([locale], { type: "language", fallback: "none" }).of(tag) ?? tag);
    } catch {
      name = tag;
    }
    browserNames.set(key, name);
  }
  return name;
}

/** A language's name in itself. In a component, prefer `useLanguageName`, which follows updates. */
export function languageName(tag: string): string {
  return endonyms[normalizeLanguageTag(tag)] ?? browserName(tag);
}

/** The same, from a language row already in hand (fresher than the kept list). */
export function endonym(language: LanguageView): string {
  return declared(language) ?? browserName(language.tag);
}

/** The same, looking the tag up in a list already in hand. */
export function endonymIn(languages: LanguageView[], tag: string): string {
  const known = languages.find((l) => l.tag === tag);
  return known !== undefined ? endonym(known) : languageName(tag);
}

/** What a typed filter may match: the name in itself, the name in the interface language, the tag. */
export function languageMatches(tag: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (tag.toLowerCase().includes(q) || languageName(tag).toLowerCase().includes(q)) return true;
  try {
    const translated = new Intl.DisplayNames([i18n.language || "en"], { type: "language" }).of(tag);
    return translated?.toLowerCase().includes(q) ?? false;
  } catch {
    return false;
  }
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** `languageName` for a component: a new function, hence a new render, when the names change. */
export function useLanguageName(): (tag: string) => string {
  const current = useSyncExternalStore(subscribe, () => endonyms);
  return namers(current);
}

let namer: { of: Endonyms; name: (tag: string) => string } | null = null;

function namers(of: Endonyms): (tag: string) => string {
  if (namer?.of !== of) namer = { of, name: (tag) => languageName(tag) };
  return namer.name;
}
