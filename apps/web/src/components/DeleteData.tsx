import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { dataDeleted, deleteLeksisData, resumeSaving, tellOtherTabs } from "../lib/delete-data";
import type { DeleteProgress } from "../lib/pds-repo";
import { docsPath } from "../lib/routes";
import { Link } from "./Link";

/** "Delete my Leksis data", at the end of the progress page (ADR-0032). Logged out, nothing is anybody's: only its result shows. */
export function DeleteData() {
  const { t } = useTranslation();
  const { agent, did, handle } = useSession();
  const [open, setOpen] = useState(false);
  if (!agent || !did) return dataDeleted() ? <p role="status" className="mt-8 rounded-2xl border bg-surface p-4 text-sm text-content">{t("deleteData.done")}</p> : null;
  return (
    <section aria-labelledby="delete-data" className="mt-10 border-t pt-5">
      <h2 id="delete-data" className="text-base font-semibold text-content">{t("deleteData.title")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-content-muted">
        {t("deleteData.text")} <Link href={docsPath("privacy")} className="text-primary hover:underline">{t("nav.privacy")}</Link>
      </p>
      <button type="button" onClick={() => setOpen(true)} className="mt-3 rounded-lg border px-4 py-2 text-sm text-danger hover:bg-black/5">
        {t("deleteData.open")}
      </button>
      {open && <Dialog handle={handle ?? did} onClose={() => setOpen(false)} />}
    </section>
  );
}

function Dialog({ handle, onClose }: { handle: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { agent, did, signOut } = useSession();
  const [typed, setTyped] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<DeleteProgress | null>(null);
  const [failed, setFailed] = useState(false);
  /** Under way: closing the page leaves it be. */
  const busy = useRef(false);
  const shown = useRef(false);
  // Closed after a failure, the page left included.
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      if (!busy.current) resumeSaving();
    };
  }, []);
  const confirmed = typed.trim().replace(/^@/, "").toLowerCase() === handle.toLowerCase();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !running && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [running, onClose]);

  async function confirm() {
    if (!agent || !did || !confirmed || running) return;
    busy.current = true;
    setRunning(true);
    setFailed(false);
    try {
      await deleteLeksisData(agent, did, setProgress);
    } catch (err) {
      console.error("deleting the account's Leksis data failed:", err);
      busy.current = false;
      if (!shown.current) resumeSaving();
      setFailed(true);
      setRunning(false);
      return;
    }
    await signOut();
    tellOtherTabs(did);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="delete-data-title">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void confirm();
        }}
        className="max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-t-xl border bg-surface p-4 shadow-lg sm:max-w-lg sm:rounded-xl sm:p-5"
      >
        <h2 id="delete-data-title" className="text-lg font-semibold text-content">{t("deleteData.confirmTitle")}</h2>
        <p className="mt-2 text-sm text-content">{t("deleteData.goes")}</p>
        <ul className="mt-3 list-disc space-y-1.5 ps-5 text-sm text-content-muted">
          <li>{t("deleteData.stays")}</li>
          <li>{t("deleteData.devices")}</li>
        </ul>
        <label htmlFor="delete-data-confirm" className="mt-4 block break-words text-sm font-medium text-content">{t("deleteRecords.confirmLabel", { handle })}</label>
        <input
          id="delete-data-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} disabled={running} autoFocus
          autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false}
          className="mt-1 w-full rounded-lg border bg-canvas px-3 py-2 text-base text-content outline-none focus:ring-2 sm:text-sm"
        />
        {running && <p role="status" className="mt-3 text-sm text-content-muted">{progress ? t("deleteRecords.progress", { ...progress }) : t("deleteRecords.deleting")}</p>}
        {failed && <p role="alert" className="mt-3 text-sm text-danger">{t("deleteData.failed")}</p>}
        <div className="mt-4 flex justify-end gap-3 border-t pt-4">
          <button type="button" onClick={onClose} disabled={running} className="rounded-lg border px-4 py-2 text-sm text-content hover:bg-black/5 disabled:opacity-50">{t("deleteRecords.cancel")}</button>
          <button type="submit" disabled={!confirmed || running} className="rounded-lg bg-danger px-4 py-2 text-sm font-medium text-white hover:opacity-90 disabled:opacity-50">{t("deleteData.submit")}</button>
        </div>
      </form>
    </div>
  );
}
