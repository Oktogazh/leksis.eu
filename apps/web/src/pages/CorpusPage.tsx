import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CorpusSegmentsResponse, CorpusViewResponse, EditionSummary } from "@leksis/types";
import { fetchCorpus, fetchCorpusSegments, HttpError, languageName } from "../lib/learn-client";
import { corpusPath, navigateTo, pluginPath } from "../lib/routes";

const PAGE = 25;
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

/** The corpus viewer (ADR-0022 §8): per-language editions, the description range, the addresses. */
export function CorpusPage({ corpusKey, language: initialLanguage }: { corpusKey: string; language: string | null }) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const name = (tag: string) => languageName(tag, locale);
  const [view, setView] = useState<CorpusViewResponse | null>(null);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("");
  const [all, setAll] = useState(false);
  const [language, setLanguage] = useState<string | null>(initialLanguage);
  const [from, setFrom] = useState(1);
  const [page, setPage] = useState<CorpusSegmentsResponse | null>(null);
  const [description, setDescription] = useState<CorpusSegmentsResponse | null>(null);

  useEffect(() => {
    setView(null);
    setError("");
    fetchCorpus(corpusKey)
      .then((v) => {
        setView(v);
        setLanguage((l) => l ?? v.editions.find((e) => e.language !== v.corpus.sourceLanguage)?.language ?? v.corpus.sourceLanguage);
      })
      .catch((err: Error) => setError(err instanceof HttpError && err.status === 404 ? t("corpusView.notFound") : err.message));
  }, [corpusKey, t]);

  // The description range, in the reader's language when an edition has it.
  useEffect(() => {
    if (!view?.browsable || !view.corpus.description) return;
    const [a, b] = view.corpus.description;
    const base = locale.split("-")[0] ?? locale;
    const lang = view.editions.some((e) => e.language === base && e.counts.translated > 0) ? base : view.corpus.sourceLanguage;
    fetchCorpusSegments(corpusKey, lang, a, b - a + 1)
      .then(setDescription)
      .catch(() => setDescription(null));
  }, [view, corpusKey, locale]);

  useEffect(() => {
    if (!view?.browsable || !language) return;
    setPage(null);
    fetchCorpusSegments(corpusKey, language, from, PAGE)
      .then(setPage)
      .catch((err: Error) => setError(err.message));
  }, [view, corpusKey, language, from]);

  function selectLanguage(l: string) {
    setLanguage(l);
    setFrom(1);
    window.history.replaceState(null, "", corpusPath(corpusKey, l));
  }

  const n = (x: number) => x.toLocaleString(locale);
  const q = filter.trim().toLowerCase();
  const editions = (view?.editions ?? []).filter((e) => !q || e.language.includes(q) || name(e.language).toLowerCase().includes(q));
  const listed = all || q ? editions : editions.slice(0, COLLAPSED);
  const total = view?.corpus.addresses ?? 0;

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
                  <li key={e.language}>
                    <button
                      type="button"
                      onClick={() => selectLanguage(e.language)}
                      aria-pressed={e.language === language}
                      className={`grid w-full grid-cols-[9rem_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-lg px-2 py-1 text-left text-sm ${e.language === language ? "bg-primary/10" : "hover:bg-surface-muted"}`}
                    >
                      <span className="truncate text-content">{name(e.language)} <span className="text-xs text-content-subtle">{e.language}</span></span>
                      <Progress edition={e} />
                      <span className="text-right font-mono text-xs text-content-muted">{e.completion}%</span>
                    </button>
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
              <p className="mt-1 text-xs text-content-muted">{t("corpusView.descriptionNote")}</p>
              <p className="mt-2 text-sm text-content">{view.corpus.summary}</p>
              {description && (
                <ol lang={description.language} className="mt-3 list-decimal space-y-2 pl-5 font-serif text-content">
                  {description.rows.map((r) => (
                    <li key={r.address}>{r.text ?? r.source}</li>
                  ))}
                </ol>
              )}
              <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusView.citation")}</h3>
              <p className="mt-1 text-xs text-content-muted">{view.corpus.citation}</p>
              <p className="mt-1 text-xs text-content-subtle">{view.corpus.licence} · {view.corpus.version}</p>
            </section>
          </div>

          {view.browsable && language && (
            <section className="mt-5 rounded-2xl border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-semibold text-content">{t("corpusView.addressesIn", { language: `${name(language)} · ${language}` })}</h2>
                <div className="flex items-center gap-2 text-xs text-content-muted">
                  <button type="button" disabled={from <= 1} onClick={() => setFrom(Math.max(1, from - PAGE))} className="rounded-lg border px-2 py-1 disabled:opacity-40">
                    {t("corpusView.previous")}
                  </button>
                  <span>{t("corpusView.range", { from: n(from), to: n(Math.min(total, from + PAGE - 1)), total: n(total) })}</span>
                  <button type="button" disabled={from + PAGE > total} onClick={() => setFrom(from + PAGE)} className="rounded-lg border px-2 py-1 disabled:opacity-40">
                    {t("corpusView.nextPage")}
                  </button>
                </div>
              </div>
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-content-muted">
                    <tr>
                      <th className="px-2 py-1">{t("corpusView.address")}</th>
                      {language !== view.corpus.sourceLanguage && <th className="px-2 py-1">{t("corpusView.source", { language: view.corpus.sourceLanguage })}</th>}
                      <th className="px-2 py-1">{t("corpusView.segment")}</th>
                      <th className="px-2 py-1">{t("corpusView.state")}</th>
                      <th className="px-2 py-1">{t("corpusView.from")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {!page && (
                      <tr>
                        <td colSpan={5} className="px-2 py-3 text-content-muted">{t("common.loading")}</td>
                      </tr>
                    )}
                    {page?.rows.map((r) => (
                      <tr key={r.address} className="border-t align-top">
                        <td className="px-2 py-2 font-mono text-xs text-content-muted">{String(r.address).padStart(4, "0")}</td>
                        {language !== view.corpus.sourceLanguage && <td lang={view.corpus.sourceLanguage} className="px-2 py-2 text-content-muted">{r.source ?? "—"}</td>}
                        <td lang={language} className="px-2 py-2 text-content">{r.text ?? "—"}</td>
                        <td className="px-2 py-2 text-xs">
                          <span className={r.state === "translated" ? "text-primary" : r.state === "to-verify" ? "text-warning" : "text-content-subtle"}>
                            {t(`corpusView.states.${r.state}`)}
                          </span>
                        </td>
                        <td className="px-2 py-2 font-mono text-xs text-content-muted">{r.from ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </main>
  );
}
