import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { daysToNextLesson, listenedInFull, mergePlayed, parseTimecode, type ClosedLesson, type LessonSummary, type LessonView, type PlayedRange } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { BackLink } from "../components/BackLink";
import { AddCourseButton } from "../components/CourseSection";
import { LessonPlayer, type LessonPlayerHandle } from "../components/LessonPlayer";
import { LessonText, timecodesOf, useCourseText } from "../components/LessonText";
import { closedLesson, courseMinutes, courseTitle, pickLanguage, pickText } from "../lib/course-client";
import { Link } from "../components/Link";
import { ShareButton } from "../components/ShareButton";
import { errorText } from "../lib/data-texts";
import { linkAll } from "../lib/account";
import { HttpError } from "../lib/learn-client";
import { useLearner } from "../lib/learner";
import { lessonPath, navigateTo } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/** While playing: how often what was heard is kept in the browser, and sent. */
const KEEP_EVERY_MS = 3_000;
const SEND_EVERY_MS = 30_000;

const anchor = (hash: string) => {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return hash.slice(1);
  }
};

/** One lesson of a plugin's course: its recording, its text, and the way to the next one. */
export function LessonPage({ plugin, lessonId }: { plugin: string; lessonId: string }) {
  const { t } = useTranslation();
  const { agent } = useSession();
  const { courseState, fetchLesson, localState, onLocalChange, paths } = useLearner();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const { added } = courseState(plugin, me);
  const [found, setFound] = useState<{ lesson: LessonView; asOwner: boolean } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let stale = false;
    setError(null);
    fetchLesson(plugin, lessonId, agent)
      .then((l) => !stale && setFound(l))
      .catch((err: Error) => !stale && setError(err));
    return () => {
      stale = true;
    };
  }, [plugin, lessonId, attempt, agent, fetchLesson]);

  const closed = closedLesson(error);
  // It opens by itself once the course is added, or once this browser is known as the account's.
  const isClosed = useRef(false);
  isClosed.current = !!closed;
  useEffect(() => {
    if (isClosed.current) setAttempt((n) => n + 1);
  }, [added, me?.did]);

  const status = error instanceof HttpError ? error.status : 0;
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      {found ? (
        <Lesson lesson={found.lesson} asOwner={found.asOwner} />
      ) : closed ? (
        <Closed closed={closed} added={added} onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <>
          <BackLink href={paths.pluginPath(plugin)} to={plugin} />
          {!error && <p className="text-content-muted">{t("common.loading")}</p>}
          {error && (
            <div role="alert" className="space-y-3 text-content">
              <p>
                {status === 404 || status === 400
                  ? t("lesson.notFound")
                  : status === 403
                    ? t("lesson.private")
                    : t("lesson.loadError", { message: errorText(error) })}
              </p>
              {![400, 403, 404].includes(status) && (
                <button type="button" onClick={() => setAttempt((n) => n + 1)} className="rounded-lg border px-3 py-1.5 text-sm hover:border-primary">
                  {t("lesson.retry")}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}

/** A lesson that takes an account, or the course added: its title, why, and the way in. */
function Closed({ closed: { lesson, why }, added, onRetry }: { closed: ClosedLesson; added: boolean; onRetry: () => void }) {
  const { t, i18n } = useTranslation();
  const { agent, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { paths } = useLearner();
  const { course } = lesson;
  const minutes = courseMinutes({ ...lesson, sentences: 0 });
  const title = pickText(lesson.title, i18n.language, course.textLanguages);
  usePageTitle(title, courseTitle(course, i18n.language));
  const button = "rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover";
  return (
    <>
      <BackLink href={added ? paths.learnPath(course.plugin) : paths.pluginPath(course.plugin)} to={courseTitle(course, i18n.language)} />
      <p className="text-sm text-content-muted">
        {t("lesson.position", { n: lesson.position, total: course.lessons })}
        {minutes !== null && ` · ${t("course.minutes", { count: minutes })}`}
      </p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-content" lang={pickLanguage(lesson.title, i18n.language, course.textLanguages)}>
        {title}
      </h1>
      <section className="mt-6 space-y-3 rounded-2xl border bg-surface p-4">
        <h2 className="font-medium text-content">
          <span aria-hidden>🔒 </span>
          {t(did ? "lesson.closedAdd" : "lesson.closedAccount")}
        </h2>
        <p className="text-sm text-content-muted">{t(did ? (added ? "lesson.closedSoon" : "course.addNote") : "lesson.closedWhy")}</p>
        {!did ? (
          <button type="button" onClick={() => requestLogin(t("lesson.closedWhy"))} className={button}>
            {t("lesson.logIn")}
          </button>
        ) : added || why === "account" ? (
          <button type="button" onClick={() => void (agent ? linkAll(agent, did).catch(() => undefined) : Promise.resolve()).then(onRetry)} className={button}>
            {t("lesson.retry")}
          </button>
        ) : (
          <AddCourseButton plugin={course.plugin} teaches={course.teaches} onAdded={onRetry} />
        )}
      </section>
      <nav aria-label={t("lesson.nav")} className="mt-4 grid gap-3 sm:grid-cols-2">
        <Neighbour lesson={lesson.previous} label={t("lesson.previous")} plugin={course.plugin} languages={course.textLanguages} />
        <Neighbour lesson={lesson.next} label={t("lesson.next")} plugin={course.plugin} languages={course.textLanguages} end />
      </nav>
    </>
  );
}

/** `asOwner`: a private plugin, read by its owner; its course cannot be added. */
function Lesson({ lesson, asOwner }: { lesson: LessonView; asOwner: boolean }) {
  const { t, i18n } = useTranslation();
  const { courseState, lessonProgress, localState, noteLesson, onLocalChange, paths, preview, progressChanged, recordLesson, syncLessons } = useLearner();
  const { course, media } = lesson;
  const plugin = course.plugin;
  // The shorter of what the course states and what the file says: stated too long, a recording would
  // never count as heard; stated too short, the server already counts it as heard before its end.
  const length = useRef(media?.duration ?? null);
  const onLength = useCallback((seconds: number) => {
    length.current = length.current === null ? null : Math.min(length.current, seconds);
  }, []);
  const language = pickLanguage(lesson.text, i18n.language, course.textLanguages);
  const title = pickText(lesson.title, i18n.language, course.textLanguages);
  const ofCourse = courseTitle(course, i18n.language);
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const { added } = courseState(plugin, me);
  const text = useCourseText(lesson.text[language] ?? "", plugin);
  const marks = useMemo(() => timecodesOf(text), [text]);

  const player = useRef<LessonPlayerHandle>(null);
  const next = useRef<HTMLDivElement>(null);
  const [progress, setProgress] = useState(() => lessonProgress(plugin, lesson.id));
  const [reachable, setReachable] = useState(true);
  const [current, setCurrent] = useState<number | null>(null);
  // The address may ask for a second; otherwise start where the learner stopped.
  const [start] = useState(() => parseTimecode(window.location.hash) ?? progress.position);

  /** The playback since the last time it was kept. */
  const unkept = useRef<{ position: number; played: PlayedRange[] } | null>(null);
  const kept = useRef({ at: 0, sentAt: Date.now() });

  /** This sitting has already counted as listening in full, on the activity grid. */
  const counted = useRef(false);

  const keep = useCallback(() => {
    if (!unkept.current) return;
    const duration = length.current;
    const { played } = unkept.current;
    const before = lessonProgress(plugin, lesson.id).listened;
    const p = recordLesson(plugin, lesson.id, unkept.current, duration);
    // A lesson heard again in full, in one sitting, fills its day too.
    if (!counted.current && duration !== null && ((p.listened && !before) || listenedInFull(mergePlayed(played, duration), duration))) {
      counted.current = true;
      noteLesson(plugin, lesson.id, true);
    }
    unkept.current = null;
    kept.current.at = Date.now();
    setProgress(p);
  }, [plugin, lesson.id, lessonProgress, noteLesson, recordLesson]);

  const send = useCallback(() => {
    keep();
    kept.current.sentAt = Date.now();
    void syncLessons().then(() => setProgress(lessonProgress(plugin, lesson.id)));
  }, [keep, plugin, lesson.id, lessonProgress, syncLessons]);

  const onProgress = useCallback(
    (second: number, played: PlayedRange[]) => {
      const duration = length.current;
      // Heard to the end: the next visit starts from the beginning.
      unkept.current = { position: duration !== null && second >= duration - 1 ? 0 : second, played };
      // A seek lands a hair before the second it was given.
      setCurrent(marks.filter((m) => m <= second + 0.05).pop() ?? null);
      if (Date.now() - kept.current.at >= KEEP_EVERY_MS) keep();
      if (Date.now() - kept.current.sentAt >= SEND_EVERY_MS) send();
    },
    [marks, keep, send],
  );

  // Over as soon as the last needed second is heard, not at the next pause.
  const { listened } = progress;
  useEffect(() => {
    if (listened) void syncLessons();
  }, [listened, syncLessons]);

  useEffect(() => {
    recordLesson(plugin, lesson.id, { opened: true }, length.current);
    noteLesson(plugin, lesson.id, false);
    send();
    const onHide = () => document.visibilityState === "hidden" && send();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", send);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", send);
      send();
    };
  }, [plugin, lesson.id, send, noteLesson, recordLesson]);

  usePageTitle(title, ofCourse);

  // The address: a second of the recording, or a place in the text. It plays only when a click led
  // here; an address opened from elsewhere waits for the learner.
  useEffect(() => {
    const follow = (first: boolean) => {
      const hash = window.location.hash;
      const second = parseTimecode(hash);
      if (second !== null) player.current?.goTo(second, navigator.userActivation?.isActive ?? false);
      const place = hash && second === null ? document.getElementById(anchor(hash)) : null;
      if (place) place.scrollIntoView();
      else if (first) window.scrollTo(0, 0);
    };
    follow(true);
    const onAddress = () => follow(false);
    window.addEventListener("popstate", onAddress);
    return () => window.removeEventListener("popstate", onAddress);
  }, []);

  // A finished lesson leads to Play: its sentences and those of the lessons before it, or the language
  // at large when the lesson has none. The course need not be added: this lesson is open to everybody then.
  const play = paths.playPath(course.teaches, (added || !asOwner) && (lesson.sentences ?? lesson.practice?.addresses.length) ? plugin : null);
  const finish = () => {
    recordLesson(plugin, lesson.id, { finished: true }, length.current);
    send();
    progressChanged();
    navigateTo(play);
  };

  const days = progress.doneAt ? daysToNextLesson(progress.doneAt, course.rhythm?.every ?? "free") : 0;

  return (
    <>
      <BackLink href={added ? paths.learnPath(plugin) : paths.pluginPath(plugin)} to={ofCourse} />
      <p className="text-sm text-content-muted">{t("lesson.position", { n: lesson.position, total: course.lessons })}</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight text-content" lang={language}>
        {title}
      </h1>
      <div className="mb-5 mt-2">{!preview && !asOwner && <ShareButton title={`${title} · ${ofCourse}`} path={lessonPath(plugin, lesson.id)} />}</div>

      {media && (
        <LessonPlayer
          ref={player}
          media={media}
          start={start}
          heard={progress.played}
          listened={progress.listened}
          marks={marks}
          onProgress={onProgress}
          onStop={send}
          onReachable={setReachable}
          onLength={onLength}
        />
      )}

      <div className="mt-6">
        <LessonText
          html={text.html}
          language={language}
          current={current}
          onSecond={media && reachable ? (second) => player.current?.goTo(second, true) : null}
        />
      </div>

      <section className="mt-8 rounded-2xl border bg-surface p-4" aria-live="polite">
        {progress.doneAt ? (
          <>
            <p className="font-medium text-content">✓ {t("lesson.done")}</p>
            <p className="mt-1 text-sm text-content-muted">
              {!lesson.next
                ? t("lesson.last")
                : days === 0
                  ? t("lesson.nextReady")
                  : days === 1
                    ? t("lesson.nextTomorrow")
                    : t("lesson.nextInDays", { days })}
            </p>
            <div ref={next} className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
              {/* It goes once pressed: the keyboard goes on from Play. */}
              {!added && !asOwner && <AddCourseButton plugin={plugin} teaches={course.teaches} onAdded={() => next.current?.querySelector("a")?.focus()} />}
              <Link href={play} className={added || asOwner ? "rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover" : "rounded-lg border px-4 py-2 text-content hover:border-primary"}>
                {t("nav.play")}
              </Link>
              {!added && !asOwner && <p className="min-w-0 flex-1 basis-60 text-sm text-content-muted">{t("course.addNote")}</p>}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <button type="button" onClick={finish} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
              {t("lesson.finish")}
            </button>
            {media && <p className="min-w-0 flex-1 basis-60 text-sm text-content-muted">{t("lesson.finishNote")}</p>}
          </div>
        )}
      </section>

      <nav aria-label={t("lesson.nav")} className="mt-4 grid gap-3 sm:grid-cols-2">
        <Neighbour lesson={lesson.previous} label={t("lesson.previous")} plugin={plugin} languages={course.textLanguages} />
        <Neighbour lesson={lesson.next} label={t("lesson.next")} plugin={plugin} languages={course.textLanguages} end />
      </nav>
    </>
  );
}

function Neighbour({
  lesson,
  label,
  plugin,
  languages,
  end = false,
}: {
  lesson: LessonSummary | null;
  label: string;
  plugin: string;
  languages: readonly string[];
  end?: boolean;
}) {
  const { i18n } = useTranslation();
  const { lessonPath } = useLearner().paths;
  if (!lesson) return null;
  return (
    <Link href={lessonPath(plugin, lesson.id)} className={`rounded-2xl border bg-surface px-4 py-3 hover:border-primary ${end ? "sm:col-start-2 sm:text-right" : ""}`}>
      <span className="block text-xs text-content-muted">{label}</span>
      <span className="block font-medium text-content" lang={pickLanguage(lesson.title, i18n.language, languages)}>
        {pickText(lesson.title, i18n.language, languages)}
      </span>
    </Link>
  );
}
