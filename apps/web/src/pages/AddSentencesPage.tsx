import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { cleanSegmentText, isContributionLanguage, normalizeLanguageTag, PAGE_MAX_LENGTH, SEGMENT_MAX_GRAPHEMES, segmentTextProblem, EDIT_VIEWS, type EditSentence, type EditSentencesResponse, type EditView, type OwnCorpus, type SentencePeople } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { CARD, Confirm, Field, FIELD, NotOpened, PRIMARY, QUIET, SECONDARY } from "../components/editor/parts";
import { TranslationFiles } from "../components/editor/TranslationFiles";
import { BackLink } from "../components/BackLink";
import { Link } from "../components/Link";
import { addSentence, fetchEditSentences, putSentenceBack, removeSentence } from "../lib/corpus-client";
import { dataText, errorText } from "../lib/data-texts";
import { HttpError } from "../lib/http-error";
import { useLanguageName } from "../lib/language-names";
import { useOwnLanguages } from "../lib/own-languages";
import { usePageTitle } from "../lib/page-title";
import { corpusPath, docsPath, teachPath, translatePath } from "../lib/routes";

const oneLine = (text: string) => text.replace(/[\n\r\u2028\u2029]+/g, " ");

/** The sentences of a corpus of one's own: found, added (ADR-0038), rewritten, taken out and put back (ADR-0041). */
export function AddSentencesPage({ corpus }: { corpus: string }) {
  const { t, i18n } = useTranslation();
  const { agent } = useSession();
  const own = useOwnLanguages();
  const languages = [...new Set([normalizeLanguageTag(i18n.language), ...own])].filter(isContributionLanguage).slice(0, 5).join(",");
  const [view, setView] = useState<EditView>("all");
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<EditSentencesResponse | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const latest = useRef(0);
  usePageTitle(t("addSentences.title"), found && dataText(found.corpus.title), t("nav.teach"));

  // Only the last question asked is answered. `after`: more of the same list.
  const load = useCallback(async (after = 0) => {
    const turn = ++latest.current;
    if (!agent) return setFound(null);
    try {
      const next = await fetchEditSentences(agent, corpus, { view, search, after, languages: languages.split(",") });
      if (turn !== latest.current) return;
      setFound((old) => {
        if (!after || !old) return next;
        const here = new Set(old.sentences.map((s) => s.address));
        return { ...next, sentences: [...old.sentences, ...next.sentences.filter((s) => !here.has(s.address))] };
      });
      setFailure(null);
    } catch (err) {
      if (turn === latest.current) setFailure(err as Error);
    }
  }, [agent, corpus, view, search, languages]);
  useEffect(() => void load(), [load]);

  const code = failure instanceof HttpError ? failure.status : 0;
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <BackLink href={teachPath()} to={t("nav.teach")} />
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("addSentences.title")}</h1>
      {!found ? (
        failure && (code === 403 || code === 404) ? (
          <p role="alert" className="mt-4 text-content">{t("addSentences.notYours")}</p>
        ) : (
          <NotOpened state={{ status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: 0 }} onRetry={() => void load()} logIn={t("addSentences.logIn")} />
        )
      ) : (
        <>
          <p className="mt-1 break-words text-content-muted">
            <Link href={corpusPath(corpus)} className="text-primary hover:underline">{dataText(found.corpus.title)}</Link>
          </p>
          <details className="mt-5">
            <summary className="cursor-pointer text-xl font-semibold text-content">{t("addSentences.add")}</summary>
            <SentenceForm corpus={found.corpus} onAdded={load} />
          </details>
          <details className="mt-3">
            <summary className="cursor-pointer text-xl font-semibold text-content">{t("translationFiles.title")}</summary>
            <TranslationFiles corpus={found.corpus} onWritten={load} />
          </details>
          <SentenceList
            found={found} view={view} failure={failure} onView={setView} onSearch={setSearch} onMore={() => load(found.sentences.length)}
            onGone={(address) => setFound((old) => old && { ...old, total: old.total - 1, sentences: old.sentences.filter((s) => s.address !== address) })}
          />
        </>
      )}
      <p className="mt-6 text-sm text-content-muted">
        {t("addSentences.about")} <Link href={docsPath("corpus-format")} className="text-primary hover:underline">{t("addSentences.moreAbout")}</Link>
      </p>
    </main>
  );
}

