import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { declareSpelling } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { latestLanguageRecord, publishLanguageRecord } from "../lib/language-record";
import { spellingDraft, spellingFrom, spellingProblems, type SpellingDraft } from "../lib/spelling-draft";
import { Dialog } from "./Dialog";
import { FIELD, Field } from "./editor/parts";
import { LeaveOrPublish } from "./LeaveOrPublish";

const written = (spelling: unknown) => JSON.stringify(spelling ?? null);

/** Say what a letter is in a language: a new version of its record, on the editor's own PDS, where only that changes (ADR-0037). */
export function SpellingDialog({ tag, languageName, onClose, onPublished }: { tag: string; languageName: string; onClose: () => void; onPublished: (uri: string) => void }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const [loading, setLoading] = useState(true);
  /** The spelling of the record this started from, as written there, and the form it gave; null when it could not be read. */
  const [start, setStart] = useState<{ record: string; draft: SpellingDraft } | null>(null);
  const [draft, setDraft] = useState<SpellingDraft | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let stale = false;
    latestLanguageRecord(agent && did ? { agent, did } : null, tag)
      .catch((err: unknown) => {
        console.error("could not load the language record:", err);
        return null;
      })
      .then((record) => {
        if (stale) return;
        if (record) {
          const now = spellingDraft(record.spelling, tag);
          setStart({ record: written(record.spelling), draft: now });
          setDraft(now);
        }
        setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [tag, did]);

  const changed = !!start && !!draft && written(spellingFrom(draft)) !== written(spellingFrom(start.draft));
  useEffect(() => {
    if (!changed) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changed]);

  const stay = useCallback(() => {
    setLeaving(false);
    requestAnimationFrame(() => cancelButton.current?.focus());
  }, []);
  const close = useCallback(() => {
    if (submitting) return;
    if (!changed) onClose();
    // Asked already: Escape goes back to the form.
    else if (leaving) stay();
    else setLeaving(true);
  }, [submitting, changed, leaving, stay, onClose]);

  const problems = draft ? spellingProblems(draft) : [];

  async function publish() {
    if (submitting || !agent || !did || !start || !draft) return;
    setError("");
    if (problems.length) {
      field.current?.focus();
      return;
    }
    setSubmitting(true);
    try {
      const spelling = spellingFrom(draft);
      // Names, grammar or keyboards published meanwhile are kept, a spelling is not written over.
      const uri = await publishLanguageRecord({ agent, did }, tag, (now) => (written(now.spelling) === start.record ? { ...now, spelling } : null));
      if (uri === null) {
        setError(t("spelling.stale"));
        setSubmitting(false);
        return;
      }
      declareSpelling(tag, spelling);
      onPublished(uri);
    } catch (err) {
      console.error("putRecord (spelling) failed:", err);
      setError(t("grammar.errors.writeFailed"));
      setSubmitting(false);
    }
  }

  return (
    <Dialog title={t("spelling.title", { language: languageName })} onClose={close}>
      <p className="mt-1 text-sm text-content-muted">{t("spelling.intro")}</p>
      {loading ? (
        <p role="status" className="mt-4 text-sm text-content-muted">{t("languageRecord.loading")}</p>
      ) : !draft ? (
        <p role="alert" className="mt-4 text-sm text-content-muted">{t("languageRecord.recordUnavailable")}</p>
      ) : (
        <>
          <div className="mt-4 space-y-4">
            <div>
              <Field label={t("spelling.letters")} note={t("spelling.lettersNote")}>
                {(id, noteId) => (
                  <input
                    ref={field}
                    id={id}
                    value={draft.text}
                    lang={tag}
                    dir="auto"
                    autoCapitalize="none"
                    autoCorrect="off"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={problems.length > 0}
                    aria-describedby={`${noteId}${problems.length ? " spelling-problems" : ""}`}
                    onChange={(e) => setDraft({ ...draft, text: e.target.value })}
                    className={`${FIELD} text-lg`}
                  />
                )}
              </Field>
              <div id="spelling-problems" role="status" className="mt-1 space-y-1 text-sm text-danger empty:hidden">
                {problems.map((p, i) => (
                  <p key={i} className="break-words">
                    {t(`spelling.problem.${p.problem}`, { ...p })}
                  </p>
                ))}
              </div>
            </div>
            <label className="flex items-start gap-3 text-sm text-content">
              <input type="checkbox" checked={draft.capitalNouns} onChange={(e) => setDraft({ ...draft, capitalNouns: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0" />
              <span>
                {t("spelling.capitals")}
                <span className="block text-content-muted">{t("spelling.capitalsNote")}</span>
              </span>
            </label>
          </div>
          {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
          <LeaveOrPublish leaving={leaving && changed} submitting={submitting} changed={changed} cancelButton={cancelButton} onLeave={onClose} onStay={stay} onCancel={close} onPublish={() => void publish()} />
        </>
      )}
    </Dialog>
  );
}
