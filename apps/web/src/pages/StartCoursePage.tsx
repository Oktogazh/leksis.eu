import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { COURSE_ID_RE, COURSE_LIMITS, isValidLanguageTag, normalizeLanguageTag, type OwnCoursesResponse, type StartRefused } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { Field, FIELD, NotOpened, PRIMARY, QUIET, SECONDARY, TagInput } from "../components/editor/parts";
import { Link } from "../components/Link";
import { addressFrom } from "../lib/course-address";
import { errorText } from "../lib/data-texts";
import type { DraftState } from "../lib/draft-sync";
import { fetchOwnCourses, startCourse } from "../lib/editor-client";
import { HttpError } from "../lib/http-error";
import { useLanguageName } from "../lib/language-names";
import { usePageTitle } from "../lib/page-title";
import { editPath, navigateTo, storePath } from "../lib/routes";

/** What a course needs to exist. The editor, on an empty draft, does the rest. */
export function StartCoursePage() {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [own, setOwn] = useState<OwnCoursesResponse | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  usePageTitle(t("start.title"), t("nav.store"));

  const load = useCallback(async () => {
    setOwn(null);
    setFailure(null);
    if (!agent) return;
    try {
      setOwn(await fetchOwnCourses(agent));
    } catch (err) {
      setFailure(err as Error);
    }
  }, [agent]);
  useEffect(() => void load(), [load]);

  const state: DraftState<never> = {
    status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: failure instanceof HttpError ? failure.status : 0,
  };
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <Link href={storePath()} className="text-sm text-primary hover:underline">
        {t("store.back")}
      </Link>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-content">{t("start.title")}</h1>
      {!own ? (
        <NotOpened state={state} onRetry={() => void load()} logIn={t("start.logIn")} />
      ) : own.mayStart ? (
        <StartForm />
      ) : (
        <p className="mt-4 text-content">{t("start.notAllowed")}</p>
      )}
    </main>
  );
}

function StartForm() {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [title, setTitle] = useState("");
  const [teaches, setTeaches] = useState("");
  const [texts, setTexts] = useState<string[]>(() => {
    const tag = normalizeLanguageTag(i18n.language);
    return isValidLanguageTag(tag) ? [tag] : [];
  });
  const [added, setAdded] = useState("");
  /** Null: made from the title. */
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; own: string | null } | null>(null);
  const said = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (error) said.current?.focus();
  }, [error]);

  const address = typed ?? addressFrom(title);
  const badAddress = address !== "" && !COURSE_ID_RE.test(address);
  // A language written and not added yet is meant all the same.
  const textLanguages = added && !texts.includes(added) ? [...texts, added] : texts;
  const ready = title.trim() !== "" && teaches !== "" && textLanguages.length > 0 && address !== "" && !badAddress;

  const add = () => {
    setTexts(textLanguages);
    setAdded("");
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!agent || !ready || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { plugin } = await startCourse(agent, { plugin: address, title, teaches, textLanguages });
      navigateTo(editPath(plugin));
      window.scrollTo(0, 0);
    } catch (err) {
      const mine = err instanceof HttpError && (err.body as StartRefused | null)?.own;
      setError({ text: errorText(err), own: mine ? address : null });
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="mt-3 space-y-5">
      <p className="text-content">{t("start.intro")}</p>
      <Field label={t("editor.titleField")} note={t("editor.titleNote")}>
        {(id, noteId) => (
          <input id={id} aria-describedby={noteId} required lang={textLanguages[0]} value={title} maxLength={COURSE_LIMITS.title} onChange={(e) => setTitle(e.target.value)} className={FIELD} />
        )}
      </Field>
      <Field label={t("editor.teaches")} note={t("editor.teachesNote")}>
        {(id, noteId) => <TagInput id={id} noteId={noteId} value={teaches} onChange={setTeaches} />}
      </Field>
      <div className="space-y-2">
        <Field label={t("start.texts")} note={t("start.textsNote")}>
          {(id, noteId) => (
            <div className="space-y-2">
              {texts.length > 0 && (
                <ul className="flex flex-wrap gap-2">
                  {texts.map((tag) => (
                    <li key={tag} className="flex items-center rounded-lg border pl-3 text-sm text-content">
                      {name(tag)}
                      <button type="button" aria-label={t("editor.removeLanguage", { language: name(tag) })} onClick={() => setTexts(texts.filter((l) => l !== tag))} className={QUIET}>
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-start gap-3">
                <TagInput id={id} noteId={noteId} value={added} onChange={setAdded} />
                <button type="button" disabled={!added || texts.includes(added)} onClick={add} className={SECONDARY}>
                  {t("editor.addLanguageButton")}
                </button>
              </div>
            </div>
          )}
        </Field>
      </div>
      <Field label={t("start.address")} note={badAddress ? t("start.addressInvalid") : t("start.addressNote")}>
        {(id, noteId) => (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-mono text-sm text-content-muted">leksis.eu/plugins/</span>
            <input
              id={id}
              aria-describedby={noteId}
              aria-invalid={badAddress}
              required
              value={address}
              maxLength={64}
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              onChange={(e) => {
                setTyped(e.target.value);
                setError(null);
              }}
              className={`${FIELD} min-w-0 flex-1 basis-56 font-mono`}
            />
          </div>
        )}
      </Field>
      <div ref={said} tabIndex={-1} className="outline-none">
        {error && (
          <p role="alert" className="text-danger">
            {t("start.error", { message: error.text })}{" "}
            {error.own && (
              <Link href={editPath(error.own)} className="text-primary underline">
                {t("start.openOwn")}
              </Link>
            )}
          </p>
        )}
      </div>
      <button type="submit" disabled={!ready || busy} className={PRIMARY}>
        {t(busy ? "start.starting" : "start.submit")}
      </button>
    </form>
  );
}