function SentenceForm({ corpus, onAdded }: { corpus: OwnCorpus; onAdded: () => Promise<void> }) {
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
    <form onSubmit={(e) => void send(e)} className={`${CARD} mt-3 space-y-4`}>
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

/** How long to wait after a letter before searching. */
const SEARCH_WAIT_MS = 300;

function SentenceList({ found: { corpus, sentences, total }, view, failure, onView, onSearch, onMore, onGone }: {
  found: EditSentencesResponse; view: EditView; failure: Error | null;
  onView: (view: EditView) => void; onSearch: (text: string) => void; onMore: () => Promise<void>; onGone: (address: number) => void;
}) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const timer = setTimeout(() => onSearch(typed.trim()), SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  }, [typed, onSearch]);

  /** `2 versions written, 3 votes for`: only what there is. */
  const figures = (p: SentencePeople) => (["written", "for", "against", "comments"] as const).filter((k) => p[k])
    .map((k) => t(`addSentences.figures.${k}`, { count: p[k], n: p[k].toLocaleString(i18n.language) })).join(", ");

  const move = async (s: EditSentence) => {
    if (!agent || busy) return;
    setBusy(true);
    setError(null);
    setDone("");
    try {
      await (view === "removed" ? putSentenceBack : removeSentence)(agent, corpus.key, s.address);
      onGone(s.address);
      setDone(t(view === "removed" ? "addSentences.back" : "addSentences.removed", { text: s.text }));
      heading.current?.focus({ preventScroll: true });
    } catch (err) {
      setError(t("addSentences.failed", { message: errorText(err) }));
    }
    setBusy(false);
  };

  return (
    <section aria-labelledby="corpus-sentences" className="mt-6">
      <h2 id="corpus-sentences" ref={heading} tabIndex={-1} className="text-xl font-semibold text-content outline-none">{t("addSentences.list")}</h2>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label={t("addSentences.search")} note={t("addSentences.searchNote")}>
          {(id, noteId) => <input id={id} aria-describedby={noteId} type="search" value={typed} maxLength={PAGE_MAX_LENGTH} onChange={(e) => setTyped(e.target.value)} className={FIELD} />}
        </Field>
        <Field label={t("addSentences.show")}>
          {(id) => (
            <select id={id} value={view} onChange={(e) => onView(e.target.value as EditView)} className={FIELD}>
              {EDIT_VIEWS.map((v) => <option key={v} value={v}>{t(`addSentences.views.${v}`)}</option>)}
            </select>
          )}
        </Field>
      </div>
      <p className="mt-3 text-sm text-content-muted">{total ? t("addSentences.count", { count: total, n: total.toLocaleString(i18n.language) }) : t("addSentences.none")}</p>
      <p role="status" className="break-words text-sm text-content">{done}</p>
      {(error ?? failure) && <p role="alert" className="mt-2 text-sm text-danger">{error ?? t("addSentences.failed", { message: errorText(failure!) })}</p>}
      <ul className="mt-2 space-y-3">
        {sentences.map((s) => (
          <li key={`${view}-${s.address}`} className={CARD}>
            <p lang={corpus.sourceLanguage} dir="auto" className="break-words text-content">{s.text}</p>
            {Object.entries(s.translations).map(([l, text]) => (
              <p key={l} className="mt-1 break-words text-sm text-content-muted">
                {name(l)}: <bdi lang={l}>{text}</bdi>
              </p>
            ))}
            {s.people.length > 0 && (
              <ul aria-label={t("addSentences.people")} className="mt-2 space-y-0.5 border-s-2 ps-3 text-sm text-content">
                {s.people.map((p) => <li key={p.language}>{name(p.language)}: {figures(p)}</li>)}
              </ul>
            )}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-content-muted">
              {s.page && <span className="min-w-0 break-words">{s.page}</span>}
              {view === "removed" ? (
                <button type="button" disabled={busy} aria-label={t("addSentences.putBackLabel", { text: s.text })} onClick={() => void move(s)} className={SECONDARY}>{t("addSentences.putBack")}</button>
              ) : (
                <>
                  <Link href={translatePath("write", corpus.sourceLanguage, corpus.key, { sentence: { corpus: corpus.key, address: s.address }, fix: true })} aria-label={t("addSentences.editLabel", { text: s.text })} className={QUIET}>{t("addSentences.edit")}</Link>
                  <Confirm label={t("addSentences.remove")} name={t("addSentences.removeLabel", { text: s.text })} question={t(s.people.length ? "addSentences.removeContributed" : "addSentences.removeConfirm")} onConfirm={() => void move(s)} />
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
      {total > sentences.length && <button type="button" disabled={busy} onClick={() => void onMore()} className={`mt-4 ${SECONDARY}`}>{t("addSentences.more")}</button>}
    </section>
  );
}
