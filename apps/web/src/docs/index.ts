// The docs section (`/docs`, ADR-0022 decision 18): Markdown sources bundled with the app and
// rendered by `DocsPage`. Settings are not copied into the prose: a `{{NAME.path}}` placeholder
// is replaced by the value the code actually runs with, so the docs cannot drift from it.

import { GLICKO2, GLICKO2_VERSION } from "@leksis/glicko";
import { COURSE_FORMAT_VERSION, COURSE_LIMITS, LEARNING_SETTINGS, LISTENED_SHARE } from "@leksis/types";
import type en from "../i18n/locales/en.json";
import philosophy from "./philosophy.md?raw";
import courses from "./courses.md?raw";
import rating from "./rating.md?raw";
import corpusFormat from "./corpus-format.md?raw";
import exerciseSettings from "./exercise-settings.md?raw";
import plugins from "./plugins.md?raw";
import buildingACourse from "./building-a-course.md?raw";

export interface DocPage {
  /** Its address, and the key of its title in the interface's language (`docs.titles`). */
  slug: keyof (typeof en)["docs"]["titles"];
  title: string;
  markdown: string;
}

/** Values a page may name; the draw settings keep their French names from `packages/glicko`. */
const SETTINGS: Record<string, unknown> = {
  GLICKO2,
  GLICKO2_VERSION,
  LEARNING_SETTINGS,
  COURSE: { ...COURSE_LIMITS, formatVersion: COURSE_FORMAT_VERSION, listenedPercent: Math.round(LISTENED_SHARE * 100) },
};

/** Replace every `{{NAME.path}}` with its value; an unknown name is shown, loudly, as such. */
export function fillSettings(markdown: string): string {
  return markdown.replace(/\{\{([A-Za-z0-9_.-]+)\}\}/g, (_, path: string) => {
    let v: unknown = SETTINGS;
    for (const k of path.split(".")) v = v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    if (typeof v === "number" || typeof v === "string") return String(v);
    if (import.meta.env.DEV) console.error(`docs: unknown setting {{${path}}}`);
    return `⟨unknown setting: ${path}⟩`;
  });
}

const page = (slug: DocPage["slug"], source: string): DocPage => {
  const markdown = fillSettings(source);
  const title = /^# (.+)$/m.exec(markdown)?.[1]?.trim() ?? slug;
  return { slug, title, markdown };
};

/** In reading order: the first page is what `/docs` opens on. */
export const DOC_PAGES: DocPage[] = [
  page("philosophy", philosophy),
  page("courses", courses),
  page("rating", rating),
  page("corpus-format", corpusFormat),
  page("exercise-settings", exerciseSettings),
  page("plugins", plugins),
  page("building-a-course", buildingACourse),
];
