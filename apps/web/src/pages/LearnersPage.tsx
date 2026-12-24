import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { shiftPracticeDate, type CourseLearner, type CourseLearnersResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { Avatar } from "../components/Avatar";
import { NotOpened, SECONDARY } from "../components/editor/parts";
import { Link } from "../components/Link";
import { dataText } from "../lib/data-texts";
import type { DraftState } from "../lib/draft-sync";
import { fetchLearners } from "../lib/editor-client";
import { HttpError } from "../lib/http-error";
import { usePageTitle } from "../lib/page-title";
import { editPath, userPath } from "../lib/routes";
import { useHandle } from "../lib/use-handle";

/** Shown at a time: each name is asked of its account's own server. */
const PAGE = 50;

/** Who follows a course and how far they are (drawing 8A, ADR-0031), for its owner alone: the server decides. */
export function LearnersPage({ plugin }: { plugin: string }) {
  const { t, i18n } = useTranslation();
  const { agent } = useSession();
  const [view, setView] = useState<CourseLearnersResponse | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [shown, setShown] = useState(PAGE);
  usePageTitle(t("learners.title"));

  const load = useCallback(async () => {
    setView(null);
    setFailure(null);
    if (!agent) return;
    try {
      setView(await fetchLearners(agent, plugin));
    } catch (err) {
      setFailure(err as Error);
    }
  }, [agent, plugin]);
  useEffect(() => void load(), [load]);

  const state: DraftState<never> = {
    status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: failure instanceof HttpError ? failure.status : 0,
  };
  const number = (n: number) => new Intl.NumberFormat(i18n.language).format(n);
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-3 sm:px-6 sm:py-6">
      <div className="mb-4 flex items-center gap-2">
        <Link href={editPath(plugin)} className="flex h-10 w-10 shrink-0 items-center rounded-lg focus:outline-none focus-visible:ring-2">
          <span aria-hidden className="text-2xl leading-none text-primary rtl:-scale-x-100">‹</span>
          <span className="sr-only">{t("preview.back")}</span>
        </Link>
        <h1 className="min-w-0 flex-1 break-words text-center text-lg font-semibold text-content">{t("learners.title")}</h1>
        {/* As wide as the way back, so that the title is in the middle. */}
        <span aria-hidden className="w-10 shrink" />
      </div>
      {!view ? (
        <NotOpened state={state} onRetry={() => void load()} />
      ) : (
        <>
          <h2 className="break-words text-xl font-semibold text-content"><bdi>{dataText(view.pluginTitle)}</bdi></h2>
          <p className="mt-1 text-sm text-content-muted">
            {view.total ? <>{t("learners.count", { count: view.total })} · {t("learners.week", { n: number(view.week) })}</> : t("learners.none")}
          </p>
          {view.total > 0 && (
            <ul className="mt-3 divide-y rounded-2xl border bg-surface">
              {view.learners.slice(0, shown).map((l) => (
                <Row key={"did" in l ? l.did : l.number} learner={l} lessons={view.lessons} today={view.today} />
              ))}
            </ul>
          )}
          {view.learners.length > shown ? (
            <button type="button" onClick={() => setShown((n) => n + PAGE)} className={`mt-3 ${SECONDARY}`}>{t("learners.more")}</button>
          ) : (
            view.total > view.learners.length && <p className="mt-3 text-sm text-content-muted">{t("learners.latest", { n: number(view.learners.length) })}</p>
          )}
          <p className="mt-4 text-sm text-content-muted">{t("learners.about")}</p>
        </>
      )}
    </main>
  );
}

function Row({ learner: l, lessons, today }: { learner: CourseLearner; lessons: number; today: string }) {
  const { t, i18n } = useTranslation();
  const did = "did" in l ? l.did : null;
  const handle = useHandle(did);
  const name = "number" in l ? t("learners.numbered", { n: l.number }) : (handle ?? t("choosing.someone"));
  const day = l.day === today ? t("learners.today") : l.day === shiftPracticeDate(today, -1) ? t("learners.yesterday")
    : new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long", ...(l.day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }), timeZone: "UTC" }).format(new Date(l.day));
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <Avatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="break-words text-content">
          <bdi>{did ? <Link href={userPath(did)} className="break-all hover:text-primary hover:underline">{name}</Link> : name}</bdi>
        </p>
        <p className="break-words text-sm text-content-muted">
          {l.reached ? t("learners.lesson", { n: l.reached, total: lessons }) : t("learners.noLesson")} · {day}
        </p>
        <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-content/10">
          <div className="h-full rounded-full bg-primary" style={{ width: `${lessons ? (l.reached / lessons) * 100 : 0}%` }} />
        </div>
      </div>
      <p className="shrink-0 font-mono text-content">
        <span className="sr-only">{t(l.rating === null ? "learners.noRating" : "learners.rating")} </span>
        {l.rating === null ? <span aria-hidden className="text-content-muted">–</span> : new Intl.NumberFormat(i18n.language).format(l.rating)}
      </p>
    </li>
  );
}
