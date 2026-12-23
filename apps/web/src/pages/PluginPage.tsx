import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, type PluginSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { CourseSection } from "../components/CourseSection";
import { Link } from "../components/Link";
import { dataText, errorText } from "../lib/data-texts";
import { fetchPlugin, HttpError } from "../lib/learn-client";
import { useLanguageName } from "../lib/language-names";
import { corpusPath, playPath, storePath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";
import { PluginBadges, pluginLanguages } from "./StorePage";

/** A plugin: its course if it has one, its corpora, certification and licence if any. */
export function PluginPage({ pluginKey }: { pluginKey: string }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  const [plugin, setPlugin] = useState<PluginSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setPlugin(null);
    setError("");
    fetchPlugin(pluginKey)
      .then(setPlugin)
      .catch((err: Error) => setError(err instanceof HttpError && err.status === 404 ? t("store.notFound") : errorText(err)));
  }, [pluginKey, t]);

  usePageTitle(plugin && dataText(plugin.title), t("nav.store"));
  const n = (x: number) => x.toLocaleString(i18n.language);
  const langs = plugin ? pluginLanguages(plugin) : [];
  const licences = [...new Set((plugin?.corpora ?? []).flatMap((c) => c.licence ?? []))];
  // Normal play draws from every certified corpus and is not selectable by plugin (ADR-0022 §9).
  // "Play" opens the home page; a small learning corpus (a few languages) opens it in its own language.
  const first = plugin?.corpora.length === 1 ? plugin.corpora[0]! : null;
  const playLanguage = first && first.languages.length <= 3 ? first.sourceLanguage : null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <Link href={storePath()} className="text-sm text-primary hover:underline">
        {t("store.back")}
      </Link>
      {error && <p className="mt-4 text-danger">{error}</p>}
      {!plugin && !error && <p className="mt-4 text-content-muted">{t("common.loading")}</p>}
      {plugin && (
        <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-xl font-semibold text-primary-fg" aria-hidden>
                {dataText(plugin.title).slice(0, 1)}
              </span>
              <div>
                <h1 className="text-3xl font-semibold tracking-tight text-content">{dataText(plugin.title)}</h1>
                <p className="text-xs text-content-subtle">{plugin.ownerDID}</p>
              </div>
            </div>
            <p className="text-content">{dataText(plugin.summary)}</p>
            <PluginBadges plugin={plugin} />
            {/* A course has its own way in. */}
            {!plugin.course && (
              <div className="flex flex-wrap gap-2">
                {plugin.corpora[0] && plugin.visibility !== "private" && (
                  <Link href={corpusPath(plugin.corpora[0].key)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                    {t("store.translate")}
                  </Link>
                )}
                {/* The app's own texts are never played. */}
                {first?.key !== INTERFACE_CORPUS && (
                  <Link href={playPath(playLanguage)} className="rounded-lg border px-4 py-2 text-content hover:border-primary">
                    {t("store.play")}
                  </Link>
                )}
              </div>
            )}

            {plugin.course && (
              <div className="pt-4">
                <CourseSection plugin={plugin.key} isPrivate={plugin.visibility === "private"} isOwner={did !== null && did === plugin.ownerDID} />
              </div>
            )}

            {plugin.corpora.length > 0 && (
              <>
                <h2 className="pt-4 text-xl font-semibold text-content">{t("store.corpora")}</h2>
                <div className="overflow-x-auto rounded-2xl border bg-surface">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-content-muted">
                      <tr>
                        <th className="px-4 py-2">{t("store.corpus")}</th>
                        <th className="px-4 py-2">{t("store.addresses")}</th>
                        <th className="px-4 py-2">{t("store.languages")}</th>
                        <th className="px-4 py-2">{t("store.sourceLanguage")}</th>
                        <th className="px-4 py-2">{t("store.version")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {plugin.corpora.map((c) => (
                        <tr key={c.key} className="border-t">
                          <td className="px-4 py-2">
                            {plugin.visibility === "private" ? dataText(c.title) : <Link href={corpusPath(c.key)} className="text-primary hover:underline">{dataText(c.title)}</Link>}
                          </td>
                          <td className="px-4 py-2 font-mono">{n(c.addresses)}</td>
                          <td className="px-4 py-2 font-mono">{n(c.languages.length)}</td>
                          <td className="px-4 py-2">{name(c.sourceLanguage)} · {c.sourceLanguage}</td>
                          <td className="px-4 py-2 font-mono">{c.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
          <aside className="space-y-4">
            <div className="rounded-2xl border bg-surface p-4">
              <h2 className="text-sm font-semibold text-content">{t("store.certifiedTitle")}</h2>
              <p className="mt-1 text-xs text-content-muted">{plugin.certified ? t("store.certifiedNote") : t("store.uncertifiedNote")}</p>
            </div>
            {licences.length > 0 && (
              <div className="rounded-2xl border bg-surface p-4">
                <h2 className="text-sm font-semibold text-content">{t("store.licence")}</h2>
                <p className="mt-1 text-xs text-content-muted">{licences.join(", ")}</p>
              </div>
            )}
            <div className="rounded-2xl border bg-surface p-4">
              <h2 className="text-sm font-semibold text-content">{t("store.languages")}</h2>
              <p className="mt-1 text-xs text-content-muted">
                {langs.slice(0, 30).map((l, i) => (
                  <span key={l}>
                    {i > 0 && ", "}
                    <bdi>{name(l)}</bdi>
                  </span>
                ))}
                {langs.length > 30 ? ` … (${n(langs.length)})` : ""}
              </p>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
