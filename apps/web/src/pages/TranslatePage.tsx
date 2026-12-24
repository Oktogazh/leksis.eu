import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { isContributionLanguage } from "@leksis/types";
import { TranslateBar } from "../components/TranslateBar";
import { TranslateHome } from "../components/TranslateHome";
import { TranslateJudge } from "../components/TranslateJudge";
import { TranslateWrite } from "../components/TranslateWrite";
import { TranslateYours } from "../components/TranslateYours";
import type { TranslateSection } from "../lib/routes";

/** Translate (ADR-0029): a home, then Write, Judge and Yours under one bar. */
export function TranslatePage({ section }: { section: TranslateSection }) {
  const { t } = useTranslation();
  const { tab, corpus } = section;
  const language = section.language && isContributionLanguage(section.language) ? section.language : null;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [tab, language, corpus]);
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-3 sm:px-6 sm:py-6">
      {!tab ? (
        <TranslateHome asked={language} />
      ) : !language ? (
        <p className="rounded-xl bg-surface-muted p-4 text-sm text-content">{t("translating.notALanguage")}</p>
      ) : (
        <>
          <TranslateBar tab={tab} language={language} corpus={corpus} />
          {tab === "write" && <TranslateWrite key={`${language}/${corpus}`} section={section} language={language} />}
          {tab === "judge" && <TranslateJudge key={`${language}/${corpus}`} section={section} language={language} />}
          {tab === "yours" && <TranslateYours key={`${language}/${corpus}`} language={language} corpus={corpus} />}
        </>
      )}
    </main>
  );
}
