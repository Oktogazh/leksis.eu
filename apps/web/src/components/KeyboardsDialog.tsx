import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  isValidGrammar,
  KEYBOARD_LIMITS,
  LEKSIS_LANGUAGE_COLLECTION,
  migrateGrammar,
  type LeksisLanguageRecord,
} from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { fetchCurrentLanguageRecord } from "../lib/api";
import { fetchLanguageRecord } from "../lib/atproto-record";
import { keyboardDrafts, keyboardOf, keyboardProblems, newKeyboard, rowsOf, type KeyboardDraft } from "../lib/keyboard-draft";
import { keyboardsPublished } from "../lib/language-keyboards";
import { keyboardFor } from "../lib/virtual-keyboard";
import { Dialog } from "./Dialog";
import { FIELD, Field, PRIMARY, QUIET, SECONDARY } from "./editor/parts";
import { VirtualKeyboard } from "./VirtualKeyboard";

/** The record as the network has it now, or null when it cannot be read. */
async function currentRecord(tag: string): Promise<LeksisLanguageRecord | null> {
  const reference = await fetchCurrentLanguageRecord(tag);
  return reference && fetchLanguageRecord(reference.recordURI);
}

const written = (keyboards: unknown) => JSON.stringify(keyboards ?? []);

/** Left by the browser's "back" with changes: found again in this visit, unless the record's own have changed. */
const left = new Map<string, { from: string; drafts: KeyboardDraft[] }>();

const nothing = () => undefined;

/**
 * Edit the on-screen keyboards of a language: a new version of its record, on the editor's own PDS like the names and the
 * grammar, where only they change.
 */
