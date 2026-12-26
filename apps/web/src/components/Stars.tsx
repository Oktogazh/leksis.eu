import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { RATINGS, type CourseRating } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { errorText } from "../lib/data-texts";
import { giveStars, ownStars } from "../lib/ratings";

/** What a course was given: the mean and the number, or only the number while there are few. */
export function RatingText({ rating }: { rating: CourseRating }) {
  const { t, i18n } = useTranslation();
  const number = t("stars.count", { count: rating.count, n: rating.count.toLocaleString(i18n.language) });
  if (rating.mean === null) return <>{number}</>;
  const mean = rating.mean.toLocaleString(i18n.language, { minimumFractionDigits: 1 });
  return (
    <>
      <span aria-hidden="true">★ {mean} · {number}</span>
      <span className="sr-only">{t("stars.mean", { mean, max: RATINGS.stars })}, {number}</span>
    </>
  );
}

/** One's own stars, for somebody who follows the course and finished a lesson. */
export function RateCourse({ plugin }: { plugin: string }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  /** Undefined until they are read. */
  const [stars, setStars] = useState<number | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    setStars(undefined);
    setError("");
    // Unread, none is shown as given: giving some still works.
    if (agent && did) void ownStars(agent, did, plugin).catch(() => null).then((s) => !stale && setStars(s));
    return () => {
      stale = true;
    };
  }, [agent, did, plugin]);

  if (!agent || !did || stars === undefined) return null;
  const give = async (next: number | null) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (next !== stars) await giveStars(agent, did, plugin, next);
      setStars(next);
    } catch (err) {
      setError(errorText(err));
    }
    setBusy(false);
  };
  return (
    <div className="mt-3 border-t pt-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div role="group" aria-label={t("stars.yours")} className="flex items-center">
          <span aria-hidden="true" className="me-2 text-sm text-content">{t("stars.yours")}</span>
          {Array.from({ length: RATINGS.stars }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              aria-label={t("stars.give", { count: n })}
              aria-pressed={n === stars}
              aria-disabled={busy}
              onClick={() => void give(n)}
              className={`h-10 w-10 rounded-lg text-2xl leading-none hover:text-primary focus:outline-none focus-visible:ring-2 ${n <= (stars ?? 0) ? "text-primary" : "text-content-muted"}`}
            >
              <span aria-hidden="true">{n <= (stars ?? 0) ? "★" : "☆"}</span>
            </button>
          ))}
        </div>
        {stars !== null && (
          <button type="button" aria-disabled={busy} onClick={() => void give(null)} className="rounded-lg px-2 py-2 text-sm text-content-muted hover:text-content">
            {t("stars.remove")}
          </button>
        )}
      </div>
      <p role="status" className="text-xs text-content-muted">{t(stars === null ? "stars.public" : "stars.given")}</p>
      {error && <p role="alert" className="mt-1 text-sm text-danger">{t("course.saveError", { message: error })}</p>}
    </div>
  );
}
