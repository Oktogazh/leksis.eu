import { useDeferredValue, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  COURSE_LIMITS,
  courseContentIssues,
  formatTimecode,
  type CourseEditorView,
  type EditorSentencesResponse,
  type LessonContent,
} from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { Field, FIELD, LanguageTabs, NotOpened, RemovedList, SaveBar, SECONDARY } from "../components/editor/parts";
import { PracticePicker } from "../components/editor/PracticePicker";
import { RecordingSentences } from "../components/editor/RecordingSentences";
import { RecordingField } from "../components/editor/RecordingField";
import { useDraft } from "../components/editor/use-draft";
import { LessonPlayer, type LessonPlayerHandle } from "../components/LessonPlayer";
import { LessonText, timecodesOf, useCourseText } from "../components/LessonText";
import { Link } from "../components/Link";
import { pickLanguage, pickText, withText } from "../lib/course-client";
import { errorText, issueText } from "../lib/data-texts";
import type { DraftState, DraftSync } from "../lib/draft-sync";
import { fetchEditorView, fetchSentences, lessonSource } from "../lib/editor-client";
import { placeKey, useEditorPlace } from "../lib/editor-place";
import { docsPath, editPath, lessonPath, navigateTo, previewPath } from "../lib/routes";
import { roundSecond, setTimecode } from "../lib/timecode-edit";
import { usePageTitle } from "../lib/page-title";

const APPLE = /Mac|iPhone|iPad/.test(navigator.platform);
const KEY = APPLE ? "⌘ Enter" : "Ctrl Enter";
const PLAY_KEY = APPLE ? "⌘ ⇧ Enter" : "Ctrl Shift Enter";

