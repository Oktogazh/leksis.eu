import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { cleanSegmentText, isContributionLanguage, normalizeLanguageTag, PAGE_MAX_LENGTH, SEGMENT_MAX_GRAPHEMES, segmentTextProblem, type AddedSentencesResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { CARD, Confirm, Field, FIELD, NotOpened, PRIMARY } from "../components/editor/parts";
import { Link } from "../components/Link";
import { addSentence, fetchAdded, removeAdded } from "../lib/corpus-client";
import { dataText, errorText } from "../lib/data-texts";
import { HttpError } from "../lib/http-error";
import { useLanguageName } from "../lib/language-names";
import { useOwnLanguages } from "../lib/own-languages";
import { usePageTitle } from "../lib/page-title";
import { corpusPath, docsPath, teachPath } from "../lib/routes";

const oneLine = (text: string) => text.replace(/[\n\r\u2028\u2029]+/g, " ");

/** Adding sentences to a corpus of one's own, one after the other (ADR-0038). */
export function AddSentencesPage({ corpus }: { corpus: string }) {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [added, setAdded] = useState<AddedSentencesResponse | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  usePageTitle(t("addSentences.title"), added && dataText(added.corpus.title), t("nav.teach"));

  const load = useCallback(async () => {
    if (!agent) return setAdded(null);
    try {
      setAdded(await fetchAdded(agent, corpus));
      setFailure(null);
    } catch (err) {
      setFailure(err as Error);
    }
  }, [agent, corpus]);
  useEffect(() => void load(), [load]);

  const code = failure instanceof HttpError ? failure.status : 0;
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <Link href={teachPath()} className="text-sm text-primary hover:underline">{t("teach.back")}</Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-content">{t("addSentences.title")}</h1>
      {!added ? (
        failure && (code === 403 || code === 404) ? (
          <p role="alert" className="mt-4 text-content">{t("addSentences.notYours")}</p>
        ) : (
          <NotOpened state={{ status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: 0 }} onRetry={() => void load()} logIn={t("addSentences.logIn")} />
        )
      ) : (
        <>
          <p className="mt-1 break-words text-content-muted">
            <Link href={corpusPath(corpus)} className="text-primary hover:underline">{dataText(added.corpus.title)}</Link>
          </p>
          <SentenceForm corpus={added.corpus} onAdded={load} />
          <AddedList added={added} onChange={load} />
        </>
      )}
      <p className="mt-6 text-sm text-content-muted">
        {t("addSentences.about")} <Link href={docsPath("corpus-format")} className="text-primary hover:underline">{t("addSentences.more")}</Link>
      </p>
    </main>
  );
}

