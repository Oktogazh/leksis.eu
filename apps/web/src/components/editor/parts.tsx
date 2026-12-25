import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isValidLanguageTag, normalizeLanguageTag, type RemovedMarkup } from "@leksis/types";
import { useSession } from "../../auth/SessionProvider";
import { useLoginPrompt } from "../../auth/LoginPrompt";
import { errorText, refusalText } from "../../lib/data-texts";
import type { DraftState, DraftSync } from "../../lib/draft-sync";
import { useLanguageName } from "../../lib/language-names";

export const PRIMARY = "rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50";
export const SECONDARY = "rounded-lg border px-3 py-2 text-sm text-content hover:border-primary disabled:opacity-50";
export const QUIET = "rounded-lg px-2 py-1.5 text-sm text-content-muted hover:text-content disabled:opacity-50";
export const FIELD = "w-full rounded-lg border bg-surface px-3 py-2 text-content outline-none placeholder:text-content-subtle focus:ring-2";
export const CARD = "rounded-2xl border bg-surface p-4";

export function Field({ label, note, children }: { label: string; note?: string; children: (id: string, noteId: string | undefined) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-content">
        {label}
      </label>
      <div className="mt-1">{children(id, note ? `${id}-note` : undefined)}</div>
      {note && (
        <p id={`${id}-note`} className="mt-1 text-xs text-content-muted">
          {note}
        </p>
      )}
    </div>
  );
}

/** Asked twice, in place: nothing here can be undone. */
export function Confirm({ label, question, name, onConfirm }: { label: string; question: string; name?: string; onConfirm: () => void }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" aria-label={name} onClick={() => setAsking(true)} className={QUIET}>
        {label}
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label={name ?? label} className="flex basis-full flex-wrap items-center gap-2 rounded-lg bg-surface-muted p-3 text-sm text-content">
      <p className="min-w-0 flex-1 basis-60">{question}</p>
      <button
        type="button"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
        className="rounded-lg border border-danger px-3 py-1.5 text-danger"
      >
        {label}
      </button>
      <button type="button" autoFocus onClick={() => setAsking(false)} className={SECONDARY}>
        {t("editor.cancel")}
      </button>
    </div>
  );
}

/** What was not loaded, and why; null when the draft is there. */
export function NotOpened({ state, onRetry, logIn }: { state: DraftState<unknown>; onRetry: () => void; logIn?: string }) {
  const { t } = useTranslation();
  const { status, agent, reconnecting } = useSession();
  const { requestLogin } = useLoginPrompt();
  if (reconnecting) return <p role="status" className="mt-4 text-content-muted">{t("auth.reconnecting")}</p>;
  if (status !== "connected" || !agent) {
    return (
      <div className="mt-4 space-y-3 text-content">
        <p>{logIn ?? t("editor.logIn")}</p>
        <button type="button" onClick={() => requestLogin(logIn ?? t("editor.logIn"))} className={PRIMARY}>
          {t("auth.logIn")}
        </button>
      </div>
    );
  }
  if (state.status === "failed") {
    const text = { 403: t("editor.notOwner"), 404: t("editor.notFound"), 400: t("editor.notFound") }[state.code];
    return (
      <div role="alert" className="mt-4 space-y-3 text-content">
        <p>{text ?? t("editor.loadError", { message: errorText(state.error) })}</p>
        {!text && (
          <button type="button" onClick={onRetry} className={SECONDARY}>
            {t("editor.retry")}
          </button>
        )}
      </div>
    );
  }
  return <p className="mt-4 text-content-muted">{t("common.loading")}</p>;
}

/** Always in sight, at the bottom of the window: the last child of the editor. */
export function SaveBar<T>(props: { sync: DraftSync<T>; state: DraftState<T>; describe: (content: T) => string }) {
  return (
    <div className="sticky bottom-0 z-20 -mx-4 border-t bg-canvas px-4 py-2 sm:-mx-6 sm:px-6">
      <SaveState {...props} />
    </div>
  );
}