/** The editor of one lesson, for the plugin's owner. Nothing here counts as the owner's own practice. */
export function EditLessonPage({ plugin, lessonId }: { plugin: string; lessonId: string }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const [view, setView] = useState<CourseEditorView | null>(null);
  const [sentences, setSentences] = useState<EditorSentencesResponse | null>(null);
  const [sentencesError, setSentencesError] = useState("");
  const make = useMemo(
    () =>
      agent && did
        ? () => {
            const source = lessonSource(agent, did, plugin, lessonId);
            return {
              ...source,
              load: async () => {
                const [stored, course] = await Promise.all([source.load(), fetchEditorView(agent, plugin)]);
                setView(course);
                return stored;
              },
            };
          }
        : null,
    [agent, did, plugin, lessonId],
  );
  const { sync, state } = useDraft<LessonContent>(make);
  // Once open, the editor names itself.
  usePageTitle(sync && state.content ? null : t("editor.title"));

  useEffect(() => {
    if (!agent) return;
    let stale = false;
    fetchSentences(agent, plugin)
      .then((s) => !stale && setSentences(s))
      .catch((err: Error) => !stale && setSentencesError(errorText(err)));
    return () => {
      stale = true;
    };
  }, [agent, plugin]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6">
      <Link href={editPath(plugin)} className="text-sm text-primary hover:underline">
        {t("editor.back", { course: t("editor.title") })}
      </Link>
      {sync && state.content ? (
        <Editor plugin={plugin} view={view} sync={sync} state={state} lesson={state.content} sentences={sentences} sentencesError={sentencesError} />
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
  lesson,
  sentences,
  sentencesError,
}: {
  plugin: string;
  /** Null when the server cannot be reached and only this browser's copy of the lesson is there. */
  view: CourseEditorView | null;
  sync: DraftSync<LessonContent>;
  state: DraftState<LessonContent>;
  lesson: LessonContent;
  sentences: EditorSentencesResponse | null;
  sentencesError: string;
}) {
  const { t, i18n } = useTranslation();
  const languages = useMemo(() => view?.fields.textLanguages ?? Object.keys({ ...lesson.text, ...lesson.title }), [view, lesson]);
  const { did } = useSession();
  const area = useRef<HTMLTextAreaElement>(null);
  const { back, leave } = useEditorPlace(placeKey(did!, plugin, lesson.id), area);
  const [chosen, setChosen] = useState(() => back?.language ?? pickLanguage(lesson.text, i18n.language, languages));
  const language = languages.includes(chosen) ? chosen : (languages[0] ?? "en");
  const markdown = lesson.text[language] ?? "";
  const shown = useDeferredValue(markdown);
  const text = useCourseText(shown, plugin);
  const marks = useMemo(() => timecodesOf(text), [text]);
  const { media } = lesson;
  /** Every sentence this page has had in the lesson: one taken out is not to be ticked, publishing will remove it. */
  const seen = useRef(new Set<string>());
  const written = useMemo(() => new Set((lesson.sentences ?? []).reduce((all, s) => all.add(s.id), seen.current)), [lesson.sentences]);
  /** What a test of a recording, which takes a while, must not undo. */
  const latest = useRef(lesson);
  latest.current = lesson;
  const marked = useRef(media?.url);
  /** Sentences marked on a file that another one replaced since: only these are to be heard again. */
  const [shifted, setShifted] = useState<ReadonlySet<string>>(new Set());
  const stopped = useRef<() => void>(() => undefined);

  const player = useRef<LessonPlayerHandle>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [reachable, setReachable] = useState(true);
  const [pane, setPane] = useState<"write" | "preview">(back?.pane ?? "write");
  const [said, setSaid] = useState<{ text: string; problem: boolean } | null>(null);

  const change = (part: Partial<LessonContent>) => sync.change({ ...lesson, ...part });

  const place = view ? view.fields.lessons.indexOf(lesson.id) : -1;
  const [previous, next] = place < 0 ? [] : [view!.fields.lessons[place - 1], view!.fields.lessons[place + 1]];
  const title = pickText(lesson.title, i18n.language, languages) || t("editor.noTitle", { id: lesson.id });
  usePageTitle(t("editor.docTitle", { course: title }));

  /** The course's own rules, on what is written now: dead links, moments after the end… */
  const issues = useMemo(() => {
    if (!view) return [];
    const corpora = new Map((sentences?.corpora ?? []).map((c) => [c.key, new Set(c.sentences.map((s) => s.address))]));
    const { practice, ...rest } = lesson;
    const course = {
      plugin,
      version: view.published?.version ?? "1.0.0",
      teaches: view.fields.teaches,
      textLanguages: [],
      lessons: view.lessons.map((l) =>
        l.id === lesson.id
          ? { ...rest, ...(practice && corpora.has(practice.corpus) ? { practice } : {}) }
          : { id: l.id, title: l.title, text: {}, ...(l.duration ? { media: { kind: "file" as const, url: "", type: "", duration: l.duration } } : {}) },
      ),
    };
    return courseContentIssues(course, [{ lesson: lesson.id, language, ...text }], corpora);
  }, [view, sentences, lesson, plugin, language, text]);

  /** Writes through the browser's own editing, so that undo takes it back. */
  const write = (from: number, to: number, insert: string) => {
    const el = area.current!;
    el.focus();
    el.setSelectionRange(from, to);
    if (!document.execCommand("insertText", false, insert)) {
      el.setRangeText(insert, from, to, "end");
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  };
  const setMoment = () => {
    const el = area.current;
    if (!el || !player.current || !media) return;
    const second = roundSecond(player.current.now(), media.duration);
    const edit = setTimecode(el.value, el.selectionStart, el.selectionEnd, second);
    if (typeof edit === "string") {
      el.focus();
      return setSaid({ text: t(`editor.timeProblem.${edit}`), problem: true });
    }
    write(edit.from, edit.to, edit.insert);
    setSaid({ text: t("editor.timeSet", { time: `${formatTimecode(second)} (#${second})` }), problem: false });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || !media) return;
    e.preventDefault();
    if (e.shiftKey) player.current?.toggle();
    else setMoment();
  };

  const paneButton = (which: "write" | "preview") => (
    <button
      type="button"
      aria-pressed={pane === which}
      onClick={() => setPane(which)}
      className={`flex-1 rounded-lg border px-3 py-2 text-sm ${pane === which ? "border-primary bg-primary/10 font-medium text-primary" : "text-content-muted"}`}
    >
      {t(`editor.${which}`)}
    </button>
  );

  return (
    <div className="mt-4 space-y-6">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-content-muted">
          {place >= 0 && <span>{t("editor.lessonTitle", { n: place + 1, total: view!.fields.lessons.length })}</span>}
          {previous && <Link href={editPath(plugin, previous)} className="text-primary hover:underline">{t("editor.previous")}</Link>}
          {next && <Link href={editPath(plugin, next)} className="text-primary hover:underline">{t("editor.next")}</Link>}
          {view?.published && <Link href={lessonPath(plugin, lesson.id)} className="text-primary hover:underline">{t("editor.seePublished")}</Link>}
        </div>
        <h1 className="text-3xl font-semibold tracking-tight text-content" lang={language}>
          {title}
        </h1>
        <p>
          <Link href={previewPath(plugin, "lesson", lesson.id)} onFollow={() => leave(language, pane)} className={`${SECONDARY} inline-block`}>
            {t("preview.open")}
          </Link>
        </p>
      </header>

      <LanguageTabs languages={languages} value={language} onChange={setChosen} />
      <Field label={t("editor.titleField")}>
        {(id) => (
          <input
            id={id}
            lang={language}
            value={lesson.title[language] ?? ""}
            maxLength={COURSE_LIMITS.title}
            onChange={(e) => change({ title: withText(lesson.title, language, e.target.value) })}
            className={FIELD}
          />
        )}
      </Field>

      <section>
        <h2 className="mb-2 text-xl font-semibold text-content">{t("editor.recording")}</h2>
        <RecordingField
          media={media}
          onChange={(m) => {
            const { media: _before, ...rest } = latest.current;
            void _before;
            if (m && marked.current && m.url !== marked.current) setShifted(new Set(latest.current.sentences?.map((s) => s.id)));
            if (m) marked.current = m.url;
            sync.change(m ? { ...rest, media: m } : rest);
          }}
        />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-xl font-semibold text-content">{t("editor.text")}</h2>
          <p className="mt-1 text-sm text-content-muted">
            {t("editor.textNote")}{" "}
            <a href={docsPath("building-a-course")} target="_blank" rel="noreferrer" className="text-primary hover:underline">
              {t("editor.textDocs")}
            </a>
          </p>
        </div>
        {media && (
          <LessonPlayer
            key={media.url}
            ref={player}
            media={media}
            start={0}
            heard={null}
            listened={false}
            marks={marks}
            onProgress={(second) => setCurrent(marks.filter((m) => m <= second + 0.05).pop() ?? null)}
            onStop={() => stopped.current()}
            onReachable={setReachable}
          />
        )}
        {media && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={setMoment} className={SECONDARY}>
              {t("editor.setTime")}
            </button>
            <p role="status" className={`text-sm ${said?.problem ? "text-warning" : "text-content"}`}>
              {said?.text}
            </p>
            <p className="basis-full text-xs text-content-muted">{t("editor.setTimeNote", { key: KEY, playKey: PLAY_KEY })}</p>
          </div>
        )}
        <div className="flex gap-2 lg:hidden">
          {paneButton("write")}
          {paneButton("preview")}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <textarea
            ref={area}
            aria-label={t("editor.text")}
            lang={language}
            dir="auto"
            value={markdown}
            maxLength={COURSE_LIMITS.text}
            spellCheck
            onChange={(e) => {
              setSaid(null);
              change({ text: withText(lesson.text, language, e.target.value) });
            }}
            onKeyDown={onKeyDown}
            className={`${FIELD} ${pane === "write" ? "" : "hidden"} h-[65vh] resize-y font-mono text-sm leading-relaxed lg:block`}
          />
          <div tabIndex={0} role="region" aria-label={t("editor.preview")} className={`${pane === "preview" ? "" : "hidden"} h-[65vh] overflow-y-auto rounded-2xl border bg-surface p-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary lg:block`}>
            {shown.trim() ? (
              <LessonText
                html={text.html}
                language={language}
                current={current}
                onSecond={media && reachable ? (second) => player.current?.goTo(second, true) : null}
                onLesson={(l) => navigateTo(editPath(plugin, l))}
              />
            ) : (
              <p className="text-content-muted">{t("editor.previewEmpty")}</p>
            )}
          </div>
        </div>
        {view && (media || lesson.sentences) && (
          <RecordingSentences
            sentences={lesson.sentences ?? []}
            teaches={view.fields.teaches}
            languages={languages}
            media={media}
            player={player}
            stopped={stopped}
            links={text.links}
            corpora={sentences?.corpora ?? []}
            replaced={!!lesson.sentences?.some((s) => shifted.has(s.id))}
            own={written}
            onChange={(all) => {
              const { sentences: _before, ...rest } = lesson;
              void _before;
              sync.change(all.length ? { ...rest, sentences: all } : rest);
            }}
          />
        )}
        {issues.length > 0 && (
          <section className="rounded-2xl border border-warning bg-surface p-4">
            <h3 className="font-medium text-content">{t("editor.issues")}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-content">
              {issues.map((i, n) => (
                <li key={n}>{issueText(i)}</li>
              ))}
            </ul>
          </section>
        )}
        <RemovedList removed={text.removed} />
      </section>

      <PracticePicker
        sentences={sentences}
        error={sentencesError}
        practice={lesson.practice}
        others={view?.lessons.filter((l) => l.id !== lesson.id) ?? []}
        own={written}
        onChange={(p) => {
          const { practice: _before, ...rest } = lesson;
          void _before;
          sync.change(p ? { ...rest, practice: p } : rest);
        }}
      />
      <SaveBar sync={sync} state={state} describe={(l) => [...languages.flatMap((x) => [l.title[x], l.text[x]]), l.media?.url, l.practice?.addresses.join(", "), ...(l.sentences ?? []).map((s) => [`${s.start}–${s.end} s`, s.text, ...Object.values(s.translations ?? {})].join(" · "))].filter(Boolean).join("\n\n")} />
    </div>
  );
}
