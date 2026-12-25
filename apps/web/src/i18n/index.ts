import i18n, { type FormatterModule } from "i18next";
import { initReactI18next } from "react-i18next";
import {
  INTERFACE_CHOSEN_FROM,
  INTERFACE_SOURCE,
  isValidLanguageTag,
  normalizeLanguageTag,
  interfaceTextProblem,
  usableTexts,
  type InterfaceLanguage,
  type InterfaceResponse,
} from "@leksis/types";
import { readLocalPrefs } from "../lib/local-prefs";
import en from "./locales/en.json";

/*
 * The languages of the interface.
 *
 * English is bundled: it shows at once, offline included, and stands in for any missing text. The
 * others are read from the interface corpus (GET /interface/:tag), so a correction shows without a
 * release, and the last one used is kept in the browser: it is there at the first paint and offline.
 * What people corrected in the English comes with any of them, and is kept too.
 *
 * Which one shows: the language this person stated (their profile's, or their choice in the header),
 * otherwise the first of the browser's languages that is complete enough.
 */

const LANGUAGE_STORAGE_KEY = "leksis.lang";
const TEXTS_STORAGE_KEY = "leksis.interface.v1";
/** How long a first visit waits for its texts before showing English. */
const PATIENCE_MS = 1500;

type Texts = Record<string, string>;
interface Tree {
  [key: string]: string | Tree;
}

function flatten(tree: Tree, prefix = "", out: Texts = {}): Texts {
  for (const [key, value] of Object.entries(tree)) {
    if (typeof value === "string") out[prefix + key] = value;
    else flatten(value, `${prefix}${key}.`, out);
  }
  return out;
}

function nest(texts: Texts): Tree {
  const root: Tree = {};
  for (const [path, text] of Object.entries(texts)) {
    const keys = path.split(".");
    let at = root;
    for (const key of keys.slice(0, -1)) at = (at[key] ??= {}) as Tree;
    at[keys[keys.length - 1]!] = text;
  }
  return root;
}

/** i18n key → English text: what a translation of the interface is checked against. */
export const english: Readonly<Texts> = flatten(en);

/** Counts follow the language: 1,250 or 1 250. The other values are written as they are. */
const counts: FormatterModule = {
  type: "formatter",
  init: () => undefined,
  add: () => undefined,
  addCached: () => undefined,
  format: (value: unknown, _format, lng, options) =>
    typeof value === "number" && options?.interpolationkey === "count" ? value.toLocaleString(lng) : (value as string),
};

void i18n.use(counts).use(initReactI18next).init({
  resources: { en: { translation: en } },
  lng: INTERFACE_SOURCE,
  fallbackLng: INTERFACE_SOURCE,
  lowerCaseLng: true, // Leksis writes every tag in lowercase.
  interpolation: {
    escapeValue: false, // React already escapes
    alwaysFormat: true,
  },
  react: { bindI18nStore: "added" }, // Texts that arrive later show.
  returnNull: false,
});

// ---- what the browser keeps --------------------------------------------------------------------

interface Kept {
  languages: InterfaceLanguage[];
  /** The last language used besides English, and its texts as the API gave them. */
  tag: string | null;
  texts: Texts;
  /** What people corrected in the bundled English. */
  english: Texts;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const parseLanguages = (v: unknown): InterfaceLanguage[] =>
  (Array.isArray(v) ? v : []).filter(
    (l): l is InterfaceLanguage => isObject(l) && typeof l.tag === "string" && isValidLanguageTag(l.tag) && typeof l.completion === "number",
  );

const parseTexts = (v: unknown): Texts =>
  Object.fromEntries(Object.entries(isObject(v) ? v : {}).filter((e): e is [string, string] => typeof e[1] === "string"));

function restore(): Kept {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(TEXTS_STORAGE_KEY) ?? "null");
    if (isObject(v)) return { languages: parseLanguages(v.languages), tag: typeof v.tag === "string" ? v.tag : null, texts: parseTexts(v.texts), english: parseTexts(v.english) };
  } catch {
    // Storage refused, or half-written: as on a first visit.
  }
  return { languages: [], tag: null, texts: {}, english: {} };
}

let kept = restore();
/** False while a first visit waits for its texts: nothing in English shows until then. */
let ready = true;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

export function subscribeInterface(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export const interfaceReady = (): boolean => ready;
export const knownInterfaceLanguages = (): InterfaceLanguage[] => kept.languages;

function statedLanguage(): string | null {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Storage refused: nothing was stated.
  }
  const tag = normalizeLanguageTag(stored || readLocalPrefs()?.interfaceLanguage || "");
  return isValidLanguageTag(tag) ? tag : null;
}

function state(tag: string): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, tag);
  } catch {
    // The choice holds for this visit.
  }
}

// ---- loading and showing -----------------------------------------------------------------------

