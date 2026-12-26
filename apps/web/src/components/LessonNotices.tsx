import { useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import { turnOff, turnOn, useNoticeState } from "../lib/notifications";
import { docsPath } from "../lib/routes";
import { Link } from "./Link";

const LINK = "text-primary hover:underline";
const BUTTON = "rounded-lg border px-3 py-1.5 text-sm font-medium text-content hover:border-primary hover:text-primary focus:outline-none focus-visible:ring-2 disabled:opacity-60";

/** In a course with a rhythm: be told on this device when a lesson waits (ADR-0043). */
export function LessonNotices() {
  const { t } = useTranslation();
  const state = useNoticeState();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (state === "unknown" || state === "none") return null;

  const act = (what: () => Promise<void>) => async () => {
    setBusy(true);
    setError(null);
    await what().catch((err: Error) => setError(errorText(err)));
    setBusy(false);
  };
  const more = <Link href={docsPath("notifications")} className={LINK}>{t("notices.more")}</Link>;
  return (
    <section className="mt-3 text-sm text-content-muted">
      {state === "install" ? (
        <p>{t("notices.install")} <Link href={docsPath("install")} className={LINK}>{t("notices.how")}</Link></p>
      ) : state === "refused" ? (
        <p>{t("notices.refused")} {more}</p>
      ) : state === "on" ? (
        <p>
          {t("notices.on")}{" "}
          <button type="button" disabled={busy} onClick={() => void act(turnOff)()} className={LINK}>{t("notices.turnOff")}</button>
        </p>
      ) : (
        <>
          <p>{t("notices.about")} {more}</p>
          <button type="button" disabled={busy} onClick={() => void act(() => turnOn({ title: t("notices.lesson.title"), body: t("notices.lesson.body") }))()} className={`mt-2 ${BUTTON}`}>
            {t("notices.turnOn")}
          </button>
        </>
      )}
      {error && <p role="alert" className="mt-1 text-danger">{t("notices.error", { message: error })}</p>}
    </section>
  );
}
