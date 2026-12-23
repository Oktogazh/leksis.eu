import { useSyncExternalStore } from "react";
import i18n from "i18next";
import { normalizeLanguageTag, type LanguageView } from "@leksis/types";
import { KNOWN_LANGUAGES, VARIANT_NAMES } from "./language-list";
import english from "./language-names-en";

/*
 * How a language is named in the app: **in itself**, everywhere (Christmas plan, 2026-12-22).
 *
 *  1. the endonym on the language's own record, as `GET /languages` serves it;
 *  2. otherwise its name in itself, from language-list.ts;
 *  3. otherwise its name in the interface language, else in English (language-names-*.ts), and at
 *     last the tag. A record on the dictionary is what fixes these.
 *
 * Never the browser's own names: Chrome has none for three languages in four of our list, and each
 * browser has others. Names are for display only: no tag is ever changed by them.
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
/** Replaced whenever a name may have changed: what `useLanguageName` watches. */
let current = {};
function changed(): void {
  current = {};
  listeners.forEach((notify) => notify());
}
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
  changed();
}

/**
 * CLDR writes names as they stand inside a sentence ("français"); here they stand alone. Left as
 * they are: names with a capital further in ("isiZulu"), and Georgian, whose capitals are a style.
 */
function standalone(name: string, tag: string): string {
  if (!/^\p{Ll}[^\p{Lu}]*$/u.test(name) || /^\p{Script=Georgian}/u.test(name)) return name;
  return capital(name, tag);
}

function capital(name: string, locale: string): string {
  const first = String.fromCodePoint(name.codePointAt(0)!);
  return first.toLocaleUpperCase(locale) + name.slice(first.length);
}

type Table = ReadonlyMap<string, string>;
const parse = (table: string): Table =>
  new Map(table.split("|").map((e) => e.trim().split(":")).filter((e): e is [string, string] => e.length === 2));

const ENGLISH = parse(english);
const tables = new Map<string, Table>([["en", ENGLISH]]);
/** The interface's languages with a table of their own, downloaded when first needed. */
const LOADERS: Record<string, () => Promise<{ default: string }>> = {
  fr: () => import("./language-names-fr"),
};
const loading = new Map<string, Promise<void>>();

const primary = (tag: string): string => tag.toLowerCase().split("-")[0]!;

/** Have the names in `locale` at hand. Without a table for it, or without a connection, English serves. */
export function loadLanguageNames(locale: string = i18n.language || "en"): Promise<void> {
  const key = primary(locale);
  const load = LOADERS[key];
  if (tables.has(key) || !load) return Promise.resolve();
  let work = loading.get(key);
  if (!work) {
    work = load().then(
      (m) => {
        tables.set(key, parse(m.default));
        changed();
      },
      // Tried again the next time a name is asked for.
      () => void loading.delete(key),
    );
    loading.set(key, work);
  }
  return work;
}

/** `latn` → "Latn", `br` → "BR": the rest of a tag nobody has named, after the name of its language. */
const subtags = (tag: string): string =>
  tag.split("-").slice(1).map((s) => (s.length === 2 ? s.toUpperCase() : s.length === 4 ? s[0]!.toUpperCase() + s.slice(1) : s)).join("-");

/** A language's name in `locale`, else in English; undefined when it has none. */
export function translatedName(tag: string, locale: string = i18n.language || "en"): string | undefined {
  void loadLanguageNames(locale);
  const t = normalizeLanguageTag(tag);
  const find = (x: string) => tables.get(primary(locale))?.get(x) ?? ENGLISH.get(x);
  const whole = find(t);
  if (whole !== undefined || !t.includes("-")) return whole;
  const language = find(primary(t));
  return language && `${language} (${subtags(t)})`;
}

/** The name of a language without a record: in itself, else in the interface language. */
function listedName(tag: string): string {
  const t = normalizeLanguageTag(tag);
  const itself = KNOWN_LANGUAGES.get(t) || VARIANT_NAMES.get(t);
  if (itself) return standalone(itself, t);
  const locale = i18n.language || "en";
  // "Português (BR)", but the variants our tables name are named whole.
  const parent = t.includes("-") && !ENGLISH.has(t) ? KNOWN_LANGUAGES.get(primary(t)) : undefined;
  if (parent) return `${standalone(parent, primary(t))} (${subtags(t)})`;
  const translated = translatedName(t, locale);
  return translated ? capital(translated, locale) : tag;
}

/** A language's name in itself. In a component, prefer `useLanguageName`, which follows updates. */
export function languageName(tag: string): string {
  return endonyms[normalizeLanguageTag(tag)] ?? listedName(tag);
}

/** The same, from a language row already in hand (fresher than the kept list). */
export function endonym(language: LanguageView): string {
  return declared(language) ?? listedName(language.tag);
}

/** The same, looking the tag up in a list already in hand. */
export function endonymIn(languages: LanguageView[], tag: string): string {
  const known = languages.find((l) => l.tag === tag);
  return known !== undefined ? endonym(known) : languageName(tag);
}

function subscribe(notify: () => void): () => void {
  listeners.add(notify);
  return () => listeners.delete(notify);
}

/** `languageName` for a component: a new function, hence a new render, when the names change. */
export function useLanguageName(): (tag: string) => string {
  return namers(useSyncExternalStore(subscribe, () => current));
}

let namer: { of: object; name: (tag: string) => string } | null = null;

function namers(of: object): (tag: string) => string {
  if (namer?.of !== of) namer = { of, name: (tag) => languageName(tag) };
  return namer.name;
}
