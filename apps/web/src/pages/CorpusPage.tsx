import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguageTag, type CorpusViewResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { EditionBar, LanguagePicker } from "../components/LanguagePicker";
import { Link } from "../components/Link";
import { SentenceTable } from "../components/SentenceTable";
import { TranslationsStatus } from "../components/TranslationsStatus";
import { useLanguageName } from "../lib/language-names";
import { fetchCorpus, HttpError } from "../lib/learn-client";
import { licenceName, progressOf } from "../lib/own-languages";
import { corpusPath, pluginPath, translatePath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/**
 * A corpus (translation plan §4): its languages, each with its progress and the way to translate it, and
 * what the corpus is. With a language, its sentences.
 */
export function CorpusPage({ corpusKey, language }: { corpusKey: string; language: string | null }) {
  const { t } = useTranslation();
  const [view, setView] = useState<CorpusViewResponse | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    setView(null);
    setError("");
    fetchCorpus(corpusKey).then(
      (v) => !stale && setView(v),
      (err: Error) => !stale && setError(err instanceof HttpError && err.status === 404 ? t("corpusView.notFound") : err.message),
    );
    return () => {
      stale = true;
    };
  }, [corpusKey, t]);

  const name = useLanguageName();
  usePageTitle(view && language ? name(normalizeLanguageTag(language)) : null, view?.corpus.title, t("nav.store"));

  // A plugin that is only this corpus has nothing to go back to: the Store then.
  const back = !view ? null : language ? { href: corpusPath(corpusKey), title: view.corpus.title } : view.plugin.title === view.corpus.title ? { href: "/store", title: t("nav.store") } : { href: pluginPath(view.plugin.key), title: view.plugin.title };

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      {back && (
        <Link href={back.href} className="text-sm text-primary hover:underline">
          {t("corpusView.back", { plugin: back.title })}
        </Link>
      )}
      {error && <p className="mt-4 text-danger">{error}</p>}
      {!view && !error && <p className="mt-4 text-content-muted">{t("common.loading")}</p>}
      {view && (language ? <InLanguage view={view} language={normalizeLanguageTag(language)} /> : <Overview view={view} />)}
    </main>
  );
}

function Overview({ view }: { view: CorpusViewResponse }) {
  const { t } = useTranslation();
  const { corpus } = view;
  const licence = corpus.licence && licenceName(corpus.licence);
  return (
    <>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-content">{corpus.title}</h1>
      <p className="mt-1 text-content-muted">{t("corpusView.lede", { count: corpus.addresses })}</p>
      {!view.browsable && <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("corpusView.private")}</p>}
      {view.browsable && corpus.closed && <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("translating.refused.closed")}</p>}
      <div className="mt-4">
        <TranslationsStatus />
      </div>
      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <LanguagePicker view={view} />
        <section className="rounded-2xl border bg-surface p-4 sm:p-5">
          <h2 className="font-semibold text-content">{t("corpusView.description")}</h2>
          <p className="mt-2 text-sm text-content">{corpus.summary}</p>
          <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusView.citation")}</h3>
          <p className="mt-1 break-words text-xs text-content-muted">{corpus.citation}</p>
          <p className="mt-1 text-xs text-content-subtle">{[licence && licence.name, corpus.version].filter(Boolean).join(" · ")}</p>
        </section>
      </div>
    </>
  );
}

function InLanguage({ view, language }: { view: CorpusViewResponse; language: string }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  const { corpus } = view;
  const edition = view.editions.find((e) => e.language === language);
  const progress = edition && progressOf(edition);
  const mayTranslate = view.browsable && !(corpus.closed && did !== view.plugin.ownerDID);
  const n = (x: number) => x.toLocaleString(i18n.language);
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-semibold tracking-tight text-content sm:text-3xl">
            <bdi>{name(language)}</bdi>
          </h1>
          {edition && progress && language !== corpus.sourceLanguage && (
            <div className="mt-2 max-w-md">
              <EditionBar edition={edition} />
              <p className="mt-1 text-sm text-content-muted">{t("translating.progress", { done: n(progress.done), total: n(progress.total) })}</p>
            </div>
          )}
          {!edition && <p className="mt-1 text-sm text-content-muted">{t("corpusView.absent")}</p>}
        </div>
        {mayTranslate && language !== corpus.sourceLanguage && (!progress || progress.share < 1) && (
          <Link href={translatePath(corpus.key, language)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
            {t("store.translate")}
          </Link>
        )}
      </div>
      {view.browsable ? <SentenceTable view={view} language={language} mayTranslate={mayTranslate} /> : <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("corpusView.private")}</p>}
    </>
  );
}
