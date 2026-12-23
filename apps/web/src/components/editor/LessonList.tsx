import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LESSON_ID_RE, type EditorLessonSummary } from "@leksis/types";
import { editPath } from "../../lib/routes";
import { Link } from "../Link";
import { Confirm, Field, FIELD, SECONDARY } from "./parts";

const BADGE = "shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary";

/** The number after the highest one ever used. */
const nextLessonId = (used: readonly string[]): string => String(used.reduce((max, l) => (/^\d{1,9}$/.test(l) ? Math.max(max, Number(l)) : max), 0) + 1);

/** The lessons in course order: moved by dragging or with the arrows, added, removed. */
export function LessonList({
  plugin,
  order,
  known,
  titleOf,
  removed,
  retired,
  onChange,
}: {
  plugin: string;
  order: readonly string[];
  /** What the server says of each; a lesson just added is not there yet. */
  known: ReadonlyMap<string, EditorLessonSummary>;
  titleOf: (lesson: string) => string;
  /** Taken out since the last publication: added again, they are the same lessons. */
  removed: readonly string[];
  /** Deleted by an earlier publication: their names are not given again. */
  retired: readonly string[];
  onChange: (order: string[]) => void;
}) {
  const { t } = useTranslation();
  const [dragged, setDragged] = useState<string | null>(null);
  const [said, setSaid] = useState("");
  const [newId, setNewId] = useState<string | null>(null);

  const move = (id: string, to: number) => {
    if (to < 0 || to >= order.length || order[to] === id) return;
    const next = order.filter((l) => l !== id);
    next.splice(to, 0, id);
    onChange(next);
    setSaid(t("editor.moved", { lesson: titleOf(id), n: to + 1 }));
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
      <ol className="mt-3 divide-y overflow-hidden rounded-2xl border bg-surface">
        {order.map((l, i) => {
          const summary = known.get(l);
          const title = titleOf(l);
          return (
            <li
              key={l}
              onDragOver={(e) => {
                if (dragged === null) return;
                e.preventDefault();
                if (dragged !== l) move(dragged, i);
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
              <span className="w-6 shrink-0 text-right font-mono text-xs text-content-muted">{i + 1}</span>
              <Link href={editPath(plugin, l)} className="min-w-0 flex-1 basis-40 py-1 font-medium text-content hover:text-primary">
                {title}
              </Link>
              {summary?.changed !== false && <span className={BADGE}>{t("editor.changed")}</span>}
              <span className="ml-auto flex shrink-0">
                <button type="button" aria-disabled={i === 0} aria-label={t("editor.up", { lesson: title })} onClick={() => move(l, i - 1)} className="rounded px-2.5 py-1.5 text-content-muted hover:text-content aria-disabled:opacity-30">
                  ↑
                </button>
                <button type="button" aria-disabled={i === order.length - 1} aria-label={t("editor.down", { lesson: title })} onClick={() => move(l, i + 1)} className="rounded px-2.5 py-1.5 text-content-muted hover:text-content aria-disabled:opacity-30">
                  ↓
                </button>
              </span>
              <Confirm
                label={t("editor.remove")}
                name={t("editor.removeLabel", { lesson: title })}
                question={t("editor.removeConfirm")}
                onConfirm={() => onChange(order.filter((x) => x !== l))}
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
          onChange([...order, id]);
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
