// The docs section (`/docs`, ADR-0022 decision 18): Markdown sources bundled with the app and
// rendered by `DocsPage`. Settings are not copied into the prose but read from the code (`settings.ts`), and
// equations are LaTeX, `$…$` in a line or a block of code named `math` (ADR-0022, "equations in the docs").
//
// A translation is one file per page in a folder named by its language (`fr/`), downloaded when that
// language is shown; a page without one shows in English (ADR-0022, "the docs in French"). Changing an
// English page fails the tests until its translations follow: see `scripts/docs-translations.mjs`.

import type en from "../i18n/locales/en.json";
import { headingIds } from "./render";
import { fillSettings } from "./settings";

const SOURCES = import.meta.glob<string>("./*.md", { query: "?raw", import: "default", eager: true });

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

/** The tabs, and the chapters of each in reading order. The first chapter is what `/docs` opens on. */
export const DOC_TABS = [
  { key: "start", chapters: ["philosophy", "first-exercise", "courses", "leaderboards", "notifications"] },
  { key: "tutorials", chapters: ["install"] },
  { key: "exercises", chapters: ["gaps", "rating", "difficulty", "next-exercise", "reporting"] },
  { key: "translate", chapters: ["translating", "votes", "choosing-sentences"] },
  { key: "dictionary", chapters: ["records", "new-language", "keyboards", "letters", "grammar", "inflection", "entries", "relations", "sources"] },
  { key: "teach", chapters: ["building-a-course", "lesson-text", "media", "editing-a-course", "learners", "plugins", "corpus-format"] },
  { key: "data", chapters: ["privacy", "account"] },
  { key: "developers", chapters: ["lexicons", "api", "self-hosting"] },
] as const satisfies readonly { key: keyof (typeof en)["docs"]["tabs"]; chapters: readonly DocPage["slug"][] }[];

export const DOC_PAGES: DocPage[] = DOC_TABS.flatMap((t) => t.chapters.map((slug) => page(slug, SOURCES[`./${slug}.md`] ?? "")));

/** Pages cut into chapters on 25 December 2026, or gone since, for the links made before. */
const FORMER: Record<string, DocPage["slug"]> = {
  relevance: "reporting",
  "exercise-settings": "gaps",
  "exercise-settings#saying-what-is-wrong": "reporting",
  "exercise-settings#the-translation": "first-exercise",
  "exercise-settings#your-rating-the-virtual-keyboard-playing-offline": "first-exercise",
  "courses#saving-your-progress-on-your-account": "account",
  "plugins#translating-a-corpus": "translating",
};

/** Where a part went, when the page `slug` does not have it (any more). Null: it is there, or nowhere. */
export function movedTo(slug: string, hash: string): { slug: DocPage["slug"]; hash: string } | null {
  const has = (p: DocPage) => headingIds(p.markdown).indexOf(hash);
  const here = DOC_PAGES.find((p) => p.slug === slug);
  if (hash && !(here && has(here) >= 0)) {
    const former = `${slug}#${hash}`;
    if (Object.hasOwn(FORMER, former)) return { slug: FORMER[former]!, hash: "" };
    const there = DOC_PAGES.find((p) => has(p) >= 0);
    // The title of a chapter: its top.
    if (there) return { slug: there.slug, hash: has(there) === 0 ? "" : hash };
  }
  return !here && Object.hasOwn(FORMER, slug) ? { slug: FORMER[slug]!, hash: "" } : null;
}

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
