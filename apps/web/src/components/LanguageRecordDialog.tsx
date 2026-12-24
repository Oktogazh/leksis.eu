import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  type LanguageTranslation,
  type LanguageView,
  type LeksisLanguageRecord,
} from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { endonymIn } from "../lib/language-names";
import { latestLanguageRecord, publishLanguageRecord } from "../lib/language-record";
import { LanguageSearchBar } from "./LanguageSearchBar";

/**
 * Mode A — "self": edit the dashboard language's own record. Editable rows are
 * the endonym plus translations into the user's languages of interest and
 * interface language; the search bar reveals or adds any other locale.
 *
 * Mode B — "other": edit exactly one translation (languageID = the dashboard
 * tag) on another language's record. The user picks a target language with the
 * search bar; the dialog edits only the single name-in-this-language.
 *
 * In both, the latest record is loaded, then read again on save, where only the
 * names changed here change.
 */
export type LanguageRecordMode =
  | { kind: "self"; tag: string; editableIDs: string[] }
  | { kind: "other"; targetTag: string; dashboardTag: string };

interface LanguageRecordDialogProps {
  mode: LanguageRecordMode;
  /** All known languages — the search bar and row labels resolve names from it. */
  languages: LanguageView[];
  onClose: () => void;
  /**
   * The record was written to the user's PDS; the URI is not yet indexed.
   * The caller polls the AppView until it appears (reusing its sync spinner).
   */
  onPublished: (uri: string) => void;
}

interface EditRow {
  languageID: string;
  translation: string;
}

/**
 * Edit a eu.leksis.language record's translations and republish it (a full
 * rewrite, rkey = tag) to the editor's own PDS — untouched translations are
 * preserved. Used both to edit this language's own names (mode "self") and to
 * name a language in this language, one at a time (mode "other").
 */
