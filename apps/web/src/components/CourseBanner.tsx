import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { dueLesson, practiceDate, type CourseView } from "@leksis/types";
import { courseMinutes, courseState, courseTitle, dismissBanner, fetchCourse, knownCourse, pickLanguage, pickText } from "../lib/course-client";
import { localState, onLocalChange } from "../lib/learn-client";
import { lessonPath } from "../lib/routes";
import { Link } from "./Link";

/**
 * The lesson due today in a course the learner added (plugin plan §4), above everything else on the
 * home page. One course is announced whatever language is studied; with several, only the one in
 * that language. Nothing is shown to anyone else, nor on the day a lesson was finished, nor once
 * put away for the day.
 */
export function CourseBanner({ study }: { study: string | null }) {
  const { t, i18n } = useTranslation();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const added = Object.keys(me?.courses ?? {}).filter((plugin) => courseState(plugin, me).added);
  const keys = added.join(" ");
  const [, refresh] = useState(0);

  useEffect(() => {
    let stale = false;
    for (const plugin of keys ? keys.split(" ") : []) {
      // Offline, or a course withdrawn since: no banner.
      fetchCourse(plugin).then(() => !stale && refresh((n) => n + 1), () => undefined);
    }
    return () => {
      stale = true;
    };
  }, [keys]);

  // A page left open overnight.
  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && refresh((n) => n + 1);
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  const today = new Date();
  const due = added
    .map((plugin) => ({ course: knownCourse(plugin), state: courseState(plugin, me) }))
    .filter((x): x is { course: CourseView; state: typeof x.state } => x.course !== undefined)
    .filter(({ course }) => added.length === 1 || course.teaches === study)
    // Two courses in one language: the one last opened.
    .sort((a, b) => (b.state.lastOpenedAt ?? "").localeCompare(a.state.lastOpenedAt ?? ""))
    .filter(({ state }) => state.dismissedOn !== practiceDate(today))
    .map(({ course, state }) => ({ course, lesson: dueLesson(course.lessons, course.rhythm, state.done, today) }))
    .find((x) => x.lesson !== null);
  if (!due?.lesson) return null;

  const { course, lesson } = due;
  const minutes = courseMinutes(lesson);
  return (
    <section aria-label={t("course.bannerLabel")} className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-primary bg-primary/5 px-5 py-4">
      <div className="min-w-0 flex-1 basis-60">
        <p className="text-sm text-content-muted">
          {t("course.bannerLead")} · <span lang={course.title ? pickLanguage(course.title, i18n.language, course.textLanguages) : undefined}>{courseTitle(course, i18n.language)}</span>
        </p>
        <p className="mt-0.5 text-lg font-semibold text-content">
          <span lang={pickLanguage(lesson.title, i18n.language, course.textLanguages)}>{pickText(lesson.title, i18n.language, course.textLanguages)}</span>
          {minutes !== null && <span className="ml-2 whitespace-nowrap text-sm font-normal text-content-muted">{t("course.minutes", { count: minutes })}</span>}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link href={lessonPath(course.plugin, lesson.id)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
          {t("course.openLesson")}
        </Link>
        <button type="button" onClick={() => dismissBanner(course.plugin)} className="rounded-lg px-3 py-2 text-sm text-content-muted hover:text-content">
          {t("course.notToday")}
        </button>
      </div>
    </section>
  );
}
