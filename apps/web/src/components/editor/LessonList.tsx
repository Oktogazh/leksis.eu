import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { COURSE_LIMITS, LESSON_ID_RE, type CourseChapter, type EditorLessonSummary } from "@leksis/types";
import { dragOver, fromRows, step, toRows, type CourseOrder, type CourseRow } from "../../lib/chapters";
import { pickText, withText } from "../../lib/course-client";
import { editPath } from "../../lib/routes";
import { Link } from "../Link";
import { Confirm, Field, FIELD, QUIET, SECONDARY } from "./parts";

const ARROW = "rounded px-2.5 py-1.5 text-content-muted hover:text-content aria-disabled:opacity-30";
const BADGE = "shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary";

/** The number after the highest one ever used. */
const nextLessonId = (used: readonly string[]): string => String(used.reduce((max, l) => (/^\d{1,9}$/.test(l) ? Math.max(max, Number(l)) : max), 0) + 1);

/** The lessons in course order and the chapters over them: moved by dragging or with the arrows, added, removed. */
export function LessonList({
  plugin,
  order,
  chapters,
  language,
  languages,
  known,
  titleOf,
  removed,
  retired,
  onChange,
}: {
  plugin: string;
  order: readonly string[];
  chapters: readonly CourseChapter[];
  /** The one of `languages` being written. */
  language: string;
  languages: readonly string[];
  /** What the server says of each; a lesson just added is not there yet. */
  known: ReadonlyMap<string, EditorLessonSummary>;
  titleOf: (lesson: string) => string;
  /** Taken out since the last publication: added again, they are the same lessons. */
  removed: readonly string[];
  /** Deleted by an earlier publication: their names are not given again. */
  retired: readonly string[];
  onChange: (order: CourseOrder) => void;
}) {
  const { t, i18n } = useTranslation();
  const [dragged, setDragged] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [newId, setNewId] = useState<string | null>(null);

  const list = useRef<HTMLOListElement>(null);
  // The lesson a chapter was just added before: its title is written at once.
  const [begun, setBegun] = useState<string | null>(null);
  useEffect(() => {
    if (begun === null) return;
    list.current?.querySelector<HTMLElement>(`[data-chapter="${begun}"] input`)?.focus();
    setBegun(null);
  }, [begun]);

  const rows = toRows(order, chapters);
  const set = (next: readonly CourseRow[]) => onChange(fromRows(next));
  const nameOf = (r: CourseRow) => (r.kind === "lesson" ? titleOf(r.id) : pickText(r.title, i18n.language, languages) || t("editor.chapterUntitled"));
  const move = (next: CourseRow[] | null, row: CourseRow) => {
    if (!next) return;
    set(next);
    const at = next.indexOf(row);
    const n = next.slice(0, at + 1).filter((r) => r.kind === "lesson").length;
    if (row.kind === "lesson") return setSaid(t("editor.moved", { lesson: nameOf(row), n }));
    const first = next[at + 1];
    if (first) setSaid(t("editor.chapterMoved", { chapter: nameOf(row), lesson: nameOf(first) }));
  };
  const drag = (over: string) => {
    if (dragged === null || dragged === over) return;
    const next = dragOver(rows, dragged, over);
    set(next);
    setSaid(t("editor.moved", { lesson: titleOf(dragged), n: next.filter((r) => r.kind === "lesson").findIndex((r) => r.id === dragged) + 1 }));
  };
  const arrows = (row: CourseRow, i: number) => {
    const [up, down] = [step(rows, i, -1), step(rows, i, 1)];
    return (
      <span className="ml-auto flex shrink-0">
        <button type="button" aria-disabled={!up} aria-label={t("editor.up", { lesson: nameOf(row) })} onClick={() => move(up, row)} className={ARROW}>
          ↑
        </button>
        <button type="button" aria-disabled={!down} aria-label={t("editor.down", { lesson: nameOf(row) })} onClick={() => move(down, row)} className={ARROW}>
          ↓
        </button>
      </span>
    );
  };

  // The server's lists are read again after each save: until then, `known` has a lesson just taken out.
  const taken = [...removed, ...known.keys()].filter((l) => !order.includes(l));
  const suggested = nextLessonId([...order, ...taken, ...retired]);
  const id = newId ?? suggested;
  const problem = order.includes(id)
    ? t("editor.lessonIdTaken")
    : retired.includes(id)
      ? t("editor.lessonIdRetired")
      : LESSON_ID_RE.test(id)
        ? ""
        : t("editor.lessonIdInvalid");

  return (
    <section>
      <h2 className="text-xl font-semibold text-content">{t("editor.lessons")}</h2>
      <p className="mt-1 text-sm text-content-muted">{t("editor.lessonsNote")}</p>
      <p role="status" className="sr-only">
        {said}
      </p>
      <ol ref={list} className="mt-3 divide-y overflow-hidden rounded-2xl border bg-surface">
        {rows.map((row, i) => {
          if (row.kind === "chapter") {
            const first = (rows[i + 1] as Extract<CourseRow, { kind: "lesson" }>).id;
            const n = rows.slice(0, i).filter((r) => r.kind === "chapter").length;
            return (
              <li key={`chapter ${n}`} data-chapter={first} className="flex flex-wrap items-center gap-x-2 gap-y-1 bg-surface-muted px-3 py-2">
                <input
                  aria-label={t("editor.chapterTitle")}
                  lang={language}
                  value={row.title[language] ?? ""}
                  placeholder={nameOf(row)}
                  maxLength={COURSE_LIMITS.title}
                  onChange={(e) => set(rows.map((r) => (r === row ? { ...row, title: withText(row.title, language, e.target.value) } : r)))}
                  className={`${FIELD} min-w-0 flex-1 basis-40 font-semibold`}
                />
                {arrows(row, i)}
                <button type="button" aria-label={t("editor.chapterRemove", { chapter: nameOf(row) })} onClick={() => set(rows.filter((r) => r !== row))} className={QUIET}>
                  {t("editor.remove")}
                </button>
              </li>
            );
          }
          const l = row.id;
          const place = rows.slice(0, i + 1).filter((r) => r.kind === "lesson").length;
          const summary = known.get(l);
          const title = titleOf(l);
          return (
            <li
              key={l}
              onDragOver={(e) => {
                if (dragged === null) return;
                e.preventDefault();
                drag(l);
              }}
              onDrop={(e) => e.preventDefault()}
              className={`flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 ${dragged === l ? "bg-primary/10" : ""}`}
            >
              <span
                draggable
                aria-hidden
                title={t("editor.drag")}
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", l);
                  setDragged(l);
                }}
                onDragEnd={() => setDragged(null)}
                className="hidden cursor-grab select-none px-1 text-content-subtle sm:block"
              >
                ⠿
              </span>
              <span className="w-6 shrink-0 text-right font-mono text-xs text-content-muted">{place}</span>
              <Link href={editPath(plugin, l)} className="min-w-0 flex-1 basis-40 py-1 font-medium text-content hover:text-primary">
                {title}
              </Link>
              {summary?.changed !== false && <span className={BADGE}>{t("editor.changed")}</span>}
              {rows[i - 1]?.kind !== "chapter" && chapters.length < COURSE_LIMITS.chapters && (
                <button
                  type="button"
                  title={t("editor.chapterHere")}
                  aria-label={t("editor.chapterBefore", { lesson: title })}
                  onClick={() => {
                    set(rows.flatMap((r) => (r === row ? [{ kind: "chapter" as const, title: {} }, r] : [r])));
                    setBegun(l);
                  }}
                  className={QUIET}
                >
                  {t("editor.chapterAdd")}
                </button>
              )}
              {arrows(row, i)}
              <Confirm
                label={t("editor.remove")}
                name={t("editor.removeLabel", { lesson: title })}
                question={t("editor.removeConfirm")}
                onConfirm={() => set(rows.filter((r) => r !== row))}
              />
            </li>
          );
        })}
      </ol>
      <form
        className="mt-3 flex flex-wrap items-start gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (problem) return;
          set([...rows, { kind: "lesson", id }]);
          setNewId(null);
        }}
      >
        <Field label={t("editor.lessonId")} note={problem || t(taken.includes(id) ? "editor.lessonIdRemoved" : "editor.lessonIdNote")}>
          {(fieldId, noteId) => (
            <input
              id={fieldId}
              aria-describedby={noteId}
              aria-invalid={problem !== ""}
              value={id}
              maxLength={32}
              autoCapitalize="none"
              spellCheck={false}
              onChange={(e) => setNewId(e.target.value)}
              className={`${FIELD} max-w-48 font-mono`}
            />
          )}
        </Field>
        <button type="submit" disabled={problem !== ""} className={`${SECONDARY} sm:mt-6`}>
          {t("editor.addLesson")}
        </button>
      </form>
    </section>
  );
}
