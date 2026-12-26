import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CourseView } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { NotOpened } from "../components/editor/parts";
import { CourseSection } from "../components/CourseSection";
import { BackLink } from "../components/BackLink";
import { courseTitle, pickText } from "../lib/course-client";
import { unsaved, type DraftState } from "../lib/draft-sync";
import { placeKey } from "../lib/editor-place";
import { HttpError } from "../lib/learn-client";
import { LearnerProvider, type Learner } from "../lib/learner";
import { useLanguageName } from "../lib/language-names";
import { usePageTitle } from "../lib/page-title";
import { fetchPreview, previewLearner } from "../lib/preview-learner";
import { editPath, teachPath, versionsPath, type PreviewKind } from "../lib/routes";
import { LearnCourse } from "./LearnPage";
import { LessonPage } from "./LessonPage";
import { PlayPage } from "./PlayPage";

/**
 * The learners' view of a course being edited, for its owner: the learners' own pages, on the draft, with
 * a learner whose progress is held by this page alone and forgotten with it. `revision`: the same, on a
 * version published earlier.
 */
export function PreviewPage({ plugin, page, lesson, revision }: { plugin: string; page: PreviewKind; lesson: string | null; revision?: number }) {
  const { t, i18n } = useTranslation();
  const { agent, did } = useSession();
  const [open, setOpen] = useState<{ course: CourseView; learner: Learner } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  /** The preview opens on a lesson from its editor alone; what is looked at afterwards changes nothing to the way back. */
  const [cameFrom] = useState(lesson);
  usePageTitle(open ? null : t("preview.title"));

  useEffect(() => {
    setOpen(null);
    setError(null);
    if (!agent) return;
    let stale = false;
    fetchPreview(agent, plugin, revision)
      .then((course) => !stale && setOpen({ course, learner: previewLearner(agent, course, revision) }))
      .catch((err: Error) => !stale && setError(err));
    return () => {
      stale = true;
    };
  }, [agent, plugin, revision, attempt]);

  /** To the lesson being edited that led here, else to Teach; from an earlier version, to the versions. */
  const back = (from: string) =>
    revision !== undefined ? { href: versionsPath(plugin), to: t("versions.title") } : cameFrom ? { href: editPath(plugin, cameFrom), to: from } : { href: teachPath(), to: t("nav.teach") };

  if (!open || !did) {
    const state: DraftState<never> = {
      status: error ? "failed" : "loading", content: null, other: null, message: "", error, code: error instanceof HttpError ? error.status : 0,
    };
    return (
      <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        <BackLink {...back(t("editor.title"))} />
        <NotOpened state={state} onRetry={() => setAttempt((n) => n + 1)} />
      </main>
    );
  }

  const { course, learner } = open;
  const name = revision === undefined ? t("preview.title") : t("versions.version", { version: course.version });
  const edited = course.lessons.find((l) => l.id === cameFrom);
  const behind = revision === undefined && unsaved([placeKey(did, plugin, null), ...course.lessons.map((l) => placeKey(did, plugin, l.id))]).length > 0;
  return (
    <LearnerProvider value={learner}>
      <div role="note" className="border-b border-warning bg-surface px-4 py-2 text-sm text-content sm:px-6">
        {/* Of the preview, so above the page: a lesson has the learner's own way back too. */}
        <BackLink {...back((edited && pickText(edited.title, i18n.language, course.textLanguages)) || t("editor.title"))} />
        <p>{revision === undefined ? t("preview.note") : t("versions.note", { version: course.version })}</p>
        {behind && <p className="mt-1 text-warning">{t("preview.unsaved")}</p>}
      </div>
      <Page course={course} page={page} lesson={lesson} />
      {/* At the bottom: the player of a lesson holds the top. */}
      <div role="region" aria-label={name} className="sticky bottom-0 z-20 border-t-2 border-warning bg-surface px-4 py-2 text-sm sm:px-6">
        <span className="font-semibold text-content">{name}</span>
      </div>
    </LearnerProvider>
  );
}

function Page({ course, page, lesson }: { course: CourseView; page: PreviewKind; lesson: string | null }) {
  if (page === "lesson" && lesson !== null) return <LessonPage key={lesson} plugin={course.plugin} lessonId={lesson} />;
  if (page === "practice") return <PlayPage course={course.plugin} />;
  return <CoursePage key={page} course={course} page={page} />;
}

function CoursePage({ course, page }: { course: CourseView; page: PreviewKind }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  usePageTitle(courseTitle(course, i18n.language), t("preview.title"));
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      {page === "learn" ? (
        <LearnCourse course={course} />
      ) : page === "play" ? (
        <p className="text-content">{t("preview.play", { language: name(course.teaches) })}</p>
      ) : (
        <>
          <h1 className="mb-4 text-3xl font-semibold tracking-tight text-content">{course.pluginTitle}</h1>
          <CourseSection plugin={course.plugin} isPrivate={false} isOwner={false} />
        </>
      )}
    </main>
  );
}
