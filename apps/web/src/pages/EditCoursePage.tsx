import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { canonical, COURSE_LIMITS, COURSE_RHYTHM_UNITS, DEFAULT_FREE_LESSONS, type CourseEditorView, type CourseFields, type CourseRhythmUnit } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { LessonList } from "../components/editor/LessonList";
import { CARD, Confirm, Field, FIELD, LanguageTabs, NotOpened, PRIMARY, QUIET, RemovedList, SaveBar, SECONDARY, TagInput } from "../components/editor/parts";
import { PublishPanel } from "../components/editor/PublishPanel";
import { useDraft } from "../components/editor/use-draft";
import { LessonText, useCourseText } from "../components/LessonText";
import { BackLink } from "../components/BackLink";
import { Link } from "../components/Link";
import { pickLanguage, pickText, withText } from "../lib/course-client";
import { errorText } from "../lib/data-texts";
import type { CourseOrder } from "../lib/chapters";
import type { DraftState, DraftSync } from "../lib/draft-sync";
import { checkWorkingCopy, deleteCourse, discardChanges, exportCourse, fetchEditorView, fieldsSource } from "../lib/editor-client";
import { useLanguageName } from "../lib/language-names";
import { placeKey, useEditorPlace } from "../lib/editor-place";
import { editPath, learnersPath, navigateTo, pluginPath, previewPath, teachPath, versionsPath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/** The editor of a plugin's course, for its owner: its fields, its lessons, publication. */
export function EditCoursePage({ plugin }: { plugin: string }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const [view, setView] = useState<CourseEditorView | null>(null);
  const make = useMemo(() => (agent && did ? () => fieldsSource(agent, did, plugin, setView) : null), [agent, did, plugin]);
  const { sync, state } = useDraft<CourseFields>(make);
  // Once open, the editor names itself.
  usePageTitle(sync && view && state.content ? null : t("editor.title"));

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
        <BackLink href={teachPath()} to={t("nav.teach")} />
        {/* A course never published has no page yet. */}
        {view?.published && <Link href={pluginPath(plugin)} className="py-1 text-primary hover:underline">{t("editor.coursePage")}</Link>}
      </div>
      {sync && view && state.content ? (
        <Editor plugin={plugin} view={view} sync={sync} state={state} fields={state.content} onView={setView} />
      ) : (
        <NotOpened state={state} onRetry={() => void sync?.load()} />
      )}
    </main>
  );
}

