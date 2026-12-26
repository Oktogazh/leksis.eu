import { useTranslation } from "react-i18next";
import type { Localized } from "@leksis/types";
import { pickLanguage, pickText } from "../lib/course-client";
import type { LessonGroup } from "../lib/chapters";

const idOf = (from: number) => `chapter-${from}`;

/** The heading of a chapter in the list of lessons. */
export function ChapterTitle({ level: Heading, title, from, languages, className }: { level: "h2" | "h3"; title: Localized; from: number; languages: readonly string[]; className: string }) {
  const { i18n } = useTranslation();
  return (
    <Heading id={idOf(from)} tabIndex={-1} lang={pickLanguage(title, i18n.language, languages)} className={`scroll-mt-20 font-semibold text-content outline-none ${className}`}>
      {pickText(title, i18n.language, languages)}
    </Heading>
  );
}

/** From one chapter to another. Nothing to choose under two chapters. */
export function ChapterMenu({ groups, languages }: { groups: readonly LessonGroup<unknown>[]; languages: readonly string[] }) {
  const { t, i18n } = useTranslation();
  const chapters = groups.filter((g) => g.title);
  if (chapters.length < 2) return null;
  return (
    <label className="mt-3 flex flex-wrap items-center gap-2 text-sm text-content-muted">
      {t("course.goTo")}
      <select
        value=""
        onChange={(e) => {
          const heading = document.getElementById(e.target.value);
          heading?.scrollIntoView();
          // The keyboard and the screen reader go there too.
          heading?.focus({ preventScroll: true });
        }}
        className="min-w-0 max-w-full rounded-lg border bg-surface px-3 py-2 text-content"
      >
        <option value="" disabled>
          {t("course.chooseChapter")}
        </option>
        {chapters.map((g) => (
          <option key={g.from} value={idOf(g.from)} lang={pickLanguage(g.title!, i18n.language, languages)}>
            {pickText(g.title!, i18n.language, languages)}
          </option>
        ))}
      </select>
    </label>
  );
}