export function LanguageRecordDialog({
  mode,
  languages,
  onClose,
  onPublished,
}: LanguageRecordDialogProps) {
  const { t } = useTranslation();
  const { agent, did } = useSession();

  // The record being rewritten, as loaded, and the tag it belongs to.
  const recordTag = mode.kind === "self" ? mode.tag : mode.targetTag;
  const [record, setRecord] = useState<LeksisLanguageRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<EditRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    latestLanguageRecord(agent && did ? { agent, did } : null, recordTag)
      .catch((err: unknown) => {
        console.error("could not load the language record:", err);
        return null;
      })
      .then((loaded) => {
        if (cancelled) return;
        setRecord(loaded);
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [recordTag, did]);

  // Seed the editable rows once the record is available.
  useEffect(() => {
    if (record === null) return;
    if (mode.kind === "self") {
      const editable = new Set(mode.editableIDs);
      const names = record.translations
        .filter((tr) => editable.has(tr.languageID))
        .map((tr) => ({ languageID: tr.languageID, translation: tr.translation }));
      // A record needs it: one published without is mended here.
      const endonym = names.some((r) => r.languageID === recordTag) ? [] : [{ languageID: recordTag, translation: "" }];
      setRows([...endonym, ...names]);
    } else {
      // One row: this language's name on the target record (prefilled if any).
      const existing = record.translations.find((tr) => tr.languageID === mode.dashboardTag);
      setRows([{ languageID: mode.dashboardTag, translation: existing?.translation ?? "" }]);
    }
    // Re-seed whenever the loaded record changes; `mode` is stable per open.
  }, [record]);

  // Tags already shown as rows — hidden from the reveal search bar.
  const shownIDs = useMemo(() => new Set(rows.map((r) => r.languageID)), [rows]);

  function setRow(index: number, patch: Partial<EditRow>) {
    setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function revealLanguage(tag: string) {
    if (shownIDs.has(tag)) return;
    const existing = record?.translations.find((tr) => tr.languageID === tag);
    setRows((prev) => [...prev, { languageID: tag, translation: existing?.translation ?? "" }]);
  }

  const title =
    mode.kind === "self"
      ? t("languageRecord.editTitle")
      : t("languageRecord.codesTitle", { language: endonymIn(languages, mode.dashboardTag) });
  const intro =
    mode.kind === "self"
      ? t("languageRecord.editIntro")
      : t("languageRecord.codesIntro", { language: endonymIn(languages, mode.dashboardTag) });

  const canSubmit = !submitting && !loading && record !== null && !!agent && !!did;

  async function onSave() {
    if (!canSubmit || record === null || !agent || !did) return;
    const nameIn = (from: LeksisLanguageRecord, languageID: string) =>
      from.translations.find((tr) => tr.languageID === languageID)?.translation;
    // The AppView refuses a record without it.
    const endonym = rows.find((r) => r.languageID === recordTag)?.translation ?? nameIn(record, recordTag);
    if (!endonym?.trim()) return setError(t("addLanguage.errors.endonymRequired"));
    // Only the names changed here; a blank one is taken off.
    const edits = new Map(
      rows
        .map((r) => [r.languageID, r.translation.trim() || undefined] as const)
        .filter(([languageID, name]) => name !== nameIn(record, languageID)?.trim()),
    );

    setSubmitting(true);
    setError(null);
    try {
      const uri = await publishLanguageRecord({ agent, did }, recordTag, (now) => {
        for (const [languageID, name] of edits) {
          const theirs = nameIn(now, languageID);
          if (theirs !== nameIn(record, languageID) && theirs !== name) return null;
        }
        const kept = now.translations.flatMap((tr): LanguageTranslation[] => {
          if (!edits.has(tr.languageID)) return [tr];
          const translation = edits.get(tr.languageID);
          return translation === undefined ? [] : [{ ...tr, translation }];
        });
        const added = [...edits].flatMap(([languageID, translation]) =>
          translation === undefined || nameIn(now, languageID) !== undefined ? [] : [{ languageID, translation }],
        );
        return { ...now, translations: [...kept, ...added] };
      });
      if (uri === null) {
        setError(t("languageRecord.stale"));
        setSubmitting(false);
        return;
      }
      onPublished(uri);
    } catch (err) {
      console.error("putRecord failed:", err);
      setError(t("languageRecord.error"));
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="language-record-title"
    >
      <div className="max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-t-xl border bg-surface p-4 shadow-lg sm:max-w-lg sm:rounded-xl sm:p-6">
        <h2 id="language-record-title" className="text-lg font-semibold text-content">
          {title}
        </h2>
        <p className="mt-1 text-sm text-content-subtle">{intro}</p>

        {loading ? (
          <p className="mt-4 text-sm text-content-muted">{t("languageRecord.loading")}</p>
        ) : record === null ? (
          <p className="mt-4 text-sm text-content-muted">
            {t("languageRecord.recordUnavailable")}
          </p>
        ) : (
          <>
            <div className="mt-4 space-y-2">
              {rows.map((row, i) => {
                const isEndonym = row.languageID === recordTag;
                const label = isEndonym
                  ? t("languageRecord.endonymRow")
                  : endonymIn(languages, row.languageID);
                return (
                  <div key={row.languageID} className="flex items-center gap-2">
                    <span className="flex w-28 shrink-0 items-baseline gap-1 sm:w-40">
                      <span className="min-w-0 truncate text-sm text-content">{label}</span>
                      <span className="shrink-0 font-mono text-xs text-content-subtle">
                        {row.languageID}
                      </span>
                    </span>
                    <label className="sr-only" htmlFor={`language-record-name-${i}`}>
                      {t("languageRecord.nameLabel")}
                    </label>
                    <input
                      id={`language-record-name-${i}`}
                      value={row.translation}
                      onChange={(e) => setRow(i, { translation: e.target.value })}
                      placeholder={t("languageRecord.namePlaceholder")}
                      className="min-w-0 flex-1 rounded-lg border bg-surface px-3 py-2 text-sm text-content outline-none placeholder:text-content-subtle focus:ring-2"
                    />
                  </div>
                );
              })}
            </div>

            {/* Mode "self" reveals more of the record's locales or adds new ones.
                Mode "other" edits a single translation, so no reveal bar. */}
            {mode.kind === "self" && (
              <div className="mt-4">
                <p className="text-sm font-medium text-content">
                  {t("languageRecord.revealLabel")}
                </p>
                <div className="mt-2">
                  <LanguageSearchBar
                    languages={languages}
                    onSelect={revealLanguage}
                    exclude={[...shownIDs]}
                  />
                </div>
              </div>
            )}

            {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}

            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                disabled={submitting}
                className="rounded-lg border px-4 py-2 text-sm text-content hover:bg-black/5"
              >
                {t("languageRecord.cancel")}
              </button>
              <button
                type="button"
                onClick={() => void onSave()}
                disabled={!canSubmit}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50"
              >
                {submitting ? t("languageRecord.saving") : t("languageRecord.save")}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