/** Ask the API for a language and keep the answer. Throws when it cannot be reached. */
async function load(tag: string): Promise<void> {
  const res = await fetch(`${api}/interface/${encodeURIComponent(tag)}`);
  if (!res.ok) throw new Error(`GET /interface failed: ${res.status}`);
  const body = (await res.json()) as Partial<InterfaceResponse>;
  const texts = parseTexts(body.texts);
  const before = JSON.stringify(kept);
  const next: Kept = { ...kept, languages: parseLanguages(body.languages), english: parseTexts(body.english) };
  if (Object.keys(texts).length) Object.assign(next, { tag, texts });
  const after = JSON.stringify(next);
  if (after === before) return;
  const changed = next.tag === tag && JSON.stringify(next.texts) !== JSON.stringify(kept.texts);
  const corrected = JSON.stringify(next.english) !== JSON.stringify(kept.english);
  kept = next;
  try {
    localStorage.setItem(TEXTS_STORAGE_KEY, after);
  } catch {
    // Storage full or refused: the texts hold for this visit.
  }
  if (corrected) installEnglish();
  if (changed && i18n.language === tag) install(tag);
  notify();
}

/** The bundled English, with what people corrected in it: whole, so that a correction withdrawn goes too. */
function installEnglish(): void {
  const usable = Object.entries(kept.english).filter(([key, text]) => text.trim() && english[key] !== undefined && !interfaceTextProblem(english, key, text, INTERFACE_SOURCE));
  i18n.addResourceBundle(INTERFACE_SOURCE, "translation", nest({ ...english, ...Object.fromEntries(usable) }), false, true);
}

function install(tag: string): void {
  i18n.addResourceBundle(tag, "translation", nest(usableTexts(english, kept.texts, tag)), false, true);
}

function show(tag: string): void {
  if (tag !== INTERFACE_SOURCE) install(tag);
  void i18n.changeLanguage(tag);
  document.documentElement.lang = tag;
  document.documentElement.dir = i18n.dir(tag);
}

let api = "/api";
const refresh = (tag: string) => void load(tag).catch(() => undefined);
let latest = 0;

/** Show a language, from the browser's copy if there is one. False when it could not be had. */
async function open(tag: string): Promise<boolean> {
  const id = ++latest;
  if (tag !== INTERFACE_SOURCE && kept.tag !== tag) {
    await load(tag).catch(() => undefined);
    // Another choice was made meanwhile.
    if (id !== latest) return true;
    if (kept.tag !== tag) return false;
  }
  show(tag);
  return true;
}

const primary = (tag: string) => tag.toLowerCase().split("-")[0]!;

/** The first of the browser's languages the interface is complete enough in; English otherwise. */
export function browserLanguage(wanted: readonly string[], languages: readonly InterfaceLanguage[]): string {
  const complete = languages.filter((l) => l.completion >= INTERFACE_CHOSEN_FROM).map((l) => l.tag);
  for (const tag of wanted) {
    if (primary(tag) === INTERFACE_SOURCE) break;
    const found = [tag.toLowerCase(), primary(tag)].find((t) => complete.includes(t));
    if (found) return found;
  }
  return INTERFACE_SOURCE;
}

/** Called once, before the first render. */
export function startInterface(apiBase = "/api"): void {
  api = apiBase;
  if (Object.keys(kept.english).length) installEnglish();
  const stated = statedLanguage();
  const wanted = navigator.languages ?? [];
  const tag = stated ?? browserLanguage(wanted, kept.languages);
  if (tag === kept.tag) {
    show(tag);
    refresh(tag);
    return;
  }
  // The API is asked even when English shows: the header lists the other languages.
  const guess = stated ?? (tag === INTERFACE_SOURCE && wanted[0] ? primary(wanted[0]) : tag);
  // Known not to exist yet: English at once, and the next visit has it if it came meanwhile.
  const absent = kept.languages.length > 0 && (stated ? !kept.languages.some((l) => l.tag === stated) : tag === INTERFACE_SOURCE);
  if (guess === INTERFACE_SOURCE || absent) return refresh(guess);

  ready = false;
  const done = () => {
    if (ready) return;
    ready = true;
    notify();
  };
  const id = latest;
  const work = async () => {
    if (stated) return void (await open(stated));
    await load(guess);
    const best = browserLanguage(wanted, kept.languages);
    if (id === latest && best !== INTERFACE_SOURCE) await open(best);
  };
  setTimeout(done, PATIENCE_MS);
  void work().catch(() => undefined).then(done);
}

/** The person's choice, from the header. False when the language could not be loaded. */
export async function chooseInterfaceLanguage(tag: string): Promise<boolean> {
  if (tag === kept.tag) refresh(tag);
  const shown = await open(tag);
  if (shown) state(tag);
  return shown;
}

/**
 * Apply the language of the person's profile, which owns the choice once it is known. The browser
 * remembers it, so the next visit starts in it. One the interface does not have changes nothing.
 */
export function applyInterfaceLanguage(tag: string): void {
  const wanted = normalizeLanguageTag(tag);
  if (!isValidLanguageTag(wanted)) return;
  if (wanted === i18n.language) {
    latest++;
    state(wanted);
  } else void chooseInterfaceLanguage(wanted);
}

export default i18n;
