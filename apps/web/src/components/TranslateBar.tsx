import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { dataText } from "../lib/data-texts";
import { translatedName, useLanguageName } from "../lib/language-names";
import { useExerciseLeft } from "../lib/play-return";
import { TRANSLATE_TABS, translateHomePath, translatePath, type TranslateTab } from "../lib/routes";
import { readWork, useWork } from "../lib/translate-next";
import { Link } from "./Link";

/**
 * The bar of Write, Judge and Yours: the way back, what one translates, and the way between the three.
 * As long as one came from an exercise, the way back leads there.
 */
export function TranslateBar({ tab, language, corpus }: { tab: TranslateTab; language: string; corpus: string | null }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  const { exercise, near } = useExerciseLeft();
  const work = useWork(language, did);
  // Its title; the home has read it for whoever came from there.
  const unnamed = corpus !== null && !work;
  useEffect(() => {
    if (unnamed) void readWork(language, did).catch(() => undefined);
  }, [unnamed, language, did]);
  const back = near && exercise;
  const left = "flex min-w-[7rem] flex-1 basis-0 items-center gap-2 rounded-lg py-1 focus:outline-none focus-visible:ring-2";
  const chevron = <span aria-hidden className="shrink-0 text-2xl leading-none text-primary rtl:-scale-x-100">‹</span>;
  return (
    <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
      {back ? (
        <Link href={exercise.path} className={`${left} text-sm leading-snug text-primary hover:underline`}>
          {chevron}
          <span className="min-w-0 break-words">{t("translating.back", { language: translatedName(exercise.study, i18n.language) ?? name(exercise.study) })}</span>
        </Link>
      ) : (
        <Link href={translateHomePath(language)} className={`${left} text-content`}>
          {chevron}
          <span className="sr-only">{t("translating.home")}</span>
          <span className="min-w-0">
            <bdi lang={language} className="block break-words font-semibold leading-tight">{name(language)}</bdi>
            <span className="block break-words text-xs text-content-muted">{corpus === null ? t("translating.any") : dataText(work?.corpora.find((c) => c.corpus === corpus)?.title ?? corpus)}</span>
          </span>
        </Link>
      )}
      <nav aria-label={t("translating.tabs")} className="ms-auto flex shrink-0 divide-x overflow-hidden rounded-xl border bg-surface text-sm rtl:divide-x-reverse">
        {TRANSLATE_TABS.map((x) => (
          <Link
            key={x}
            href={translatePath(x, language, corpus)}
            current={x === tab}
            className={`px-2.5 py-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset sm:px-4 ${x === tab ? "bg-primary/10 font-medium text-primary" : "text-content hover:bg-surface-muted"}`}
          >
            {t(`translating.${x}`)}
          </Link>
        ))}
      </nav>
    </div>
  );
}
