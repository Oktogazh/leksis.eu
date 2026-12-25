// The docs section (`/docs`, ADR-0022 decision 18): Markdown sources bundled with the app and
// rendered by `DocsPage`. Settings are not copied into the prose but read from the code (`settings.ts`), and
// equations are LaTeX, `$…$` in a line or a block of code named `math` (ADR-0022, "equations in the docs").
//
// A translation is one file per page in a folder named by its language (`fr/`), downloaded when that
// language is shown; a page without one shows in English (ADR-0022, "the docs in French"). Changing an
// English page fails the tests until its translations follow: see `scripts/docs-translations.mjs`.

import type en from "../i18n/locales/en.json";
import { fillSettings } from "./settings";
import philosophy from "./philosophy.md?raw";
import courses from "./courses.md?raw";
import rating from "./rating.md?raw";
import corpusFormat from "./corpus-format.md?raw";
import exerciseSettings from "./exercise-settings.md?raw";
import plugins from "./plugins.md?raw";
import buildingACourse from "./building-a-course.md?raw";
import relevance from "./relevance.md?raw";
import privacy from "./privacy.md?raw";

export interface DocPage {
  /** Its address, and the key of its title in the interface's language (`docs.titles`). */
  slug: keyof (typeof en)["docs"]["titles"];
  title: string;
  markdown: string;
  /** The language it is written in. */
  language: string;
  /** Of a translation, the page it translates. */
  english?: string;
}

const page = (slug: DocPage["slug"], source: string, language = "en"): DocPage => {
  const markdown = fillSettings(source, language);
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim() ?? slug;
  return { slug, title, markdown, language };
};

/** In reading order: the first page is what `/docs` opens on. */
export const DOC_PAGES: DocPage[] = [
  page("philosophy", philosophy),
  page("courses", courses),
  page("rating", rating),
  page("relevance", relevance),
  page("corpus-format", corpusFormat),
  page("exercise-settings", exerciseSettings),
  page("plugins", plugins),
  page("building-a-course", buildingACourse),
  page("privacy", privacy),
];

/** The pages of a language, by slug. */
export type DocTranslation = Partial<Record<DocPage["slug"], string>>;

const TRANSLATIONS: Record<string, () => Promise<{ default: DocTranslation }>> = {
  fr: () => import("./fr"),
};
export const isTranslated = (language: string): boolean => Object.hasOwn(TRANSLATIONS, language);

const translated = new Map<string, Promise<DocPage[]>>();

/** Every page, in this language or, when it has none, in English. Never fails. */
export function docPages(language: string): Promise<DocPage[]> {
  const load = isTranslated(language) ? TRANSLATIONS[language] : undefined;
  if (!load) return Promise.resolve(DOC_PAGES);
  let pages = translated.get(language);
  if (!pages) {
    pages = load().then(
      ({ default: texts }) => translatePages(texts, language),
      () => {
        // Offline, or the app was replaced on the server: asked again the next time.
        translated.delete(language);
        return DOC_PAGES;
      },
    );
    translated.set(language, pages);
  }
  return pages;
}

export const translatePages = (texts: DocTranslation, language: string): DocPage[] =>
  DOC_PAGES.map((p) => {
    const text = texts[p.slug];
    return text?.trim() ? { ...page(p.slug, text, language), english: p.markdown } : p;
  });
