import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import { PRIMARY, SECONDARY } from "./editor/parts";

/** The end of a window that edits a part of a language's record: Cancel and Publish or, on closing with changes, whether to lose them. */
export function LeaveOrPublish({ leaving, submitting, changed, cancelButton, onLeave, onStay, onCancel, onPublish }: {
  leaving: boolean;
  submitting: boolean;
  changed: boolean;
  cancelButton: RefObject<HTMLButtonElement>;
  onLeave: () => void;
  onStay: () => void;
  onCancel: () => void;
  onPublish: () => void;
}) {
  const { t } = useTranslation();
  if (leaving)
    return (
      <div role="alertdialog" aria-label={t("keyboards.leave")} className="mt-5 flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted p-3 text-sm text-content">
        <p className="min-w-0 flex-1 basis-60">{t("keyboards.leave")}</p>
        <button type="button" onClick={onLeave} className="rounded-lg border border-danger px-3 py-2 text-danger">
          {t("keyboards.leaveConfirm")}
        </button>
        <button type="button" autoFocus onClick={onStay} className={SECONDARY}>
          {t("keyboards.stay")}
        </button>
      </div>
    );
  return (
    <div className="mt-5 flex flex-wrap justify-end gap-3">
      <button ref={cancelButton} type="button" onClick={onCancel} disabled={submitting} className={SECONDARY}>
        {t("languageRecord.cancel")}
      </button>
      <button type="button" onClick={onPublish} disabled={submitting || !changed} className={PRIMARY}>
        {t(submitting ? "grammar.publishing" : "grammar.publish")}
      </button>
    </div>
  );
}
