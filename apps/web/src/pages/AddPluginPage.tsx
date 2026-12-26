import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { IMPORT_MAX_BYTES, type ImportCorpusResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { BackLink } from "../components/BackLink";
import { CARD, Field, FIELD, NotOpened, PRIMARY, SECONDARY } from "../components/editor/parts";
import { Link } from "../components/Link";
import { importCorpus } from "../lib/corpus-client";
import { errorText } from "../lib/data-texts";
import { fetchOwnCourses } from "../lib/editor-client";
import { useLanguageName } from "../lib/language-names";
import { usePageTitle } from "../lib/page-title";
import { addSentencesPath, docsPath, pluginPath, teachPath } from "../lib/routes";

/** Bringing in a plugin of sentences from its files (ADR-0042). */
export function AddPluginPage() {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [may, setMay] = useState<boolean | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  usePageTitle(t("addPlugin.title"), t("nav.teach"));

  const load = useCallback(() => {
    setMay(null);
    setFailure(null);
    if (!agent) return;
    let stale = false;
    fetchOwnCourses(agent).then((o) => !stale && setMay(o.mayStart), (err: Error) => !stale && setFailure(err));
    return () => {
      stale = true;
    };
  }, [agent]);
  useEffect(load, [load]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <BackLink href={teachPath()} to={t("nav.teach")} />
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("addPlugin.title")}</h1>
      {may === null ? (
        <NotOpened state={{ status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: 0 }} onRetry={load} logIn={t("addPlugin.logIn")} />
      ) : may ? (
        <Files />
      ) : (
        <p className="mt-4 text-content">{t("addPlugin.notAllowed")}</p>
      )}
    </main>
  );
}

function Files() {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [files, setFiles] = useState<Record<string, string> | null>(null);
  const [found, setFound] = useState<ImportCorpusResponse | null>(null);
  const [busy, setBusy] = useState<"checking" | "adding" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (these: Record<string, string>, check: boolean) => {
    if (!agent) return;
    setBusy(check ? "checking" : "adding");
    setError(null);
    try {
      setFound(await importCorpus(agent, these, check));
    } catch (err) {
      setError(t("addPlugin.failed", { message: errorText(err) }));
    }
    setBusy(null);
  };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const field = e.target;
    const chosen = [...(field.files ?? [])];
    if (!chosen.length) return;
    setFiles(null);
    setFound(null);
    setError(null);
    const wanted = chosen.filter((f) => f.name === "manifest.json" || f.name.endsWith(".jsonl"));
    if (!wanted.some((f) => f.name === "manifest.json")) setError(t("addPlugin.noManifest"));
    else if (wanted.reduce((n, f) => n + f.size, 0) > IMPORT_MAX_BYTES * 0.9) setError(t("addPlugin.tooLarge"));
    else {
      try {
        const read = Object.fromEntries(await Promise.all(wanted.map(async (f) => [f.name, await f.text()] as const)));
        setFiles(read);
        await send(read, true);
      } catch {
        setError(t("addPlugin.unreadable"));
      }
    }
    // The same files, corrected, can be chosen again.
    field.value = "";
  };

  const corpus = found?.corpus;
  const number = (n: number) => n.toLocaleString(i18n.language);
  return (
    <>
      <p className="mt-2 max-w-2xl text-content-muted">
        {t("addPlugin.intro")} <Link href={docsPath("corpus-format")} className="text-primary hover:underline">{t("addPlugin.format")}</Link>
      </p>
      <div className="mt-5">
        <Field label={t("addPlugin.files")} note={t("addPlugin.filesNote")}>
          {(id, noteId) => <input id={id} aria-describedby={noteId} type="file" multiple accept=".json,.jsonl" disabled={busy !== null} onChange={(e) => void choose(e)} className={FIELD} />}
        </Field>
      </div>
      <p role="status" className="mt-3 text-sm text-content-muted">{busy ? t(`addPlugin.${busy}`) : ""}</p>
      {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
      {found && (
        <section aria-label={corpus?.title ?? t("addPlugin.problems")} className={`${CARD} mt-4 space-y-3`}>
          {corpus && (
            <div>
              <h2 className="break-words text-xl font-semibold text-content">{corpus.title}</h2>
              <p className="break-words text-sm text-content-muted">
                {t("addPlugin.version", { version: corpus.version })} · {t("addPlugin.sentences", { count: corpus.sentences, n: number(corpus.sentences) })} · {corpus.languages.map((l) => name(l)).join(", ")}
              </p>
            </div>
          )}
          {found.errors.length > 0 && (
            <div role="alert">
              <p className="text-content">{t("addPlugin.problems")}</p>
              <ul lang="en" className="mt-1 list-disc space-y-1 ps-5 text-sm text-danger">{found.errors.map((e) => <li key={e} className="break-words">{e}</li>)}</ul>
            </div>
          )}
          {found.warnings.length > 0 && (
            <details className="text-sm text-content-muted">
              <summary className="cursor-pointer">{t("addPlugin.partial")}</summary>
              <ul lang="en" className="mt-1 list-disc space-y-1 ps-5">{found.warnings.map((w) => <li key={w} className="break-words">{w}</li>)}</ul>
            </details>
          )}
          {corpus && found.written ? (
            <>
              <p role="status" className="text-content">{t("addPlugin.done")}</p>
              <div className="flex flex-wrap gap-2">
                <Link href={addSentencesPath(corpus.key)} className={PRIMARY}>{t("teach.editSentences")}</Link>
                <Link href={pluginPath(corpus.plugin)} className={SECONDARY}>{t("addPlugin.see")}</Link>
              </div>
            </>
          ) : (
            corpus && files && !found.errors.length && (
              <>
                <p className="text-sm text-content">{t(found.replaces ? "addPlugin.replaces" : corpus.visibility === "public" ? "addPlugin.public" : "addPlugin.private")}</p>
                <button type="button" disabled={busy !== null} onClick={() => void send(files, false)} className={PRIMARY}>{t(found.replaces ? "addPlugin.replace" : "addPlugin.add")}</button>
              </>
            )
          )}
        </section>
      )}
    </>
  );
}
