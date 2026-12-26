import { Fragment, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { nextLesson, ownEntry, RATINGS, type CourseView, type LessonSummary } from "@leksis/types";
import { courseMinutes, courseTitle, openLessons, pickLanguage, pickText } from "../lib/course-client";
import { errorText } from "../lib/data-texts";
import { useLearner } from "../lib/learner";
import { editPath } from "../lib/routes";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { linkAll } from "../lib/account";
import { undecidedLearner } from "../lib/learn-client";
import { lessonGroups } from "../lib/chapters";
import { ChapterMenu, ChapterTitle } from "./ChapterMenu";
import { LessonText, useCourseText } from "./LessonText";
import { Link } from "./Link";
import { RateCourse } from "./Stars";

const PRIMARY = "rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50";
const SECONDARY = "rounded-lg border px-4 py-2 text-content hover:border-primary";

/** Add the course to Learn. The same button on the plugin page and after a lesson. */
export function AddCourseButton({ plugin, teaches, onAdded }: { plugin: string; teaches: string; onAdded?: () => void }) {
  const { t } = useTranslation();
  const { busy, error, set } = useAdding(plugin, teaches, onAdded);
  return (
    <>
      <button type="button" disabled={busy} onClick={() => void set(true)} className={PRIMARY}>
        {t("course.add")}
      </button>
      {error && <p role="alert" className="w-full text-sm text-danger">{t("course.saveError", { message: error })}</p>}
    </>
  );
}

/** Adding a course also makes its language the one studied; removing it leaves that as it is. `onSet`: once done. */
function useAdding(plugin: string, teaches: string, onSet?: () => void) {
  const { t } = useTranslation();
  const { setCourseAdded, setPreference, preview } = useLearner();
  const { agent, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = async (added: boolean) => {
    if (added && !preview && !did) return requestLogin(t("course.accountToAdd"));
    setBusy(true);
    setError("");
    try {
      // Just after the login, this browser may not be known as the account's yet.
      if (added && !preview && agent && did && !undecidedLearner()) await linkAll(agent, did);
      await setCourseAdded(plugin, added);
      if (added) setPreference({ study: teaches });
      onSet?.();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, set };
}

/** The course of a plugin on its page: what it is, its lessons (all open), and the learner's place in it. */
export function CourseSection({ plugin, isPrivate, isOwner }: { plugin: string; isPrivate: boolean; isOwner: boolean }) {
  const { t } = useTranslation();
  const { fetchCourse, refresh } = useLearner();
  const [course, setCourse] = useState<CourseView | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stale = false;
    setCourse(null);
    setError("");
    fetchCourse(plugin)
      .then((c) => !stale && setCourse(c))
      .catch((err: Error) => !stale && setError(errorText(err)));
    // The learner's place may have moved on another device.
    refresh();
    return () => {
      stale = true;
    };
  }, [plugin, fetchCourse, refresh]);

  if (error) return <p role="alert" className="text-danger">{t("course.loadError", { message: error })}</p>;
  if (!course) return <p className="text-content-muted">{t("common.loading")}</p>;
  return <Course course={course} isPrivate={isPrivate} isOwner={isOwner} />;
}

function Course({ course, isPrivate, isOwner }: { course: CourseView; isPrivate: boolean; isOwner: boolean }) {
  const { t, i18n } = useTranslation();
  const { courseState, localState, onLocalChange, paths, preview } = useLearner();
  const { did } = useSession();
  const { plugin, lessons, rhythm, textLanguages } = course;
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const state = courseState(plugin, me);
  // The button pressed is gone: the keyboard goes on from the first of those that took its place.
  const buttons = useRef<HTMLDivElement>(null);
  const [moved, setMoved] = useState(0);
  const onSet = () => setMoved((n) => n + 1);
  useEffect(() => {
    if (moved) buttons.current?.querySelector<HTMLElement>("a, button")?.focus();
  }, [moved]);
  const { busy, error, set } = useAdding(plugin, course.teaches, onSet);

  const language = course.description ? pickLanguage(course.description, i18n.language, textLanguages) : undefined;
  const text = useCourseText(language ? (course.description?.[language] ?? "") : "", plugin);
  // The page's own heading is the plugin's title: the course's is shown only when it says something else.
  const title = courseTitle(course, i18n.language);
  const titleLanguage = course.title ? pickLanguage(course.title, i18n.language, textLanguages) : undefined;

  const done = lessons.filter((l) => ownEntry(state.done, l.id) !== undefined);
  const next = nextLesson(lessons, state.done);
  const groups = lessonGroups(lessons, course.chapters);
  const open = isPrivate || isOwner || preview ? lessons.length : openLessons(course, { connected: !!did, added: state.added });
  const every = rhythm?.every ?? "free";
  const practisable = done.some((l) => l.sentences > 0);

  return (
    <section className="space-y-4">
      {isOwner && (
        <Link href={editPath(plugin)} className={`${SECONDARY} inline-block`}>
          {t("editor.open")}
        </Link>
      )}
      {title !== course.pluginTitle && (
        <h2 className="text-xl font-semibold text-content" lang={titleLanguage}>
          {title}
        </h2>
      )}
      {isPrivate ? (
        <p className="text-sm text-content-muted">{t(isOwner ? "course.privateOwner" : "lesson.private")}</p>
      ) : (
        <div ref={buttons} className="rounded-2xl border bg-surface p-4">
          {state.added ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {next && (
                  <Link href={paths.lessonPath(plugin, next.id)} className={PRIMARY}>
                    {t(done.length ? "course.continue" : "course.start", { n: lessons.indexOf(next) + 1 })}
                  </Link>
                )}
                {practisable && (
                  <Link href={paths.playPath(course.teaches, plugin)} className={next ? SECONDARY : PRIMARY}>
                    {t("course.practise")}
                  </Link>
                )}
                <button type="button" disabled={busy} onClick={() => void set(false)} className="rounded-lg px-3 py-2 sm:ml-auto text-sm text-content-muted hover:text-content disabled:opacity-50">
                  {t("course.remove")}
                </button>
              </div>
              <p className="mt-3 text-sm text-content-muted">
                {t("course.progress", { done: done.length, total: lessons.length })} {t(practisable ? "course.practiseNote" : done.length ? "course.closed.noSentence" : "course.practiseLater")}
              </p>
              {error && <p role="alert" className="mt-2 text-sm text-danger">{t("course.saveError", { message: error })}</p>}
              {done.length >= RATINGS.lessons && !isOwner && !preview && <RateCourse plugin={plugin} />}
            </>
          ) : (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <AddCourseButton plugin={plugin} teaches={course.teaches} onAdded={onSet} />
              <p className="min-w-0 flex-1 basis-60 text-sm text-content-muted">
                {t("course.addNote")} {done.length > 0 && t("course.kept", { count: done.length })}
              </p>
            </div>
          )}
        </div>
      )}
      {language && <LessonText html={text.html} language={language} current={null} onSecond={null} />}

      <div>
        <h2 className="text-lg font-semibold text-content">{t("course.lessons")}</h2>
        <p className="mt-1 text-sm text-content-muted">
          {t(`course.rhythm.${every}`)} {open < lessons.length ? t(did ? "course.freeThenAdd" : "course.freeThenAccount", { n: open, all: lessons.length }) : t("course.allOpen")}
        </p>
        <ChapterMenu groups={groups} languages={textLanguages} />
        {groups.map((g) => (
          <Fragment key={g.from}>
            {g.title && <ChapterTitle level="h3" title={g.title} from={g.from} languages={textLanguages} className="mt-6" />}
            <ol start={g.from} className="mt-3 divide-y overflow-hidden rounded-2xl border bg-surface">
              {g.lessons.map((l, k) => (
                <LessonRow
                  key={l.id}
                  lesson={l}
                  languages={textLanguages}
                  href={isPrivate && !isOwner ? null : paths.lessonPath(plugin, l.id)}
                  done={ownEntry(state.done, l.id) !== undefined}
                  last={state.lastLesson === l.id}
                  closed={g.from + k <= open ? null : t(did ? "course.onceAdded" : "course.withAccount")}
                />
              ))}
            </ol>
          </Fragment>
        ))}
      </div>
    </section>
  );
}

