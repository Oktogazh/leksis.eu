import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { DeleteCorpusResponse } from "@leksis/types";
import { useSession } from "../../auth/SessionProvider";
import { deleteCorpus, type Deletable } from "../../lib/corpus-client";
import { dataText, errorText } from "../../lib/data-texts";
import { QUIET, SECONDARY } from "./parts";

/** Deletes a corpus, or a plugin with its course. What goes with it is counted and said before the yes: it cannot be undone. */
export function DeleteCorpus({ what, title, onDeleted }: { what: Deletable; title: string; onDeleted: () => void }) {
  const { t, i18n } = useTranslation();
  const { agent } = useSession();
  const [found, setFound] = useState<DeleteCorpusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (check: boolean) => {
    if (!agent || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await deleteCorpus(agent, what, check);
      if (res.deleted) return onDeleted();
      setFound(res);
    } catch (err) {
      setError(t("addPlugin.failed", { message: errorText(err) }));
    }
    setBusy(false);
  };

  const n = (count: number) => ({ count, n: count.toLocaleString(i18n.language) });
  const list = found && [
    ...(found.course ? [t("deleteCorpus.lessons", n(found.course.lessons))] : []),
    t("deleteCorpus.sentences", n(found.sentences)),
    t("deleteCorpus.languages", n(found.languages)),
    ...(["written", "votes", "comments"] as const).filter((k) => found[k]).map((k) => t(`deleteCorpus.${k}`, n(found[k]))),
  ];
  if (list && found?.course?.ratings) list.push(t("stars.count", n(found.course.ratings)));
  const label = t("deleteCorpus.button");
  return (
    <>
      {!found && <button type="button" disabled={busy} aria-label={t("deleteCorpus.name", { title })} onClick={() => void send(true)} className={QUIET}>{label}</button>}
      {found && list && (
        <div role="alertdialog" aria-label={t("deleteCorpus.name", { title })} className="basis-full space-y-2 rounded-lg bg-surface-muted p-3 text-sm text-content">
          {found.usedBy.length > 0 ? (
            <p>{t("deleteCorpus.used", { courses: found.usedBy.map(dataText).join(", ") })}</p>
          ) : (
            <>
              <p>{t(found.plugin === null ? "deleteCorpus.corpusOnly" : "deleteCorpus.whole", { title })}</p>
              <ul className="list-disc ps-5">{list.map((x) => <li key={x}>{x}</li>)}</ul>
              {found.course && found.course.learners > 0 && <p>{t("deleteCorpus.learners", n(found.course.learners))}</p>}
              <p>{t("deleteCorpus.stays")}</p>
              {found.shipped && <p>{t("deleteCorpus.shipped")}</p>}
            </>
          )}
          <div className="flex flex-wrap gap-2">
            {found.usedBy.length === 0 && <button type="button" disabled={busy} onClick={() => void send(false)} className="rounded-lg border border-danger px-3 py-1.5 text-danger disabled:opacity-50">{t("deleteCorpus.confirm")}</button>}
            <button type="button" autoFocus disabled={busy} onClick={() => setFound(null)} className={SECONDARY}>{t(found.usedBy.length ? "deleteCorpus.close" : "editor.cancel")}</button>
          </div>
        </div>
      )}
      {error && <p role="alert" className="basis-full text-sm text-danger">{error}</p>}
    </>
  );
}
