import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CorpusViewResponse, EditionSummary } from "@leksis/types";
import { fetchCorpus, HttpError } from "../lib/learn-client";
import { languageMatches, useLanguageName } from "../lib/language-names";
import { navigateTo, pluginPath } from "../lib/routes";

const COLLAPSED = 12;

function Progress({ edition }: { edition: EditionSummary }) {
  const { translated, toVerify, toTranslate } = edition.counts;
  const total = translated + toVerify + toTranslate || 1;
  return (
    <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-muted" aria-hidden>
      <div className="bg-primary" style={{ width: `${(100 * translated) / total}%` }} />
      <div className="bg-warning" style={{ width: `${(100 * toVerify) / total}%` }} />
    </div>
  );
}

/**
 * The corpus viewer (ADR-0022 §8): per-language editions and their completion, the summary and
 * the citation. Since the 2026-12-21 field report it shows no sentence and no address: reading
 * them gave learners the answers. Sentences are met only as exercises.
 */
export function CorpusPage({ corpusKey }: { corpusKey: string; language: string | null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const name = useLanguageName();
  const [view, setView] = useState<CorpusViewResponse | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  useEffect(() => {
    setView(null);
    setError("");
    fetchCorpus(corpusKey)
      .then(setView)
      .catch((err: Error) => setError(err instanceof HttpError && err.status === 404 ? t("corpusView.notFound") : err.message));
  }, [corpusKey, t]);

  const n = (x: number) => x.toLocaleString(locale);
  const q = filter.trim();
  const editions = (view?.editions ?? []).filter((e) => !q || languageMatches(e.language, q));
  const listed = all || q ? editions : editions.slice(0, COLLAPSED);

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      {view && (
        <a
          href={pluginPath(view.plugin.key)}
          onClick={(e) => {
            e.preventDefault();
            navigateTo(pluginPath(view.plugin.key));
          }}
          className="text-sm text-primary hover:underline"
        >
          {t("corpusView.back", { plugin: view.plugin.title })}
        </a>
      )}
      {error && <p className="mt-4 text-danger">{error}</p>}
      {!view && !error && <p className="mt-4 text-content-muted">{t("common.loading")}</p>}
      {view && (
        <>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-content">{t("corpusView.title", { corpus: view.corpus.title })}</h1>
          <p className="mt-1 max-w-3xl text-sm text-content-muted">{t("corpusView.lede")}</p>
          {!view.browsable && <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("corpusView.private")}</p>}

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <section className="rounded-2xl border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-content">{t("corpusView.progress")}</h2>
                <div className="flex gap-3 text-xs text-content-muted">
                  <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-primary" />{t("corpusView.translated")}</span>
                  <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-warning" />{t("corpusView.toVerify")}</span>
                  <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-surface-muted" />{t("corpusView.toTranslate")}</span>
                </div>
              </div>
              <input
                type="search"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder={t("corpusView.filter")}
                aria-label={t("corpusView.filter")}
                className="mt-3 w-full rounded-lg border bg-surface px-3 py-1.5 text-sm text-content"
              />
              <ul className="mt-3 space-y-1">
                {listed.map((e) => (
                  <li key={e.language} className="grid grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-3 px-2 py-1 text-sm">
                    <span className="min-w-0 break-words text-content">{name(e.language)} <span className="text-xs text-content-subtle">{e.language}</span></span>
                    <Progress edition={e} />
                    <span className="text-right font-mono text-xs text-content-muted">{(e.completion / 100).toLocaleString(locale, { style: "percent", maximumFractionDigits: 1 })}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-content-subtle">
                {t("corpusView.showing", { shown: n(listed.length), total: n(view.editions.length) })}{" "}
                {!all && !q && editions.length > COLLAPSED && (
                  <button type="button" onClick={() => setAll(true)} className="text-primary hover:underline">
                    {t("corpusView.showAll")}
                  </button>
                )}
              </p>
            </section>

            <section className="rounded-2xl border bg-surface p-4">
              <h2 className="font-semibold text-content">{t("corpusView.description")}</h2>
              <p className="mt-2 text-sm text-content">{view.corpus.summary}</p>
              <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusView.citation")}</h3>
              <p className="mt-1 text-xs text-content-muted">{view.corpus.citation}</p>
              <p className="mt-1 text-xs text-content-subtle">{[view.corpus.licence, view.corpus.version].filter(Boolean).join(" · ")}</p>
            </section>
          </div>

        </>
      )}
    </main>
  );
}