/** The lock of a lesson that does not open yet, and what it takes. */
export function Closed({ note }: { note: string }) {
  return (
    <span className="shrink-0 text-xs text-content-muted">
      <span aria-hidden>🔒 </span>
      {note}
    </span>
  );
}

function LessonRow({ lesson, languages, href, done, last, closed }: {
  lesson: LessonSummary;
  languages: readonly string[];
  href: string | null;
  done: boolean;
  last: boolean;
  /** What it takes to open it. */
  closed: string | null;
}) {
  const { t, i18n } = useTranslation();
  const minutes = courseMinutes(lesson);
  const notes = [
    minutes !== null && t("course.minutes", { count: minutes }),
    lesson.sentences > 0 && t("course.sentences", { count: lesson.sentences }),
  ].filter(Boolean);
  const content = (
    <>
      <span
        aria-hidden
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs ${done ? "border-primary bg-primary text-primary-fg" : "text-transparent"}`}
      >
        ✓
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-content" lang={pickLanguage(lesson.title, i18n.language, languages)}>
          {pickText(lesson.title, i18n.language, languages)}
        </span>
        <span className="block text-xs text-content-muted">{notes.join(" · ")}</span>
      </span>
      {closed && <Closed note={closed} />}
      {done && <span className="sr-only">{t("lesson.done")}</span>}
      {last && <span className="shrink-0 text-xs text-primary">{t("course.lastOpened")}</span>}
    </>
  );
  const row = "flex items-center gap-3 px-4 py-3";
  return <li>{href ? <Link href={href} className={`${row} hover:bg-surface-muted`}>{content}</Link> : <div className={row}>{content}</div>}</li>;
}
