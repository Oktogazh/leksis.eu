import { useTranslation } from "react-i18next";
import type { CorpusViewResponse } from "@leksis/types";
import { useLanguageName } from "../lib/language-names";
import { progressOf, useOwnLanguages } from "../lib/own-languages";
import { chooseReadLanguage, readLanguage } from "../lib/translations";

/**
 * The language someone translates a corpus from: the one they chose, else the interface's if the corpus
 * has it in full, else the corpus's own.
 */
export function readingLanguage(view: CorpusViewResponse, language: string, interfaceLanguage: string): string {
  const has = (tag: string | null, enough: number) => {
    const e = view.editions.find((x) => x.language === tag);
    return tag !== language && !!e && progressOf(e).share >= enough;
  };
  const chosen = readLanguage();
  if (chosen && has(chosen, 0.001)) return chosen;
  return has(interfaceLanguage, 1) ? interfaceLanguage : view.corpus.sourceLanguage;
}

export function ReadLanguageSelect({ view, language, value, onChange }: { view: CorpusViewResponse; language: string; value: string; onChange: (tag: string) => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const own = useOwnLanguages();
  const source = view.corpus.sourceLanguage;
  // The corpus's own language is read alone until another is chosen beside it.
  const all = view.editions.filter((e) => (e.language !== language || language === source) && progressOf(e).done > 0).map((e) => e.language);
  const near = [...new Set([value, source, ...own])].filter((l) => all.includes(l));
  const others = all.filter((l) => !near.includes(l)).sort((a, b) => name(a).localeCompare(name(b)));
  const option = (l: string) => (
    <option key={l} value={l}>
      {name(l)}
    </option>
  );
  return (
    <label className="flex min-w-0 items-center gap-2 text-sm text-content-muted">
      <span className="shrink-0">{t("translating.from")}</span>
      <select
        value={value}
        onChange={(e) => {
          chooseReadLanguage(e.target.value);
          onChange(e.target.value);
        }}
        className="min-w-0 max-w-[12rem] truncate rounded-lg border bg-surface px-2 py-1 text-sm text-content"
      >
        {near.map(option)}
        {others.length > 0 && <optgroup label={t("translating.otherLanguages")}>{others.map(option)}</optgroup>}
      </select>
    </label>
  );
}