function Editor({
  plugin,
  view,
  sync,
  state,
  fields,
  onView,
}: {
  plugin: string;
  view: CourseEditorView;
  sync: DraftSync<CourseFields>;
  state: DraftState<CourseFields>;
  fields: CourseFields;
  onView: (v: CourseEditorView) => void;
}) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent, did } = useSession();
  const languages = fields.textLanguages;
  const { back, leave } = useEditorPlace(placeKey(did!, plugin, null));
  const [chosen, setChosen] = useState(() => back?.language ?? (languages.length ? pickLanguage(Object.fromEntries(languages.map((l) => [l, ""])), i18n.language, languages) : ""));
  const language = languages.includes(chosen) ? chosen : languages[0]!;
  const [added, setAdded] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [published, setPublished] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(false);

  const change = (part: Partial<CourseFields>) => {
    setPublished("");
    sync.change({ ...fields, ...part });
  };

  // The lessons' badges, and whether anything is unpublished, are the server's to say.
  useEffect(() => {
    if (state.status !== "saved" || !agent || canonical(view.fields) === canonical(fields)) return;
    let stale = false;
    fetchEditorView(agent, plugin)
      .then((v) => !stale && onView(v))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [state.status, agent, plugin, onView, view.fields, fields]);

  const known = useMemo(() => new Map(view.lessons.map((l) => [l.id, l])), [view]);
  const titleOf = useCallback(
    (id: string) => pickText(known.get(id)?.title ?? {}, i18n.language, languages) || t("editor.noTitle", { id }),
    [known, i18n.language, languages, t],
  );
  const title = pickText(fields.title ?? {}, i18n.language, languages) || view.pluginTitle;
  usePageTitle(t("editor.docTitle", { course: title }));

  const description = fields.description?.[language] ?? "";
  const text = useCourseText(description, plugin);
  const used = (tag: string) =>
    !!fields.title?.[tag]?.trim() || !!fields.description?.[tag]?.trim() || fields.chapters?.some((c) => c.title[tag]?.trim()) || view.lessons.some((l) => l.languages.includes(tag) || !!l.title[tag]?.trim());

  const removeLanguage = () => {
    const without = (texts: CourseFields["title"]) => Object.fromEntries(Object.entries(texts ?? {}).filter(([l]) => l !== language));
    change({ textLanguages: languages.filter((l) => l !== language), title: without(fields.title), description: without(fields.description), ...(fields.chapters ? { chapters: fields.chapters.map((c) => ({ ...c, title: without(c.title) })) } : {}) });
  };

  const { rhythm } = fields;
  /** Left empty, the course does not say, and has no such field. */
  const setFree = (typed: string) => {
    const { freeLessons: _before, ...rest } = fields;
    void _before;
    const digits = typed.replace(/\D/g, "");
    setPublished("");
    sync.change({ ...rest, ...(digits ? { freeLessons: Math.min(Number(digits), COURSE_LIMITS.lessons) } : {}) });
  };
  /** A course without chapters has no such field, rather than an empty one. */
  const setOrder = ({ lessons, chapters }: CourseOrder) => {
    const { chapters: _before, ...rest } = fields;
    void _before;
    setPublished("");
    sync.change({ ...rest, lessons, ...(chapters.length ? { chapters } : {}) });
  };

  const discard = async () => {
    setError("");
    try {
      await sync.flush();
      await discardChanges(agent!, plugin, (await checkWorkingCopy(agent!, plugin)).tag);
      setPublishing(false);
      await sync.reload();
    } catch (err) {
      setError(t("editor.discardError", { message: errorText(err) }));
    }
  };
  const remove = async () => {
    setError("");
    try {
      await sync.flush();
      await deleteCourse(agent!, did!, plugin, (await checkWorkingCopy(agent!, plugin)).tag);
      navigateTo(teachPath());
      window.scrollTo(0, 0);
    } catch (err) {
      setError(t("start.deleteError", { message: errorText(err) }));
      window.scrollTo(0, 0);
    }
  };
  const download = async () => {
    setError("");
    try {
      await sync.flush();
      await exportCourse(agent!, plugin);
    } catch (err) {
      setError(t("editor.exportError", { message: errorText(err) }));
    }
  };

  const changed = view.changed || state.status !== "saved";
  return (
    <div className="mt-4 space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight text-content">{t("editor.title")}</h1>
        <p className="text-sm text-content-muted">
          {view.published
            ? t("editor.published", { version: view.published.version, date: new Date(view.published.publishedAt).toLocaleDateString(i18n.language, { dateStyle: "long" }) })
            : t("start.never")}{" "}
          {t("editor.draftNote")}{" "}
          {view.published && (
            <Link href={versionsPath(plugin)} onFollow={() => leave(language)} className="text-primary hover:underline">
              {t("versions.open")}
            </Link>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {!publishing && (
            <button type="button" onClick={() => setPublishing(true)} className={PRIMARY}>
              {t("editor.checkButton")}
            </button>
          )}
          <Link href={previewPath(plugin)} onFollow={() => leave(language)} className={SECONDARY}>
            {t("preview.open")}
          </Link>
          {view.published && (
            <Link href={learnersPath(plugin)} onFollow={() => leave(language)} className={SECONDARY}>
              {t("learners.title")}
            </Link>
          )}
          <span className="px-1 text-sm text-content-muted">{t(changed ? "editor.hasChanges" : "editor.noChanges")}</span>
        </div>
        {published && (
          <p role="status" className="text-content">
            ✓{" "}
            <Link href={pluginPath(plugin)} className="text-primary hover:underline">
              {t("editor.publishedNow", { version: published })}
            </Link>
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
      </header>

      {publishing && agent && did && (
        <PublishPanel
          agent={agent}
          did={did}
          plugin={plugin}
          lessons={fields.lessons}
          titleOf={titleOf}
          save={() => sync.flush()}
          onClose={() => setPublishing(false)}
          onPublished={(version) => {
            setPublishing(false);
            setPublished(version);
            void sync.reload();
          }}
        />
      )}

      <section className={`${CARD} space-y-4`}>
        <h2 className="text-xl font-semibold text-content">{t("editor.course")}</h2>
        <LanguageTabs languages={languages} value={language} onChange={setChosen} />
        <Field label={t("editor.titleField")} note={t("editor.titleNote")}>
          {(id, noteId) => (
            <input
              id={id}
              aria-describedby={noteId}
              lang={language}
              value={fields.title?.[language] ?? ""}
              maxLength={COURSE_LIMITS.title}
              onChange={(e) => change({ title: withText(fields.title, language, e.target.value) })}
              className={FIELD}
            />
          )}
        </Field>
        <Field label={t("editor.description")}>
          {(id) => (
            <textarea
              id={id}
              lang={language}
              rows={5}
              value={description}
              maxLength={COURSE_LIMITS.text}
              onChange={(e) => change({ description: withText(fields.description, language, e.target.value) })}
              className={`${FIELD} font-mono text-sm`}
            />
          )}
        </Field>
        {(preview || text.removed.length > 0) && (
          <div className="space-y-3">
            {preview && <LessonText html={text.html} language={language} current={null} onSecond={null} onLesson={(l) => navigateTo(editPath(plugin, l))} />}
            <RemovedList removed={text.removed} />
          </div>
        )}
        <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)} className={SECONDARY}>
          {t("editor.preview")}
        </button>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("editor.teaches")} note={t("editor.teachesNote")}>
            {(id, noteId) => <TagInput id={id} noteId={noteId} value={fields.teaches} onChange={(teaches) => change({ teaches })} />}
          </Field>
          <div className="space-y-3">
            <Field label={t("editor.rhythm")}>
              {(id) => (
                <select id={id} value={rhythm?.every ?? "free"} onChange={(e) => change({ rhythm: { every: e.target.value as CourseRhythmUnit } })} className={FIELD}>
                  {COURSE_RHYTHM_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {t(`editor.every.${u}`)}
                    </option>
                  ))}
                </select>
              )}
            </Field>
            <Field label={t("editor.freeLessons")} note={t("editor.freeLessonsNote", { n: DEFAULT_FREE_LESSONS })}>
              {(id, noteId) => (
                <input
                  id={id}
                  aria-describedby={noteId}
                  inputMode="numeric"
                  value={fields.freeLessons ?? ""}
                  placeholder={String(DEFAULT_FREE_LESSONS)}
                  onChange={(e) => setFree(e.target.value)}
                  className={FIELD}
                />
              )}
            </Field>
          </div>
        </div>

        <form
          className="flex flex-wrap items-start gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!added || languages.includes(added)) return;
            change({ textLanguages: [...languages, added] });
            setChosen(added);
            setAdded("");
          }}
        >
          <Field label={t("editor.addLanguage")}>{(id) => <TagInput id={id} value={added} onChange={setAdded} />}</Field>
          <button type="submit" disabled={!added || languages.includes(added)} className={`${SECONDARY} sm:mt-6`}>
            {t("editor.addLanguageButton")}
          </button>
          {languages.length > 1 && !used(language) && (
            <button type="button" onClick={removeLanguage} className={`${QUIET} sm:mt-6`}>
              {t("editor.removeLanguage", { language: name(language) })}
            </button>
          )}
        </form>
      </section>

      <LessonList
        plugin={plugin}
        order={fields.lessons}
        chapters={fields.chapters ?? []}
        language={language}
        languages={languages}
        known={known}
        titleOf={titleOf}
        removed={view.removed ?? []}
        retired={view.retired ?? []}
        onChange={setOrder}
      />

      <section className="flex flex-wrap items-center gap-3 border-t pt-4">
        <button type="button" onClick={() => void download()} className={SECONDARY}>
          {t("editor.export")}
        </button>
        <p className="min-w-0 flex-1 basis-60 text-sm text-content-muted">{t("editor.exportNote")}</p>
        {!view.published && <Confirm label={t("start.delete")} question={t("start.deleteConfirm")} onConfirm={() => void remove()} />}
        {view.published && view.changed && (
          <Confirm label={t("editor.discard")} question={t("editor.discardConfirm", { version: view.published.version })} onConfirm={() => void discard()} />
        )}
      </section>
      <SaveBar sync={sync} state={state} describe={(f) => [Object.values(f.title ?? {}).join(" / "), ...Object.values(f.description ?? {}), ...(f.chapters ?? []).map((c) => Object.values(c.title).join(" / ")), f.lessons.join(", ")].filter(Boolean).join("\n\n")} />
    </div>
  );
}