/** Whether what is on the page is on the server, and the choice to make when somebody else saved. */
function SaveState<T>({ sync, state, describe }: { sync: DraftSync<T>; state: DraftState<T>; describe: (content: T) => string }) {
  const { t } = useTranslation();
  const { status, other, code, error } = state;
  if (status === "conflict" && other) {
    return (
      <section role="alert" className="rounded-2xl border border-warning bg-surface p-4 text-content">
        <h2 className="font-semibold">{t("editor.conflict.title")}</h2>
        <p className="mt-1 text-sm">{t("editor.conflict.body")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={() => void sync.keepMine()} className={SECONDARY}>
            {t("editor.conflict.mine")}
          </button>
          <button type="button" onClick={() => sync.takeOther()} className={SECONDARY}>
            {t("editor.conflict.other")}
          </button>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-content-muted">{t("editor.conflict.show")}</summary>
          <pre className="mt-2 max-h-[35vh] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-muted p-3 font-mono text-xs">{describe(other.content)}</pre>
        </details>
      </section>
    );
  }
  const trouble = status === "offline" || status === "refused";
  return (
    <div role="status" className={`flex min-h-6 flex-wrap items-center gap-3 text-sm ${trouble ? "text-warning" : "text-content-muted"}`}>
      <span>
        {status === "refused"
          ? code === 401
            ? t("editor.save.logIn")
            : t("editor.save.refused", { message: refusalText(error) })
          : status === "offline" || status === "waiting" || status === "saving"
            ? t(`editor.save.${status}`)
            : t("editor.save.saved")}
      </span>
      {trouble && (
        <button type="button" onClick={() => void sync.flush()} className={SECONDARY}>
          {t("editor.save.now")}
        </button>
      )}
    </div>
  );
}

/** One text language at a time. */
export function LanguageTabs({ languages, value, onChange }: { languages: readonly string[]; value: string; onChange: (tag: string) => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  if (languages.length < 2) return null;
  return (
    <div role="group" aria-label={t("editor.language")} className="flex flex-wrap gap-1">
      {languages.map((tag) => (
        <button
          key={tag}
          type="button"
          aria-pressed={tag === value}
          onClick={() => onChange(tag)}
          className={`rounded-lg border px-3 py-1.5 text-sm ${tag === value ? "border-primary bg-primary/10 font-medium text-primary" : "text-content-muted hover:text-content"}`}
        >
          {name(tag)}
        </button>
      ))}
    </div>
  );
}

/** A language tag, given to `onChange` only when it is one. */
export function TagInput({ id, noteId, value, onChange }: { id: string; noteId?: string; value: string; onChange: (tag: string) => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [text, setText] = useState(value);
  const [known, setKnown] = useState(value);
  if (value !== known) {
    setKnown(value);
    setText(value);
  }
  const tag = normalizeLanguageTag(text.trim());
  const valid = isValidLanguageTag(tag);
  return (
    <>
      <div className="flex items-center gap-3">
        <input
          id={id}
          value={text}
          aria-describedby={noteId}
          aria-invalid={text !== "" && !valid}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={35}
          onChange={(e) => {
            setText(e.target.value);
            const next = normalizeLanguageTag(e.target.value.trim());
            if (isValidLanguageTag(next)) {
              setKnown(next);
              onChange(next);
            }
          }}
          className={`${FIELD} max-w-32 font-mono`}
        />
        {valid && <span className="min-w-0 text-sm text-content-muted">{name(tag)}</span>}
      </div>
      {text !== "" && !valid && (
        <p role="alert" className="mt-1 text-xs text-danger">
          {t("editor.tagInvalid")}
        </p>
      )}
    </>
  );
}

export function RemovedItem({ item }: { item: RemovedMarkup }) {
  const { t } = useTranslation();
  return (
    <>
      <span className="font-mono text-xs font-medium">{item.on ? t("editor.removedOn", { name: item.name, on: item.on }) : item.name}</span>{" "}
      <span className="break-all font-mono text-xs text-content-muted">{item.excerpt}</span>
    </>
  );
}

/** What the sanitiser took out of the text being written: never silent. */
export function RemovedList({ removed }: { removed: readonly RemovedMarkup[] }) {
  const { t } = useTranslation();
  if (!removed.length) return <p className="text-sm text-content-muted">{t("editor.nothingRemoved")}</p>;
  return (
    <section className="rounded-2xl border border-warning bg-surface p-4">
      <h3 className="font-medium text-content">{t("editor.removed", { count: removed.length })}</h3>
      <p className="mt-1 text-sm text-content-muted">{t("editor.removedNote")}</p>
      <ul className="mt-2 max-h-60 space-y-1 overflow-y-auto">
        {removed.map((r, i) => (
          <li key={i}>
            <RemovedItem item={r} />
          </li>
        ))}
      </ul>
    </section>
  );
}
