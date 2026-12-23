import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Agent } from "@atproto/api";
import type { CourseCheckResponse, CourseIssue } from "@leksis/types";
import { settled, unsaved } from "../../lib/draft-sync";
import { checkWorkingCopy, fieldsKey, lessonKey, publishWorkingCopy } from "../../lib/editor-client";
import { useLanguageName } from "../../lib/language-names";
import { HttpError } from "../../lib/http-error";
import { editPath } from "../../lib/routes";
import { Link } from "../Link";
import { CARD, PRIMARY, RemovedItem, SECONDARY } from "./parts";

/** The whole course judged as publishing will judge it, then published if nothing stops it. */
export function PublishPanel({
  agent,
  did,
  plugin,
  lessons,
  titleOf,
  save,
  onPublished,
  onClose,
}: {
  agent: Agent;
  did: string;
  plugin: string;
  /** Ids, in course order: messages name lessons by them, or by their place. */
  lessons: readonly string[];
  titleOf: (lesson: string) => string;
  /** Save what this page holds; false when it cannot be. */
  save: () => Promise<boolean>;
  onPublished: (version: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [check, setCheck] = useState<CourseCheckResponse | null>(null);
  const [left, setLeft] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<"checking" | "publishing" | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const saving = useRef(save);
  saving.current = save;

  const run = useCallback(async () => {
    setBusy("checking");
    setError("");
    setCheck(null);
    try {
      const saved = await saving.current();
      await settled();
      setLeft([...(saved ? [] : [""]), ...lessons.filter((l) => unsaved([lessonKey(did, plugin, l)]).length)]);
      setCheck(await checkWorkingCopy(agent, plugin));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }, [agent, did, plugin, lessons]);

  // Checked when it opens; again only when asked, so that a text is not judged while it is typed.
  const first = useRef(run);
  useEffect(() => {
    heading.current?.focus();
    void first.current();
  }, []);

  const publish = async () => {
    if (!check) return;
    setBusy("publishing");
    setError("");
    try {
      onPublished((await publishWorkingCopy(agent, plugin, check.tag)).version);
    } catch (err) {
      setCheck(null);
      setError(err instanceof HttpError || err instanceof Error ? err.message : String(err));
      setBusy(null);
    }
  };

  const errors = check?.issues.filter((i) => i.severity === "error") ?? [];
  const warnings = check?.issues.filter((i) => i.severity === "warning") ?? [];
  const lessonOf = (at: string): string | null => {
    const byPlace = /^lessons\[(\d+)\]/.exec(at);
    const id = byPlace ? lessons[Number(byPlace[1])] : /^lesson ([a-z0-9-]+)/.exec(at)?.[1];
    return id && lessons.includes(id) ? id : null;
  };
  const issue = (i: CourseIssue, n: number) => {
    const lesson = lessonOf(i.at);
    return (
      <li key={n} className="text-sm text-content">
        {lesson ? (
          <Link href={editPath(plugin, lesson)} className="text-primary hover:underline">
            {titleOf(lesson)}
          </Link>
        ) : (
          <span className="font-mono text-xs">{i.at}</span>
        )}
        {" · "}
        {lesson && i.at.startsWith("lessons[") && <span className="font-mono text-xs">{i.at.replace(/^lessons\[\d+\]\.?/, "")} </span>}
        {i.message}
      </li>
    );
  };
  const blocked = left.length > 0 || errors.length > 0 || !check?.changed;

  return (
    <section className={`${CARD} border-primary`} aria-busy={busy !== null}>
      <h2 ref={heading} tabIndex={-1} className="text-lg font-semibold text-content outline-none">
        {t("editor.check.title")}
      </h2>
      <div aria-live="polite" className="mt-2 space-y-4">
        {busy === "checking" && <p className="text-content-muted">{t("editor.checking")}</p>}
        {error && <p className="text-danger">{t("editor.check.error", { message: error })}</p>}
        {check && left.length > 0 && (
          <div className="text-sm text-warning">
            <p>{t("editor.check.unsaved")}</p>
            <ul className="list-disc pl-5">
              {left.map((l) => (
                <li key={l || fieldsKey(did, plugin)}>{l ? <Link href={editPath(plugin, l)} className="underline">{titleOf(l)}</Link> : t("editor.course")}</li>
              ))}
            </ul>
          </div>
        )}
        {check && errors.length > 0 && (
          <div>
            <h3 className="font-medium text-danger">{t("editor.check.errors")}</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5">{errors.map(issue)}</ul>
          </div>
        )}
        {check && warnings.length > 0 && (
          <div>
            <h3 className="font-medium text-content">{t("editor.check.warnings")}</h3>
            <ul className="mt-1 max-h-60 list-disc space-y-1 overflow-y-auto pl-5">{warnings.map(issue)}</ul>
          </div>
        )}
        {check && check.withdrawn.length > 0 && (
          <p className="text-sm text-warning">
            {t("editor.check.withdrawn", { lessons: check.withdrawn.join(", ") })}
          </p>
        )}
        {check && check.removed.length > 0 && (
          <div>
            <h3 className="font-medium text-content">{t("editor.check.removed")}</h3>
            <ul className="mt-1 max-h-60 space-y-1 overflow-y-auto">
              {check.removed.flatMap((r, i) =>
                r.items.map((item, j) => (
                  <li key={`${i}.${j}`} className="text-sm">
                    <span className="text-content-muted">{r.lesson === null ? t("editor.description") : titleOf(r.lesson)} ({name(r.language)}) · </span>
                    <RemovedItem item={item} />
                  </li>
                )),
              )}
            </ul>
          </div>
        )}
        {check && !check.changed && <p className="text-content">{t("editor.check.nothing")}</p>}
        {check && check.changed && errors.length === 0 && left.length === 0 && <p className="text-content">✓ {t("editor.check.ready")}</p>}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {check && !blocked && (
          <button type="button" disabled={busy !== null} onClick={() => void publish()} className={PRIMARY}>
            {t(busy === "publishing" ? "editor.check.publishing" : "editor.check.publish")}
          </button>
        )}
        <button type="button" disabled={busy !== null} onClick={() => void run()} className={SECONDARY}>
          {t("editor.check.again")}
        </button>
        <button type="button" disabled={busy === "publishing"} onClick={onClose} className={SECONDARY}>
          {t("editor.check.close")}
        </button>
        {check && !blocked && <p className="text-xs text-content-muted">{t("editor.check.publishNote")}</p>}
      </div>
    </section>
  );
}
