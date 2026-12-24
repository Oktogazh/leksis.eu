// The app's own texts, translated: what the corpus `leksis-interface` holds, how the API serves
// them (GET /interface/:tag) and what a translation must keep to be usable. Shared by the app, the
// API, the corpus's tests and, later, the pages where people translate.

/** The corpus whose addresses are the app's texts; a segment's label is its i18n key. */
export const INTERFACE_CORPUS = "leksis-interface";

/** The language the app is written in: bundled with it. Only what people corrected in it is fetched. */
export const INTERFACE_SOURCE = "en";

/**
 * From which completion (%) a language is listed among those to choose. Low on purpose: whoever
 * translates sees their texts in the app early, and the list shows how complete each language is.
 */
export const INTERFACE_LISTED_FROM = 1;

/**
 * From which completion (%) a language is taken by itself, on a first visit with a browser in that
 * language. High on purpose: nobody who did not ask for it should meet a page in two languages.
 */
export const INTERFACE_CHOSEN_FROM = 80;

/** A language the interface can be shown in. */
export interface InterfaceLanguage {
  tag: string;
  /** Share of the app's texts it has, to verify included: 0 to 100, rounded down. */
  completion: number;
}

/** GET /interface/:tag */
export interface InterfaceResponse {
  /** English first, then the others from the most complete. */
  languages: InterfaceLanguage[];
  /** i18n key → text in the language asked for. Empty when it has none, and for English. */
  texts: Record<string, string>;
  /** i18n key → the app's English where people corrected it. Absent from an API older than v0.41.0. */
  english?: Record<string, string>;
}

// ---- plural forms ------------------------------------------------------------------------------

/** The plural categories of Unicode, as i18next writes them after a key: `minutes_one`. */
export const PLURAL_FORMS = ["zero", "one", "two", "few", "many", "other"] as const;
export type PluralForm = (typeof PLURAL_FORMS)[number];

const FORM_TAG = "plural:";
const rules = new Map<string, Intl.PluralRules | null>();

function pluralRules(language: string): Intl.PluralRules | null {
  let found = rules.get(language);
  if (found === undefined) {
    // Without data for a language, Intl silently answers with the machine's own.
    found = Intl.PluralRules.supportedLocalesOf([language]).length ? new Intl.PluralRules(language) : null;
    rules.set(language, found);
  }
  return found;
}

/** The plural forms a language uses; those of English when its rules are unknown. */
export function pluralForms(language: string): PluralForm[] {
  const known = pluralRules(language)?.resolvedOptions().pluralCategories as PluralForm[] | undefined;
  return PLURAL_FORMS.filter((f) => (known ?? ["one", "other"]).includes(f));
}

/** The tag of a corpus line that exists only for languages with this plural form. */
export const pluralTag = (form: PluralForm): string => FORM_TAG + form;

/** Whether a language needs the source line carrying these tags. */
export function neededIn(language: string, tags: readonly string[] | undefined): boolean {
  const form = tags?.find((t) => t.startsWith(FORM_TAG));
  return form === undefined || pluralForms(language).includes(form.slice(FORM_TAG.length) as PluralForm);
}

/** `minutes_few` → { base: "minutes", form: "few" }; null for a key without a form. */
export function splitPlural(key: string): { base: string; form: PluralForm } | null {
  const at = key.lastIndexOf("_");
  const form = key.slice(at + 1) as PluralForm;
  return at > 0 && PLURAL_FORMS.includes(form) ? { base: key.slice(0, at), form } : null;
}

/** A form that stands for one number only may write it in letters, or leave it out: "one day". */
function oneNumberOnly(language: string, form: PluralForm): boolean {
  if (form === "other") return false;
  const r = pluralRules(language);
  if (!r) return form === "zero";
  let n = 0;
  for (let i = 0; i <= 200; i++) if (r.select(i) === form) n++;
  // i18next also reads a `zero` form, for 0, in languages whose rules have none.
  return n <= 1;
}

// ---- checking a text ---------------------------------------------------------------------------

/** What the code fills in or reads: `{{count}}`, and markup if a text ever carries some. */
function marks(text: string): Set<string> {
  return new Set([...text.matchAll(/\{\{\s*([^{}]*?)\s*\}\}/g)].map((m) => `{{${m[1]}}}`).concat(text.match(/<\/?[a-z][^<>]*>|\$t\(/gi) ?? []));
}

/** The English text a key renders: its own, or for a form English lacks, the general one. */
export function sourceText(source: Readonly<Record<string, string>>, key: string): string | undefined {
  if (source[key] !== undefined) return source[key];
  const plural = splitPlural(key);
  if (!plural || source[`${plural.base}_one`] === undefined) return undefined;
  return source[`${plural.base}_other`] ?? source[plural.base];
}

/**
 * What is wrong with a translation of an interface text: a mark of the source it lost, or one the
 * source does not have. Null when it can be shown.
 */
export function interfaceTextProblem(
  source: Readonly<Record<string, string>>,
  key: string,
  text: string,
  language: string,
): { missing: string[]; unknown: string[] } | null {
  const english = sourceText(source, key);
  if (english === undefined) return { missing: [], unknown: [key] };
  const want = marks(english);
  const plural = splitPlural(key);
  const counted = plural !== null && source[`${plural.base}_one`] !== undefined;
  // English may leave the number out where another language cannot: French says "0 jour" and "1 jour".
  const general = counted ? (source[`${plural.base}_other`] ?? source[plural.base] ?? "") : "";
  if (marks(general).has("{{count}}")) want.add("{{count}}");
  const got = marks(text);
  const optional = counted && oneNumberOnly(language, plural.form);
  const missing = [...want].filter((m) => !got.has(m) && !(optional && m === "{{count}}"));
  const unknown = [...got].filter((m) => !want.has(m));
  return missing.length || unknown.length ? { missing, unknown } : null;
}

/**
 * The texts of a language ready for i18next. Those the present app cannot use are left out (it then
 * shows English), and a plural form not translated yet takes the general one, rather than English.
 */
export function usableTexts(
  source: Readonly<Record<string, string>>,
  texts: Readonly<Record<string, string>>,
  language: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, text] of Object.entries(texts)) {
    if (text.trim() && !interfaceTextProblem(source, key, text, language)) out[key] = text;
  }
  // The forms i18next will ask for on this machine, whether or not it knows the language.
  const asked = new Intl.PluralRules(language).resolvedOptions().pluralCategories;
  for (const key of Object.keys(source)) {
    const plural = splitPlural(key);
    if (plural?.form !== "one") continue;
    const general = out[`${plural.base}_other`];
    if (general !== undefined) for (const form of asked) out[`${plural.base}_${form}`] ??= general;
  }
  return out;
}