function SentenceForm({ corpus, onAdded }: { corpus: AddedSentencesResponse["corpus"]; onAdded: () => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const own = useOwnLanguages();
  const source = corpus.sourceLanguage;
  const languages = [...new Set([normalizeLanguageTag(i18n.language), ...own, ...corpus.languages])].filter((l) => l !== source && isContributionLanguage(l));
  const [text, setText] = useState("");
  const [translation, setTranslation] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [page, setPage] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "added">("idle");
  const [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const into = chosen ?? languages.find((l) => corpus.languages.includes(l)) ?? languages[0];

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (state === "busy" || !agent) return;
    const [clean, other, from] = [text, translation, page].map(cleanSegmentText) as [string, string, string];
    const wrong = segmentTextProblem(clean) ?? (other ? segmentTextProblem(other) : null) ?? (from ? segmentTextProblem(from) : null);
    if (wrong) {
      setState("idle");
      return setError(t(`addSentences.problem.${wrong}`));
    }
    setState("busy");
    setError(null);
    try {
      await addSentence(agent, corpus.key, { text: clean, ...(other && into && { translations: { [into]: other } }), ...(from && { page: from }) });
    } catch (err) {
      setState("idle");
      return setError(err instanceof HttpError && err.status === 409 ? t("addSentences.twice") : t("addSentences.failed", { message: errorText(err) }));
    }
    // The page stays: the next sentence mostly comes from the same one.
    setText("");
    setTranslation("");
    setState("added");
    field.current?.focus();
    await onAdded();
  };
  const typing = (set: (value: string) => void) => (value: string) => {
    set(oneLine(value));
    if (state === "added") setState("idle");
  };

  return (
    <form onSubmit={(e) => void send(e)} className={`${CARD} mt-5 space-y-4`}>
      <Field label={t("addSentences.text", { language: name(source) })}>
        {(id) => <textarea id={id} ref={field} rows={2} lang={source} dir="auto" required value={text} maxLength={SEGMENT_MAX_GRAPHEMES} onChange={(e) => typing(setText)(e.target.value)} className={`${FIELD} scroll-mt-12`} />}
      </Field>
      {into && (
        <>
          <Field label={t("addSentences.into")}>
            {(id) => (
              <select id={id} value={into} onChange={(e) => setChosen(e.target.value)} className={FIELD}>
                {languages.map((l) => <option key={l} value={l}>{name(l)}</option>)}
              </select>
            )}
          </Field>
          <Field label={t("addSentences.translation", { language: name(into) })} note={t("addSentences.translationNote")}>
            {(id, noteId) => <textarea id={id} aria-describedby={noteId} rows={2} lang={into} dir="auto" value={translation} maxLength={SEGMENT_MAX_GRAPHEMES} onChange={(e) => typing(setTranslation)(e.target.value)} className={FIELD} />}
          </Field>
        </>
      )}
      <Field label={t("addSentences.page")} note={t("addSentences.pageNote")}>
        {(id, noteId) => <input id={id} aria-describedby={noteId} value={page} maxLength={PAGE_MAX_LENGTH} onChange={(e) => typing(setPage)(e.target.value)} className={FIELD} />}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={state === "busy" || !text.trim()} className={PRIMARY}>{t("addSentences.send")}</button>
        <p role="status" className="text-sm text-content-muted">{state === "busy" ? t("addSentences.sending") : state === "added" ? t("addSentences.sent") : ""}</p>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </form>
  );
}

function AddedList({ added: { corpus, sentences, total }, onChange }: { added: AddedSentencesResponse; onChange: () => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  if (!total) return null;
  const remove = async (address: number) => {
    if (!agent) return;
    setError(null);
    try {
      await removeAdded(agent, corpus.key, address);
      heading.current?.focus({ preventScroll: true });
    } catch (err) {
      setError(err instanceof HttpError && err.status === 409 ? t("addSentences.kept") : t("addSentences.failed", { message: errorText(err) }));
    }
    await onChange();
  };
  return (
    <section aria-labelledby="added-sentences" className="mt-6">
      <h2 id="added-sentences" ref={heading} tabIndex={-1} className="text-xl font-semibold text-content outline-none">{t("addSentences.list")}</h2>
      <p className="text-sm text-content-muted">
        {t("addSentences.count", { count: total, n: total.toLocaleString(i18n.language) })}
        {total > sentences.length && ` ${t("addSentences.last", { n: sentences.length })}`}
      </p>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-2 space-y-3">
        {sentences.map((s) => (
          <li key={s.address} className={CARD}>
            <p lang={corpus.sourceLanguage} dir="auto" className="break-words text-content">{s.text}</p>
            {Object.entries(s.translations).map(([l, text]) => (
              <p key={l} className="mt-1 break-words text-sm text-content-muted">
                {name(l)}: <bdi lang={l}>{text}</bdi>
              </p>
            ))}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-content-muted">
              {s.page && <span className="min-w-0 break-words">{s.page}</span>}
              {s.removable ? (
                <Confirm label={t("addSentences.remove")} name={t("addSentences.removeLabel", { text: s.text })} question={t("addSentences.removeConfirm")} onConfirm={() => void remove(s.address)} />
              ) : (
                <span>{t("addSentences.kept")}</span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
