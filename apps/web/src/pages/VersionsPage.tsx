import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CourseVersion, CourseVersionsResponse } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { Confirm, NotOpened, SECONDARY } from "../components/editor/parts";
import { Link } from "../components/Link";
import { errorText } from "../lib/data-texts";
import type { DraftState } from "../lib/draft-sync";
import { fetchVersions, restoreVersion } from "../lib/editor-client";
import { HttpError } from "../lib/http-error";
import { usePageTitle } from "../lib/page-title";
import { editPath, previewPath } from "../lib/routes";

/** Lessons named one by one in a line; a course has up to 1,000. */
const NAMED = 12;

/** Every publication of a course, for its owner: to look at, and to bring back as the draft. */
export function VersionsPage({ plugin }: { plugin: string }) {
  const { t, i18n } = useTranslation();
  const { agent } = useSession();
  const [view, setView] = useState<CourseVersionsResponse | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [back, setBack] = useState<{ version: string; changed: boolean } | null>(null);
  const said = useRef<HTMLDivElement>(null);
  usePageTitle(t("versions.title"));

  const load = useCallback(async () => {
    if (!agent) return;
    setFailure(null);
    try {
      setView(await fetchVersions(agent, plugin));
    } catch (err) {
      setView(null);
      setFailure(err as Error);
    }
  }, [agent, plugin]);
  useEffect(() => void load(), [load]);
  // The button that was pressed is gone.
  useEffect(() => {
    if (back || error) said.current?.focus();
  }, [back, error]);

  const restore = async (v: CourseVersion) => {
    if (!agent || !view || busy) return;
    setBusy(true);
    setBack(null);
    setError("");
    try {
      const { changed } = await restoreVersion(agent, plugin, v.revision, view.tag);
      setBack({ version: nameOf(v), changed });
    } catch (err) {
      setError(t("versions.error", { message: errorText(err) }));
    }
    // After a refusal too: the draft may be another one now, and the question with it.
    await load();
    setBusy(false);
  };

  /** Files sent again under the same number make several versions of one name. */
  const nameOf = (v: CourseVersion) => (view!.versions.filter((x) => x.version === v.version).length > 1 ? t("versions.numbered", { version: v.version, n: v.revision }) : v.version);
  const lessons = (ids: string[]) => (ids.length > NAMED ? t("versions.andMore", { lessons: ids.slice(0, NAMED).join(", "), n: ids.length - NAMED }) : ids.join(", "));
  const changes = ({ changes: c }: CourseVersion): string[] => {
    if (!c) return [t("versions.first")];
    const lines = [
      ...(c.added.length ? [t("versions.added", { lessons: lessons(c.added) })] : []),
      ...(c.removed.length ? [t("versions.removed", { lessons: lessons(c.removed) })] : []),
      ...(c.changed.length ? [t("versions.changed", { lessons: lessons(c.changed) })] : []),
      ...(c.moved ? [t("versions.moved")] : []),
      ...(c.fields.length ? [t("versions.course", { fields: c.fields.map((f) => t(`versions.fields.${f}`)).join(", ") })] : []),
    ];
    return lines.length ? lines : [t("versions.same")];
  };

  const state: DraftState<never> = {
    status: failure ? "failed" : "loading", content: null, other: null, message: "", error: failure, code: failure instanceof HttpError ? failure.status : 0,
  };
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <Link href={editPath(plugin)} className="text-sm text-primary hover:underline">
        {t("editor.back", { course: t("editor.title") })}
      </Link>
      {!view ? (
        <NotOpened state={state} onRetry={() => void load()} />
      ) : (
        <div className="mt-4 space-y-4">
          <h1 className="text-3xl font-semibold tracking-tight text-content">{t("versions.title")}</h1>
          <p className="text-content">{t("versions.intro")}</p>
          <p className="text-sm text-content-muted">{t("versions.recordings")}</p>
          <div ref={said} tabIndex={-1} className="outline-none">
            {error && (
              <p role="alert" className="text-danger">
                {error}
              </p>
            )}
            {back && (
              <div role="status" className="space-y-3 rounded-2xl border border-primary bg-surface p-4 text-content">
                <p>{t(back.changed ? "versions.done" : "versions.nothing", { version: back.version })}</p>
                {back.changed && (
                  <p className="flex flex-wrap gap-2">
                    <Link href={editPath(plugin)} className={SECONDARY}>
                      {t("preview.back")}
                    </Link>
                    <Link href={previewPath(plugin)} className={SECONDARY}>
                      {t("preview.open")}
                    </Link>
                  </p>
                )}
              </div>
            )}
          </div>
          {!view.versions.length && <p className="text-content">{t("versions.none")}</p>}
          <ol hidden={!view.versions.length} className="divide-y overflow-hidden rounded-2xl border bg-surface">
            {view.versions.map((v, i) => (
              <li key={v.revision} className="space-y-2 px-4 py-3">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="font-semibold text-content">{t("versions.version", { version: nameOf(v) })}</h2>
                  <span className="text-sm text-content-muted">{new Date(v.publishedAt).toLocaleString(i18n.language, { dateStyle: "long", timeStyle: "short" })}</span>
                  {i === 0 && <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">{t("versions.current")}</span>}
                </div>
                <ul className="text-sm text-content">
                  {changes(v).map((line) => (
                    <li key={line} className="break-words">
                      {line}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={previewPath(plugin, "course", null, null, v.revision)} className={SECONDARY}>
                    {t("versions.look", { version: nameOf(v) })}
                  </Link>
                  {i > 0 && (
                    <Confirm
                      label={t("versions.restore")}
                      name={t("versions.restoreLabel", { version: nameOf(v) })}
                      question={t(view.changed ? "versions.replace" : "versions.confirm", { version: nameOf(v) })}
                      onConfirm={() => void restore(v)}
                    />
                  )}
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </main>
  );
}