export function KeyboardsDialog({ tag, languageName, onClose, onPublished }: { tag: string; languageName: string; onClose: () => void; onPublished: (uri: string) => void }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const [loading, setLoading] = useState(true);
  /** The keyboards of the record this started from, as written there; null when it could not be read. */
  const [from, setFrom] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<KeyboardDraft[]>([]);
  const [added, setAdded] = useState<number | null>(null);
  const [said, setSaid] = useState("");
  /** Publish was pressed: what is only not written yet is a problem from then on. */
  const [tried, setTried] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const cancelButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let stale = false;
    currentRecord(tag)
      .catch((err: unknown) => {
        console.error("could not load the language record:", err);
        return null;
      })
      .then((record) => {
        if (stale) return;
        if (record) {
          const now = written(record.keyboards);
          const mine = left.get(tag);
          setFrom(now);
          setDrafts(mine?.from === now ? mine.drafts : keyboardDrafts(record.keyboards));
        }
        setLoading(false);
      });
    return () => {
      stale = true;
    };
  }, [tag]);

  const changed = from !== null && written(drafts.map(keyboardOf)) !== from;
  useEffect(() => {
    if (from === null) return;
    if (!changed) {
      left.delete(tag);
      return;
    }
    left.set(tag, { from, drafts });
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [tag, from, changed, drafts]);

  const stay = useCallback(() => {
    setLeaving(false);
    requestAnimationFrame(() => cancelButton.current?.focus());
  }, []);
  const close = useCallback(() => {
    if (submitting) return;
    if (!changed) onClose();
    // Asked already: Escape goes back to the keyboards.
    else if (leaving) stay();
    else setLeaving(true);
  }, [submitting, changed, leaving, stay, onClose]);

  const edit = (id: number, patch: Partial<KeyboardDraft>) => setDrafts((all) => all.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  function move(i: number, to: number) {
    if (to < 0 || to >= drafts.length) return;
    const next = [...drafts];
    next.splice(to, 0, ...next.splice(i, 1));
    setDrafts(next);
    setSaid(t("keyboards.moved", { n: to + 1 }));
  }
  function add() {
    // Declaring one replaces the built-in one, if any: it is where to start from.
    const built = drafts.length ? null : keyboardFor(tag);
    const draft = newKeyboard(built?.map((row) => row.join(" ")));
    setDrafts([...drafts, draft]);
    setAdded(draft.id);
    setTried(false);
  }
  function remove(i: number) {
    setDrafts(drafts.filter((_, j) => j !== i));
    setSaid(t("keyboards.removed", { n: i + 1 }));
    requestAnimationFrame(() => addButton.current?.focus());
  }

  async function publish() {
    if (submitting || !agent || !did) return;
    setTried(true);
    setError("");
    if (drafts.some((d) => keyboardProblems(d).length)) {
      requestAnimationFrame(() => list.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
      return;
    }
    setSubmitting(true);
    try {
      // Read again: names or grammar published meanwhile are kept, keyboards are not written over.
      const record = await currentRecord(tag);
      if (!record) throw new Error("the record can no longer be read");
      if (written(record.keyboards) !== from) {
        setError(t("keyboards.stale"));
        setSubmitting(false);
        return;
      }
      const keyboards = drafts.map(keyboardOf);
      // A grammar in a former shape is brought up to date, or the AppView would refuse the record (ADR-0020).
      const migrated = migrateGrammar(record.grammar);
      const updated: LeksisLanguageRecord = {
        ...record,
        $type: LEKSIS_LANGUAGE_COLLECTION,
        ...(record.grammar !== undefined && isValidGrammar(migrated) ? { grammar: migrated } : {}),
        keyboards,
        createdAt: new Date().toISOString(),
      };
      if (!keyboards.length) delete updated.keyboards;
      const res = await agent.com.atproto.repo.putRecord({ repo: did, collection: LEKSIS_LANGUAGE_COLLECTION, rkey: record.tag, record: { ...updated } });
      left.delete(tag);
      keyboardsPublished(tag, keyboards);
      onPublished(res.data.uri);
    } catch (err) {
      console.error("putRecord (keyboards) failed:", err);
      setError(t("grammar.errors.writeFailed"));
      setSubmitting(false);
    }
  }

  return (
    <Dialog title={t("keyboards.title", { language: languageName })} onClose={close}>
      <p className="mt-1 text-sm text-content-muted">{t("keyboards.intro")}</p>
      {loading ? (
        <p role="status" className="mt-4 text-sm text-content-muted">{t("languageRecord.loading")}</p>
      ) : from === null ? (
        <p role="alert" className="mt-4 text-sm text-content-muted">{t("languageRecord.recordUnavailable")}</p>
      ) : (
        <>
          {drafts.length ? <p id="keyboards-note" className="mt-2 text-sm text-content-muted">{t("keyboards.keysNote")}</p> : <p className="mt-4 text-sm text-content">{t("keyboards.none")}</p>}
          <p role="status" className="sr-only">{said}</p>
          <ol ref={list} className="mt-4 space-y-4">
            {drafts.map((d, i) => {
              const n = i + 1;
              const problems = keyboardProblems(d).filter((p) => tried || p.problem !== "noKey");
              const ofName = problems.some((p) => p.problem === "nameTooLong");
              const ofKeys = problems.length > (ofName ? 1 : 0);
              const rows = rowsOf(d);
              const wrong = `keyboard-problems-${d.id}`;
              return (
                <li key={d.id}>
                  <div role="group" aria-labelledby={`keyboard-${d.id}`} className="space-y-3 rounded-2xl border bg-surface p-3">
                    <div className="flex flex-wrap items-center gap-x-1">
                      <h3 id={`keyboard-${d.id}`} className="mr-auto text-sm font-semibold text-content">
                        {t("keyboards.number", { n })}
                        {i === 0 && drafts.length > 1 && <span className="font-normal text-content-muted"> · {t("keyboards.first")}</span>}
                      </h3>
                      {drafts.length > 1 && (
                        <span className="flex shrink-0">
                          <button type="button" aria-disabled={i === 0} aria-label={t("keyboards.up", { n })} onClick={() => move(i, i - 1)} className="rounded px-3 py-1.5 text-content-muted hover:text-content aria-disabled:opacity-30">
                            ↑
                          </button>
                          <button type="button" aria-disabled={i === drafts.length - 1} aria-label={t("keyboards.down", { n })} onClick={() => move(i, i + 1)} className="rounded px-3 py-1.5 text-content-muted hover:text-content aria-disabled:opacity-30">
                            ↓
                          </button>
                        </span>
                      )}
                      <button type="button" aria-label={t("keyboards.removeLabel", { n })} onClick={() => remove(i)} className={QUIET}>
                        {t("keyboards.remove")}
                      </button>
                    </div>
                    <Field label={t("keyboards.name")}>
                      {(id) => (
                        <input id={id} value={d.name} lang={tag} dir="auto" autoFocus={d.id === added} autoComplete="off" spellCheck={false} aria-invalid={ofName} aria-describedby={ofName ? wrong : undefined} onChange={(e) => edit(d.id, { name: e.target.value })} className={FIELD} />
                      )}
                    </Field>
                    <Field label={t("keyboards.keys")}>
                      {(id) => (
                        <textarea
                          id={id}
                          value={d.text}
                          lang={tag}
                          dir="auto"
                          wrap="off"
                          rows={Math.min(KEYBOARD_LIMITS.rows, Math.max(4, d.text.split("\n").length)) + 1}
                          autoCapitalize="none"
                          autoCorrect="off"
                          autoComplete="off"
                          spellCheck={false}
                          aria-invalid={ofKeys}
                          aria-describedby={`keyboards-note${ofKeys ? ` ${wrong}` : ""}`}
                          onChange={(e) => edit(d.id, { text: e.target.value })}
                          className={`${FIELD} block resize-none overflow-x-auto text-lg leading-8`}
                        />
                      )}
                    </Field>
                    <div id={wrong} role="status" className="space-y-1 text-sm text-danger empty:hidden">
                      {problems.map((p) => (
                        <p key={`${p.problem} ${"row" in p ? p.row : ""}`} className="break-words">
                          {t(`keyboards.problem.${p.problem}`, { ...p })}
                        </p>
                      ))}
                    </div>
                    {rows.length > 0 && (
                      <div>
                        <p className="text-sm font-medium text-content">{t("keyboards.preview")}</p>
                        {/* A picture of it: a screen reader has the keys in the field above. */}
                        <div aria-hidden className="pointer-events-none mt-1">
                          <VirtualKeyboard layout={rows} language={tag} onKey={nothing} onBackspace={nothing} onEnter={nothing} onHide={nothing} />
                        </div>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
          {drafts.length < KEYBOARD_LIMITS.keyboards ? (
            <button ref={addButton} type="button" onClick={add} className={`${SECONDARY} mt-4`}>
              {t("keyboards.add")}
            </button>
          ) : (
            <p className="mt-4 text-sm text-content-muted">{t("keyboards.most", { max: KEYBOARD_LIMITS.keyboards })}</p>
          )}

          {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
          {leaving && changed ? (
            <div role="alertdialog" aria-label={t("keyboards.leave")} className="mt-5 flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted p-3 text-sm text-content">
              <p className="min-w-0 flex-1 basis-60">{t("keyboards.leave")}</p>
              <button
                type="button"
                onClick={() => {
                  left.delete(tag);
                  onClose();
                }}
                className="rounded-lg border border-danger px-3 py-2 text-danger"
              >
                {t("keyboards.leaveConfirm")}
              </button>
              <button type="button" autoFocus onClick={stay} className={SECONDARY}>
                {t("keyboards.stay")}
              </button>
            </div>
          ) : (
            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button ref={cancelButton} type="button" onClick={close} disabled={submitting} className={SECONDARY}>
                {t("languageRecord.cancel")}
              </button>
              <button type="button" onClick={() => void publish()} disabled={submitting || !changed} className={PRIMARY}>
                {t(submitting ? "grammar.publishing" : "grammar.publish")}
              </button>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
