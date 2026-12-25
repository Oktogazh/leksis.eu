// Contract for the eu.leksis.language lexicon (lexicons/eu.leksis.language.json)
// and the API's languages endpoint. Types are the contract: the lexicon JSON,
// these shapes, and the ArangoDB `languages` collection move together.

import type { Grammar } from "./grammar.js";
import type { Spelling } from "./spelling.js";

/** AT Proto collection NSID for language records. */
export const LEKSIS_LANGUAGE_COLLECTION = "eu.leksis.language";

/** An on-screen keyboard; the space, delete and enter keys are the application's. */
export interface LanguageKeyboard {
  /** What it is called, in the language itself. */
  name?: string;
  /** Rows from top to bottom, the keys of each separated by one space. A key may write several characters. */
  rows: string[];
}

/**
 * What the lexicon allows; `keys` is the most a phone can show in one row. A name and a row also have a length, in
 * characters and in bytes of UTF-8: the editor holds to it, `isValidKeyboards` leaves it to the lexicon.
 */
export const KEYBOARD_LIMITS = { keyboards: 4, rows: 8, keys: 16, nameCharacters: 64, rowCharacters: 128, bytes: 640 } as const;

/** Whether a record's `keyboards` can be shown as they are. Absent is not asked here. */
export function isValidKeyboards(value: unknown): value is LanguageKeyboard[] {
  if (!Array.isArray(value) || value.length > KEYBOARD_LIMITS.keyboards) return false;
  return value.every((k: unknown) => {
    if (typeof k !== "object" || k === null) return false;
    const { name, rows } = k as Record<string, unknown>;
    if (name !== undefined && typeof name !== "string") return false;
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > KEYBOARD_LIMITS.rows) return false;
    const keys = rows.map((row: unknown) => (typeof row === "string" ? row.split(" ") : [""]));
    // An empty key is a double space, or a space at an end. The same key twice in a row is a mistake.
    return keys.every((row) => row.length <= KEYBOARD_LIMITS.keys && !row.includes("") && new Set(row).size === row.length);
  });
}

/** A language's name written in another (or its own) language. */
export interface LanguageTranslation {
  /** BCP 47 tag of the language this name is written in. */
  languageID: string;
  /** The language's name in that language. */
  translation: string;
}

/**
 * The eu.leksis.language record as written to a user's PDS.
 * `translations` must contain the endonym: an item whose `languageID`
 * equals `tag`. Records prove authorship, not ownership — the AppView keeps
 * the latest record for a tag as current and archives earlier versions.
 */
export interface LeksisLanguageRecord {
  $type: typeof LEKSIS_LANGUAGE_COLLECTION;
  /** Well-formed BCP 47 tag, normalized lowercase (e.g. "br", "br-gw"). */
  tag: string;
  translations: LanguageTranslation[];
  /**
   * The language's declared grammatical inventory (layer 1 of the grammar
   * layer). Absent until someone binds something — and a language with no
   * grammar declared stays fully authorable, since the cascade governs what
   * the editors *offer*, never what the viewers render.
   *
   * It lives on this record, rather than in a lexicon of its own, because the
   * layers reference each other: unbinding an atom orphans every higher row
   * that uses it, and one self-contained object means a single write keeps
   * the whole cascade consistent.
   */
  grammar?: Grammar;
  /** On-screen keyboards for this language, the preferred one first (ADR-0022 §14). */
  keyboards?: LanguageKeyboard[];
  /** What no text shows of its spelling, for the gaps of the exercises (ADR-0037). */
  spelling?: Spelling;
  createdAt: string;
}

/**
 * One language as served by GET /languages and as stored in the
 * `localLanguages` read model (one doc per locale, listing every available
 * language). The endonym comes from the record's required self-translation;
 * `name` is the language's name in the requested locale, present only when
 * the language's record carries a translation into it.
 */
export interface LanguageView {
  tag: string;
  endonym: string;
  name?: string;
}

/** Response shape of GET /languages?locale=X. */
export interface LanguagesResponse {
  /** Locale the `name` fields are localized into ("" = none requested). */
  locale: string;
  languages: LanguageView[];
}

/**
 * Response shape of GET /languages/:tag/currentRecord — the reference to a
 * language's current eu.leksis.language record, so the browser can resolve and
 * rewrite it (e.g. to edit its name in another language) without pulling the
 * whole dashboard. Null on the wire is served as 404.
 */
export interface CurrentLanguageRecordResponse {
  tag: string;
  /** at:// URI of the current language record (resolved client-side). */
  recordURI: string;
  /**
   * CID of that version. An editor re-reads this immediately before
   * publishing: last-write-wins can now drop a *reference* (a binding some
   * higher layer depends on), not merely a label, so a write made against a
   * stale copy has to be refused rather than merged.
   */
  cid: string;
  authorDID: string;
  /** When the AppView received that version, by its own clock. Absent from an API of v0.40.0 or before. */
  indexedAt?: string;
}
