import { Fragment, useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { ownEntry, type CourseView, type LessonSummary } from "@leksis/types";
import { ChapterMenu, ChapterTitle } from "../components/ChapterMenu";
import { Closed } from "../components/CourseSection";
import { LanguageBar } from "../components/LanguageBar";
import { LessonNotices } from "../components/LessonNotices";
import { Link } from "../components/Link";
import { ShareButton } from "../components/ShareButton";
import { courseMinutes, courseTitle, openLessons, pickLanguage, pickText, syncLessons } from "../lib/course-client";
import { lessonGroups } from "../lib/chapters";
import { chooseCourse, coursePlace } from "../lib/course-place";
import { dataText } from "../lib/data-texts";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, setPreference } from "../lib/learn-client";
import { useLearner } from "../lib/learner";
import { useSuggestedCourses } from "../lib/open-courses";
import { learnLanguagePath, learnPath, navigateTo, pluginPath, storePath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";
import { useCourses } from "../lib/use-courses";

const PRIMARY = "shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover";

/** The lessons of the courses this person added: one course at a time, the one last opened first. */
export function LearnPage({ course: asked, language }: { course: string | null; language: string | null }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const courses = useCourses();
  const find = (plugin: string) => courses.find((c) => c.plugin === plugin)?.course;
  const shown = chooseCourse(courses.map((c) => c.plugin), { course: asked, language }, (plugin) => find(plugin)?.teaches);
  const course = shown === null ? undefined : find(shown);
  const error = courses.find((c) => c.plugin === shown)?.error;
  const waiting = shown === null ? courses.some((c) => !c.course && !c.error) : !course && !error;
  const suggested = useSuggestedCourses().filter((c) => !language || c.teaches === language);
  usePageTitle(course && courseTitle(course, i18n.language), t("nav.learn"));

  useEffect(() => {
    window.scrollTo(0, 0);
    // The lesson just read, then what was read on another device.
    void syncLessons().then(() => (localState().secret ? fetchMe() : undefined)).catch(() => undefined);
  }, []);

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <LanguageBar
        only={[...new Set(courses.flatMap((c) => (c.course ? [c.course.teaches] : [])))]}
        current={course?.teaches ?? language}
        onSelect={(l) => {
          setPreference({ study: l });
          navigateTo(learnLanguagePath(l));
        }}
      />
      {courses.length > 1 && (
        <label className="mb-4 flex flex-wrap items-center gap-2 text-sm text-content-muted">
          {t("course.yours")}
          <select value={shown ?? ""} onChange={(e) => navigateTo(learnPath(e.target.value))} className="min-w-0 max-w-full rounded-lg border bg-surface px-3 py-2 text-content">
            {shown === null && <option value="" />}
            {courses.map((c) => (
              <option key={c.plugin} value={c.plugin}>
                {c.course ? courseTitle(c.course, i18n.language) : c.plugin}
              </option>
            ))}
          </select>
        </label>
      )}
      {course ? (
        <LearnCourse course={course} />
      ) : waiting ? (
        <p className="text-content-muted">{t("common.loading")}</p>
      ) : (
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold tracking-tight text-content">{t("nav.learn")}</h1>
          {error ? (
            <p role="alert" className="text-danger">{t("course.loadError", { message: error })}</p>
          ) : suggested.length ? (
            <>
              <p className="text-content">{t("course.suggested")}</p>
              <ul className="space-y-2">
                {suggested.map((c) => (
                  <li key={c.plugin} className="flex items-center gap-4 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="font-medium text-content">{dataText(c.title)}</h2>
                      <p className="text-sm text-content-muted"><bdi>{name(c.teaches)}</bdi> · {t("store.course", { count: c.lessons })}</p>
                    </div>
                    <Link href={pluginPath(c.plugin)} className={PRIMARY}>{t("course.see")}</Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="text-content">{courses.length && language ? t("course.noneIn", { language: name(language) }) : t("course.none")}</p>
          )}
          <Link href={storePath()} className={suggested.length && !error ? "inline-block rounded-lg border px-4 py-2 text-sm text-content hover:border-primary" : `${PRIMARY} inline-block`}>
            {t("nav.store")}
          </Link>
        </div>
      )}
    </main>
  );
}

/** The lessons of a course, with the one to take next. */
export function LearnCourse({ course }: { course: CourseView }) {
  const { t, i18n } = useTranslation();
  const { courseState, localState, onLocalChange, paths, preview } = useLearner();
  const { plugin, lessons, textLanguages } = course;
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const { did } = useSession();
  const { added, done } = courseState(plugin, me);
  const open = preview ? lessons.length : openLessons(course, { connected: !!did, added });
  const { finished, next } = coursePlace(course, done);
  const groups = lessonGroups(lessons, course.chapters);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight text-content" lang={course.title ? pickLanguage(course.title, i18n.language, textLanguages) : undefined}>
        {courseTitle(course, i18n.language)}
      </h1>
      <p className="mt-0.5 text-sm text-content-muted">
        {t("course.progress", { done: finished, total: lessons.length })}{" "}
        <Link href={paths.pluginPath(plugin)} className="text-primary hover:underline">
          {t("course.see")}
        </Link>
      </p>
      {!preview && <p className="mt-2"><ShareButton title={courseTitle(course, i18n.language)} path={pluginPath(plugin)} /></p>}

      {next && (
        <section className={`mt-3 flex items-center gap-4 rounded-2xl border px-4 py-3 ${next.days ? "bg-surface" : "border-primary/40 bg-primary/10"}`}>
          <div className="min-w-0 flex-1">
            <h2 className="font-medium text-content">
              {next.days === 0 ? t("course.today", { n: next.n }) : next.days === 1 ? t("course.tomorrow", { n: next.n }) : t("course.inDays", { n: next.n, days: next.days })}
            </h2>
            <p className="text-sm text-content-muted">
              <Title lesson={next.lesson} languages={textLanguages} />
              <Minutes lesson={next.lesson} before=" · " />
            </p>
          </div>
          <Link href={paths.lessonPath(plugin, next.lesson.id)} className={PRIMARY}>
            {t("course.open")}
          </Link>
        </section>
      )}

      {!preview && did && added && course.rhythm && course.rhythm.every !== "free" && <LessonNotices />}

      <ChapterMenu groups={groups} languages={textLanguages} />
      {groups.map((g) => (
        <Fragment key={g.from}>
          {g.title && <ChapterTitle level="h2" title={g.title} from={g.from} languages={textLanguages} className="mt-6" />}
          <ol className="mt-2 divide-y">
            {/* The lesson shown above is not said twice, unless its chapter would have nothing under it. */}
            {g.lessons.filter((l) => l !== next?.lesson || (g.title && g.lessons.length === 1)).map((l) => (
              <li key={l.id}>
                <Link href={paths.lessonPath(plugin, l.id)} className="flex min-h-[2.75rem] items-center justify-between gap-4 py-2.5 hover:text-primary">
                  <span className="min-w-0 text-content">
                    <Title lesson={l} languages={textLanguages} />
                  </span>
                  <span className="shrink-0 text-sm text-content-muted">{lessons.indexOf(l) >= open ? <Closed note={t(did ? "course.onceAdded" : "course.withAccount")} /> : ownEntry(done, l.id) === undefined ? <Minutes lesson={l} /> : t("course.finished")}</span>
                </Link>
              </li>
            ))}
          </ol>
        </Fragment>
      ))}

      {lessons.some((l) => l.sentences > 0 && ownEntry(done, l.id) !== undefined) && (
        <p className="mt-4">
          <Link href={paths.playPath(course.teaches, plugin)} className="text-primary hover:underline">
            {t("course.practise")}
          </Link>
        </p>
      )}
    </>
  );
}

function Title({ lesson, languages }: { lesson: LessonSummary; languages: readonly string[] }) {
  const { i18n } = useTranslation();
  return <span lang={pickLanguage(lesson.title, i18n.language, languages)}>{pickText(lesson.title, i18n.language, languages)}</span>;
}

function Minutes({ lesson, before = "" }: { lesson: LessonSummary; before?: string }) {
  const { t } = useTranslation();
  const minutes = courseMinutes(lesson);
  return minutes === null ? null : <>{before}{t("course.minutes", { count: minutes })}</>;
}
