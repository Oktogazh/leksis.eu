// Contract for the eu.leksis.profile lexicon (lexicons/eu.leksis.profile.json).
// Unlike language/entry, this is per-user client configuration, NOT dictionary
// content: the AppView never indexes it (no Jetstream collection, no ArangoDB
// doc). The browser reads and writes it directly on the user's own PDS. Types
// are the contract: the lexicon JSON and this shape move together.

import type { LookColours } from "./colours.js";
import { isValidLanguageTag, normalizeLanguageTag } from "./bcp47.js";

/** AT Proto collection NSID for profile records. */
export const LEKSIS_PROFILE_COLLECTION = "eu.leksis.profile";

/** Record key of the singleton profile record (one per repo). */
export const LEKSIS_PROFILE_RKEY = "self";

/**
 * The eu.leksis.profile record as written to a user's PDS. Holds the two
 * settings gathered at onboarding and editable from the profile menu: the UI
 * interface language and the languages of interest that populate the search
 * bar. `languages` may be empty; both tags are normalized lowercase BCP 47.
 */
export interface LeksisProfileRecord {
  $type: typeof LEKSIS_PROFILE_COLLECTION;
  /** BCP 47 tag of the UI language (e.g. "en"). */
  interfaceLanguage: string;
  /** Languages of interest, most relevant first; may be empty. */
  languages: string[];
  /** Absent as long as nothing was chosen. */
  settings?: ProfileSettings;
  createdAt: string;
}

/** What the person chose in the app, so that no other device asks again (ADR-0033). Only what was chosen is there. */
export interface ProfileSettings {
  theme?: string;
  look?: string;
  colours?: LookColours;
  /** The language practised last. */
  study?: string;
  /** The hint's language; "" for none. */
  hint?: string;
  /** On a computer, the on-screen keyboard is shown. */
  keyboard?: boolean;
  /** On a touch screen, the languages for which the on-screen keyboard was asked for. */
  ownKeyboards?: string[];
  translate?: {
    difficulty?: string;
    order?: string;
    /** The languages each sentence is shown in. */
    help?: string[];
    /** The language read. */
    from?: string;
    /** The languages translated into, the last one first. */
    languages?: string[];
    /** The licences they were told about. */
    told?: string[];
  };
}

/** Lenient: what is malformed is left out. */
export function parseProfileSettings(value: unknown): ProfileSettings {
  const object = (v: unknown) => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  const text = (v: unknown) => (typeof v === "string" && v.length <= 256 ? v : undefined);
  const tag = (v: unknown) => (typeof v === "string" && isValidLanguageTag(normalizeLanguageTag(v)) ? normalizeLanguageTag(v) : undefined);
  const list = <T>(v: unknown, of: (x: unknown) => T | undefined) => (Array.isArray(v) ? [...new Set(v.map(of).filter((x): x is T & {} => x !== undefined))].slice(0, 256) : undefined);
  const present = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
  const s = object(value);
  const hue = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 360 ? v : undefined);
  const { main, light } = { main: hue(object(s.colours).main), light: hue(object(s.colours).light) };
  const t = object(s.translate);
  const translate = present({ difficulty: text(t.difficulty), order: text(t.order), help: list(t.help, tag), from: tag(t.from), languages: list(t.languages, tag), told: list(t.told, text) });
  return present({
    theme: text(s.theme),
    look: text(s.look),
    colours: main !== undefined && light !== undefined ? { main, light } : undefined,
    study: tag(s.study),
    hint: s.hint === "" ? "" : tag(s.hint),
    keyboard: typeof s.keyboard === "boolean" ? s.keyboard : undefined,
    ownKeyboards: list(s.ownKeyboards, tag),
    translate: Object.keys(translate).length ? translate : undefined,
  });
}
