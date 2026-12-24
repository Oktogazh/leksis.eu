import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { WorkResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { dataText } from "../lib/data-texts";
import { KNOWN_LANGUAGES } from "../lib/language-list";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, onLocalChange } from "../lib/learn-client";
import { useOwnLanguages } from "../lib/own-languages";
import { usePageTitle } from "../lib/page-title";
import { settleInTranslate } from "../lib/play-return";
import { navigateTo, translateHomePath, translatePath } from "../lib/routes";
import { levelIn, onTheirWay, readWork, useWork } from "../lib/translate-next";
import { chooseLanguage, onTranslationsChange, translatedLanguages, translations } from "../lib/translations";
import { LanguageChooser } from "./LanguageChooser";
import { Link } from "./Link";
import { TranslateSettings } from "./TranslateSettings";
import { TranslationsStatus } from "./TranslationsStatus";

const ROUND = "inline-flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center rounded-full border text-primary hover:border-primary focus:outline-none focus:ring-2";

/** The home of Translate (drawing 10E): the languages, then what is left to do in each corpus. */
export function TranslateHome({ asked }: { asked: string | null }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  useSyncExternalStore(onTranslationsChange, translations);
  useSyncExternalStore(onLocalChange, localState);
  const own = useOwnLanguages();
  /** In the order they had on arriving: a chip does not move once tapped. */
  const [before] = useState(own);
  const language = asked ?? translatedLanguages()[0] ?? localState().study ?? own[0] ?? null;
  const [picking, setPicking] = useState(false);
  const [setting, setSetting] = useState(false);
  const [failed, setFailed] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  const work = useWork(language, did);
  usePageTitle(language && name(language), t("nav.translate"));

  // One no longer comes from an exercise; Play still leads back to it.
  useEffect(settleInTranslate, []);
  // The levels beside the languages.
  useEffect(() => {
    if (localState().secret) fetchMe().catch(() => undefined);
  }, []);

  const load = useCallback(() => {
    if (!language) return;
    setFailed(false);
    readWork(language, did).catch(() => setFailed(true));
  }, [language, did]);
  useEffect(() => {
    load();
    window.addEventListener("online", load);
    return () => window.removeEventListener("online", load);
  }, [load]);

  const choose = (tag: string) => {
    setPicking(false);
    chooseLanguage(tag);
    navigateTo(translateHomePath(tag));
  };
  const close = useCallback(() => {
    setPicking(false);
    plus.current?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <h1 className="sr-only">{t("nav.translate")}</h1>
      <div className="mb-4 flex items-start gap-2">
        <ul aria-label={t("translating.languages")} className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          {[...new Set([...before, ...own, ...(language ? [language] : [])])].map((l) => {
            const level = levelIn(l);
            const here = l === language;
            return (
              <li key={l} className="min-w-0 max-w-full">
                <button
                  type="button"
                  aria-pressed={here}
                  onClick={() => choose(l)}
                  className={`flex max-w-full items-baseline gap-2 rounded-full border px-3.5 py-1.5 text-start text-sm focus:outline-none focus:ring-2 ${here ? "border-primary bg-primary/10 font-medium text-content" : "bg-surface text-content-muted hover:border-primary hover:text-content"}`}
                >
                  <bdi lang={l} className="min-w-0 break-words">{name(l)}</bdi>
                  {level !== null && <span className="font-mono text-content">{level}</span>}
                </button>
              </li>
            );
          })}
          <li>
            <button ref={plus} type="button" onClick={() => (picking ? close() : setPicking(true))} aria-label={t("translating.addLanguage")} title={t("translating.addLanguage")} aria-expanded={picking} className={`${ROUND} ${picking ? "border-primary bg-primary/10" : "bg-surface"}`}>
              <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 ${picking ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
                <path d="M8 2.5v11M2.5 8h11" />
              </svg>
            </button>
          </li>
        </ul>
        <button type="button" onClick={() => setSetting(true)} aria-haspopup="dialog" aria-label={t("translating.settings")} title={t("translating.settings")} className={`${ROUND} bg-surface text-content`}>
          <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
            <circle cx="12" cy="12" r="2.6" />
            <circle cx="12" cy="12" r="6.6" />
            <path d="M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8M5.35 5.35l2 2M16.65 16.65l2 2M5.35 18.65l2-2M16.65 7.35l2-2" />
          </svg>
        </button>
      </div>
      {setting && <TranslateSettings onClose={() => setSetting(false)} />}
      {(picking || !language) && (
        <section className="mb-4 rounded-2xl border bg-surface p-4 sm:p-5" aria-label={t("translating.addLanguage")}>
          <LanguageChooser tags={[...own, ...KNOWN_LANGUAGES.keys()]} button={plus} onSelect={choose} onClose={close} />
        </section>
      )}
      <TranslationsStatus />
      {language && (
        <div className="mt-3 space-y-3">
          {work && (
            <>
              <Card title={t("translating.any")} about={t("translating.anyAbout")} language={language} corpus={null} />
              {work.corpora.map((c) => <CorpusCard key={c.corpus} corpus={c} language={language} />)}
            </>
          )}
          {!work && !failed && <p className="text-content-muted">{t("common.loading")}</p>}
          {failed && (
            <p role="alert" className="text-sm text-content">
              {t("translating.noConnection")}{" "}
              <button type="button" onClick={load} className="text-primary hover:underline">{t("learn.retry")}</button>
            </p>
          )}
        </div>
      )}
    </>
  );
}

function CorpusCard({ corpus: c, language }: { corpus: WorkResponse["corpora"][number]; language: string }) {
  const { t, i18n } = useTranslation();
  const toWrite = Math.max(0, c.toWrite - onTheirWay(language, c.corpus));
  // Never 100 % while a sentence is missing.
  const share = Math.floor((100 * (c.total - toWrite)) / Math.max(1, c.total)) / 100;
  const about = `${t("translating.toWrite", { count: toWrite })} · ${t("translating.toJudge", { count: c.toJudge })}`;
  return <Card title={dataText(c.title)} about={about} language={language} corpus={c.corpus} share={{ value: share, text: new Intl.NumberFormat(i18n.language, { style: "percent" }).format(share) }} />;
}

function Card({ title, about, language, corpus, share }: { title: string; about: string; language: string; corpus: string | null; share?: { value: number; text: string } }) {
  const { t } = useTranslation();
  return (
    <section aria-label={title} className="rounded-2xl border bg-surface p-4">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="min-w-0 break-words font-semibold text-content">{title}</h2>
        {share && <span className="shrink-0 text-sm text-content-muted">{share.text}</span>}
      </div>
      {share && (
        <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-content/10">
          <div className="h-full rounded-full bg-primary" style={{ width: `${share.value * 100}%` }} />
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 basis-32 break-words text-sm text-content-muted">{about}</p>
        <div className="ms-auto flex flex-wrap gap-2">
          {(["write", "judge"] as const).map((tab) => (
            <Link key={tab} href={translatePath(tab, language, corpus)} className="rounded-xl border bg-surface px-4 py-2.5 text-sm font-medium text-content hover:border-primary focus:outline-none focus-visible:ring-2">
              {t(`translating.${tab}`)}
              <span className="sr-only">: {title}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
