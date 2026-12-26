import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Agent } from "@atproto/api";
import type { OwnCorpus, OwnCourse, OwnCoursesResponse, PublishedCourse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { NotOpened, PRIMARY, SECONDARY } from "../components/editor/parts";
import { DeleteCorpus } from "../components/editor/DeleteCorpus";
import { Link } from "../components/Link";
import { pickLanguage, pickText } from "../lib/course-client";
import { fetchOwnCorpora } from "../lib/corpus-client";
import { dataText, errorText } from "../lib/data-texts";
import { fetchOwnCourses } from "../lib/editor-client";
import { useLanguageName } from "../lib/language-names";
import { usePageTitle } from "../lib/page-title";
import { addPluginPath, addSentencesPath, corpusPath, docsPath, editPath, learnersPath, previewPath, startCoursePath, versionsPath } from "../lib/routes";

/** The place of those who teach (plan of 25 December, H): one's own courses and corpora, and the way to start a course. */
export function TeachPage() {
  const { t } = useTranslation();
  const { agent } = useSession();
  usePageTitle(t("nav.teach"));
  const [own, setOwn] = useState<OwnCoursesResponse | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(() => {
    setOwn(null);
    setError(null);
    if (!agent) return;
    let stale = false;
    fetchOwnCourses(agent).then((o) => !stale && setOwn(o), (err: Error) => !stale && setError(err));
    return () => {
      stale = true;
    };
  }, [agent]);
  useEffect(load, [load]);
  const none = own && !own.unpublished.length && !own.published.length;

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold tracking-tight text-content">{t("teach.title")}</h1>
        {own?.mayStart && (
          <div className="flex flex-wrap gap-2">
            <Link href={startCoursePath()} className={PRIMARY}>{t("teach.new")}</Link>
            <Link href={addPluginPath()} className={SECONDARY}>{t("teach.addPlugin")}</Link>
          </div>
        )}
      </div>

      {agent && error ? (
        <div role="alert" className="mt-4 space-y-3 text-content">
          <p>{t("teach.error", { message: errorText(error) })}</p>
          <button type="button" onClick={load} className={SECONDARY}>{t("learn.retry")}</button>
        </div>
      ) : (
        !own && <NotOpened state={{ status: "loading", content: null, other: null, message: "", error: null, code: 0 }} onRetry={load} logIn={t("teach.logIn")} />
      )}
      {own && !none && (
        <section aria-labelledby="own-courses" className="mt-5">
          <h2 id="own-courses" className="text-xl font-semibold text-content">{t("teach.own")}</h2>
          <ul className="mt-2 space-y-3">
            {own.unpublished.map((c) => <Course key={c.plugin} course={c} published={null} />)}
            {own.published.map((c) => <Course key={c.plugin} course={c} published={c} onDeleted={load} />)}
          </ul>
        </section>
      )}
      {none && <p className="mt-5 text-content">{t("teach.none")}</p>}
      {agent && <Corpora agent={agent} />}
      {own && !own.mayStart && <p className="mt-3 text-sm text-content-muted">{t("start.notAllowed")}</p>}

      <p className="mt-6 max-w-2xl text-sm text-content-muted">
        {t("teach.lede")} <Link href={docsPath("building-a-course")} className="text-primary hover:underline">{t("teach.how")}</Link>
      </p>
    </main>
  );
}

/** The corpora one brought in: their sentences are edited there (ADR-0038, ADR-0041). Nothing is said to those who have none. */
function Corpora({ agent }: { agent: Agent }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [corpora, setCorpora] = useState<OwnCorpus[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const load = useCallback(() => {
    let stale = false;
    setError(null);
    fetchOwnCorpora(agent).then((r) => !stale && setCorpora(r.corpora), (err: Error) => !stale && setError(err));
    return () => {
      stale = true;
    };
  }, [agent]);
  useEffect(load, [load]);
  if (error) {
    return (
      <div role="alert" className="mt-6 space-y-3 text-content">
        <p>{t("teach.corporaError", { message: errorText(error) })}</p>
        <button type="button" onClick={load} className={SECONDARY}>{t("learn.retry")}</button>
      </div>
    );
  }
  if (!corpora.length) return null;
  return (
    <section aria-labelledby="own-corpora" className="mt-6">
      <h2 id="own-corpora" className="text-xl font-semibold text-content">{t("teach.corpora")}</h2>
      <ul className="mt-2 space-y-3">
        {corpora.map((c) => (
          <li key={c.key} className="rounded-2xl border bg-surface p-4">
            <h3 className="break-words text-lg font-semibold text-content">{dataText(c.title)}</h3>
            <p className="text-sm text-content-muted">{name(c.sourceLanguage)}</p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Link href={addSentencesPath(c.key)} className={PRIMARY}>{t("teach.editSentences")}<span className="sr-only"> {dataText(c.title)}</span></Link>
              <Link href={corpusPath(c.key)} className={SECONDARY}>{t("teach.seeCorpus")}</Link>
              {c.owner !== false && <DeleteCorpus what={{ corpus: c.key }} title={dataText(c.title)} onDeleted={load} />}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Course({ course: { plugin, title, teaches, textLanguages }, published, onDeleted }: { course: OwnCourse; published: PublishedCourse | null; onDeleted?: () => void }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const shown = pickText(title, i18n.language, textLanguages) || plugin;
  const id = `course-${plugin}`;
  const pill = "rounded-full border px-2.5 py-0.5 text-xs";
  return (
    <li aria-labelledby={id} className="rounded-2xl border bg-surface p-4">
      <h3 id={id} lang={Object.keys(title).length ? pickLanguage(title, i18n.language, textLanguages) : undefined} className="break-words text-lg font-semibold text-content">{shown}</h3>
      <p className="break-words text-sm text-content-muted">
        {name(teaches)} · {t("teach.textsIn", { languages: textLanguages.map((l) => name(l)).join(", ") })}
        {published && ` · ${t("teach.learners", { count: published.learners, n: published.learners.toLocaleString(i18n.language) })}`}
      </p>
      <p className="mt-2 flex flex-wrap gap-1.5">
        <span className={`${pill} ${published ? "border-primary bg-primary/10 font-medium text-primary" : "text-content-muted"}`}>{t(published ? "teach.published" : "teach.draft")}</span>
        {published?.changed && <span className={`${pill} text-content`}>{t("teach.changed")}</span>}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link href={editPath(plugin)} className={PRIMARY}>{t("teach.edit")}<span className="sr-only"> {shown}</span></Link>
        <Link href={previewPath(plugin)} className={SECONDARY}>{t("teach.preview")}</Link>
        {published && <Link href={learnersPath(plugin)} className={SECONDARY}>{t("teach.seeLearners")}</Link>}
        {published && <Link href={versionsPath(plugin)} className={SECONDARY}>{t("teach.versions")}</Link>}
        {published && onDeleted && <DeleteCorpus what={{ plugin }} title={shown} onDeleted={onDeleted} />}
      </div>
    </li>
  );
}
