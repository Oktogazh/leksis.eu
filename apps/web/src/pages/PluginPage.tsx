import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, type PluginSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { BackLink } from "../components/BackLink";
import { CourseSection } from "../components/CourseSection";
import { DifficultiesText, LevelsText } from "../components/CorpusLevels";
import { Link } from "../components/Link";
import { Maintainers, PluginPeople } from "../components/PluginPeople";
import { ShareButton } from "../components/ShareButton";
import { dataText, errorText } from "../lib/data-texts";
import { fetchPlugin, HttpError, localState, playedLanguages } from "../lib/learn-client";
import { useLanguageName } from "../lib/language-names";
import { corpusPath, playPluginPath, pluginPath, storePath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";
import { languageToPlay, pluginLanguages } from "../lib/play-screen";
import { PluginBadges } from "./StorePage";

/** A plugin: its course if it has one, its corpora, and their licences. */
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
  // Play stays within this plugin (ADR-0045). The app's own texts are never played.
  const { study, me } = localState();
  const playable = !!plugin && plugin.visibility !== "private" && plugin.corpora.some((c) => c.key !== INTERFACE_CORPUS);
  const playLanguage = playable ? languageToPlay(plugin, study, me ? playedLanguages(me).map((x) => x.language) : []) : null;
  const play = (label: string) => playLanguage && (
    <Link href={playPluginPath(playLanguage, pluginKey)} className="inline-block rounded-lg border px-4 py-2 text-content hover:border-primary">
      {label}
    </Link>
  );

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <BackLink href={storePath()} to={t("nav.store")} />
      {error && <p className="text-danger">{error}</p>}
      {!plugin && !error && <p className="text-content-muted">{t("common.loading")}</p>}
      {plugin && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
          <div className="space-y-4">
            <div>
              <h1 className="text-3xl font-semibold tracking-tight text-content">{dataText(plugin.title)}</h1>
              <p className="mt-1 text-sm text-content-muted"><PluginPeople plugin={plugin} link /></p>
            </div>
            <p className="text-content">{dataText(plugin.summary)}</p>
            <PluginBadges plugin={plugin} />
            {/* Nobody else can open a private one. */}
            {plugin.visibility !== "private" && <p><ShareButton title={dataText(plugin.title)} path={pluginPath(plugin.key)} /></p>}
            {/* A course has its own way in, below; its "Practise finished lessons" draws from fewer sentences. */}
            {plugin.course && playLanguage && <p>{play(t("store.playAll"))}</p>}
            {!plugin.course && (
              <div className="flex flex-wrap gap-2">
                {plugin.corpora[0] && plugin.visibility !== "private" && (
                  <Link href={corpusPath(plugin.corpora[0].key)} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                    {t("store.translate")}
                  </Link>
                )}
                {play(t("store.play"))}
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
                        <th className="px-4 py-2">{t("corpusLevels.levels")}</th>
                        <th className="px-4 py-2">{t("corpusLevels.difficulties")}</th>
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
                          <td className="px-4 py-2"><LevelsText corpus={c} /></td>
                          <td className="px-4 py-2"><DifficultiesText corpus={c} /></td>
                          <td className="px-4 py-2 font-mono">{c.version}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            {did !== null && did === plugin.ownerDID && <Maintainers plugin={plugin} onChanged={(maintainers) => setPlugin({ ...plugin, maintainers })} />}
          </div>
          <aside className="space-y-4">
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
