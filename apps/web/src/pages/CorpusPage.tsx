import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { normalizeLanguageTag, type CorpusViewResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { BackLink } from "../components/BackLink";
import { DifficultiesText, EditLevels, LevelsText } from "../components/CorpusLevels";
import { EditionBar, LanguagePicker } from "../components/LanguagePicker";
import { Link } from "../components/Link";
import { PluginPeople } from "../components/PluginPeople";
import { SentenceTable } from "../components/SentenceTable";
import { TranslationsStatus } from "../components/TranslationsStatus";
import { setClosed } from "../lib/corpus-client";
import { dataText, errorText } from "../lib/data-texts";
import { useLanguageName } from "../lib/language-names";
import { fetchCorpus, HttpError } from "../lib/learn-client";
import { licenceName, progressOf, workIn, sentenceRange } from "../lib/own-languages";
import { corpusPath, pluginPath, storePath, translatePath } from "../lib/routes";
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
      (err: Error) => !stale && setError(err instanceof HttpError && err.status === 404 ? t("corpusView.notFound") : errorText(err)),
    );
    return () => {
      stale = true;
    };
  }, [corpusKey, t]);

  const name = useLanguageName();
  usePageTitle(view && language ? name(normalizeLanguageTag(language)) : null, view && dataText(view.corpus.title), t("nav.store"));

  // A plugin that is only this corpus has nothing to go back to: Plugins then, as long as the corpus is not read too.
  const back = view && language ? { href: corpusPath(corpusKey), title: dataText(view.corpus.title) } : !view || view.plugin.title === view.corpus.title ? { href: storePath(), title: t("nav.store") } : { href: pluginPath(view.plugin.key), title: dataText(view.plugin.title) };

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <BackLink href={back.href} to={back.title} />
      {error && <p className="text-danger">{error}</p>}
      {!view && !error && <p className="text-content-muted">{t("common.loading")}</p>}
      {view && (language ? <InLanguage view={view} language={normalizeLanguageTag(language)} /> : <Overview view={view} onChanged={(change) => setView({ ...view, corpus: { ...view.corpus, ...change } })} />)}
    </main>
  );
}

function Overview({ view, onChanged }: { view: CorpusViewResponse; onChanged: (change: Partial<CorpusViewResponse["corpus"]>) => void }) {
  const { t, i18n } = useTranslation();
  const { corpus } = view;
  const { least, most } = sentenceRange(view.editions);
  const n = (x: number) => x.toLocaleString(i18n.language);
  const licence = corpus.licence && licenceName(corpus.licence);
  const { did } = useSession();
  const isOwner = did !== null && did === view.plugin.ownerDID;
  const mayEdit = isOwner || (did !== null && !!view.plugin.maintainers?.includes(did));
  const played = corpus.purpose !== "reference";
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight text-content">{dataText(corpus.title)}</h1>
      <p className="mt-1 text-content-muted">{least === most ? t("corpusView.lede", { count: most }) : t("corpusView.ledeRange", { least: n(least), most: n(most) })}</p>
      {!view.browsable && <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("corpusView.private")}</p>}
      {view.browsable && corpus.closed && !isOwner && <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("translating.refused.closed")}</p>}
      <div className="mt-4">
        <TranslationsStatus />
      </div>
      <div className="mt-4 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <LanguagePicker view={view} />
        <section className="rounded-2xl border bg-surface p-4 sm:p-5">
          <h2 className="font-semibold text-content">{t("corpusView.description")}</h2>
          <p className="mt-2 text-sm text-content">{dataText(corpus.summary)}</p>
          <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusView.citation")}</h3>
          <p className="mt-1 break-words text-xs text-content-muted">{dataText(corpus.citation)}</p>
          <p className="mt-1 text-xs text-content-subtle">{[licence && licence.name, corpus.version].filter(Boolean).join(" · ")}</p>
          <p className="mt-1 text-xs text-content-muted"><PluginPeople plugin={view.plugin} link /></p>
          {played && (
            <>
              <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusLevels.levels")}</h3>
              <p className="mt-1 text-sm text-content"><LevelsText corpus={corpus} /></p>
              <h3 className="mt-4 text-sm font-semibold text-content">{t("corpusLevels.difficulties")}</h3>
              <p className="mt-1 text-sm text-content"><DifficultiesText corpus={corpus} /></p>
              {!!corpus.difficultyBands?.length && (
                <ul className="mt-1 text-sm text-content-muted">
                  {corpus.difficultyBands.map((b) => <li key={`${b.label} ${b.from}`}>{t("corpusLevels.band", { name: b.label, from: n(b.from), to: n(b.to) })}</li>)}
                </ul>
              )}
              {mayEdit && <EditLevels key={corpus.key} corpus={corpus.key} levels={corpus.levels ?? null} onChanged={(levels) => onChanged({ levels })} />}
            </>
          )}
          {isOwner && <OwnerControls corpus={corpus.key} closed={corpus.closed} onClosed={(closed) => onChanged({ closed })} />}
        </section>
      </div>
    </>
  );
}

/** Closing the corpus to changes, and opening it again. Its owner alone sees it. */
function OwnerControls({ corpus, closed, onClosed }: { corpus: string; closed: boolean; onClosed: (closed: boolean) => void }) {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function toggle() {
    if (!agent) return;
    setBusy(true);
    setError("");
    try {
      await setClosed(agent, corpus, !closed);
      onClosed(!closed);
    } catch (err) {
      setError(t("choosing.settleError", { message: errorText(err) }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-4 border-t pt-4">
      <h3 className="text-sm font-semibold text-content">{t("choosing.owner")}</h3>
      <p className="mt-1 text-sm text-content-muted">{t(closed ? "choosing.closedNow" : "choosing.openNow")}</p>
      <button type="button" disabled={busy} onClick={() => void toggle()} className="mt-2 rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50">
        {t(closed ? "choosing.reopen" : "choosing.close")}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function InLanguage({ view, language }: { view: CorpusViewResponse; language: string }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  const { corpus } = view;
  const edition = view.editions.find((e) => e.language === language);
  const progress = edition && progressOf(edition);
  const todo = workIn(edition);
  const mayTranslate = view.browsable && !(corpus.closed && did !== view.plugin.ownerDID);
  const n = (x: number) => x.toLocaleString(i18n.language);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-2xl font-semibold tracking-tight text-content sm:text-3xl">
            <bdi>{name(language)}</bdi>
          </h1>
          {language === corpus.sourceLanguage && <p className="mt-1 text-sm text-content-muted">{t("corpusView.source")}</p>}
          {edition && progress && (
            <div className="mt-2 max-w-md">
              <EditionBar edition={edition} />
              <p className="mt-1 text-sm text-content-muted">{t("translating.progress", { done: n(progress.done), total: n(progress.total) })}</p>
            </div>
          )}
          {!edition && <p className="mt-1 text-sm text-content-muted">{t("corpusView.absent")}</p>}
        </div>
        {mayTranslate && todo && (
          <Link href={translatePath(todo, language, corpus.key)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
            {t(todo === "judge" ? "translating.judge" : "store.translate")}
          </Link>
        )}
      </div>
      {view.browsable ? <SentenceTable view={view} language={language} mayTranslate={mayTranslate} /> : <p className="mt-4 rounded-lg bg-surface-muted p-3 text-sm text-content">{t("corpusView.private")}</p>}
    </>
  );
}
