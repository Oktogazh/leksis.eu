import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PluginSummary } from "@leksis/types";
import { fetchPlugins } from "../lib/learn-client";
import { useLanguageName } from "../lib/language-names";
import { navigateTo, pluginPath } from "../lib/routes";

export function pluginLanguages(p: PluginSummary): string[] {
  return [...new Set(p.corpora.flatMap((c) => c.languages))];
}

export function PluginBadges({ plugin }: { plugin: PluginSummary }) {
  const { t, i18n } = useTranslation();
  const pill = "rounded-full border px-2.5 py-0.5 text-xs";
  return (
    <div className="flex flex-wrap gap-1.5">
      {plugin.course && (
        <span className={`${pill} border-primary bg-primary font-medium text-primary-fg`}>{t("store.course", { count: plugin.course.lessons })}</span>
      )}
      {plugin.certified && <span className={`${pill} border-primary bg-primary/10 font-medium text-primary`}>{t("store.certified")}</span>}
      <span className={`${pill} text-content-muted`}>{plugin.visibility === "private" ? t("store.private") : t("store.public")}</span>
      <span className={`${pill} text-content-muted`}>
        {plugin.price === null ? t("store.free") : t("store.priceValue", { price: plugin.price.toLocaleString(i18n.language, { minimumFractionDigits: 2, maximumFractionDigits: 2 }) })}
      </span>
    </div>
  );
}

/** The corpus store (ADR-0022 §9): plugin cards with filters, like a plugin library. */
export function StorePage() {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const [plugins, setPlugins] = useState<PluginSummary[] | null>(null);
  const [error, setError] = useState("");
  const [language, setLanguage] = useState("");
  const [visibility, setVisibility] = useState("");
  const [price, setPrice] = useState("");
  const [certifiedOnly, setCertifiedOnly] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    fetchPlugins()
      .then((r) => setPlugins(r.plugins))
      .catch((err: Error) => setError(err.message));
  }, []);

  const allLanguages = useMemo(
    () => [...new Set((plugins ?? []).flatMap(pluginLanguages))].sort((a, b) => name(a).localeCompare(name(b))),
    [plugins, name],
  );

  const shown = (plugins ?? []).filter((p) => {
    if (language && !pluginLanguages(p).includes(language)) return false;
    if (visibility && p.visibility !== visibility) return false;
    if (price === "free" && p.price !== null) return false;
    if (price === "paid" && p.price === null) return false;
    if (certifiedOnly && !p.certified) return false;
    const q = search.trim().toLowerCase();
    if (q && !`${p.title} ${p.summary} ${p.corpora.map((c) => `${c.title} ${c.summary}`).join(" ")}`.toLowerCase().includes(q)) return false;
    return true;
  })
    // Courses first: what someone who comes to learn is looking for.
    .sort((a, b) => Number(!!b.course) - Number(!!a.course));

  const field = "flex flex-col gap-1 text-xs text-content-muted";
  const control = "rounded-lg border bg-surface px-2 py-1.5 text-sm text-content";

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("store.title")}</h1>
      <p className="mt-1 max-w-3xl text-sm text-content-muted">{t("store.lede")}</p>

      <div className="mt-5 flex flex-wrap items-end gap-3 rounded-2xl border bg-surface p-4">
        <label className={field}>
          {t("store.language")}
          <select value={language} onChange={(e) => setLanguage(e.target.value)} className={control}>
            <option value="">{t("store.allLanguages")}</option>
            {allLanguages.map((l) => (
              <option key={l} value={l}>
                {name(l)} · {l}
              </option>
            ))}
          </select>
        </label>
        <label className={field}>
          {t("store.visibility")}
          <select value={visibility} onChange={(e) => setVisibility(e.target.value)} className={control}>
            <option value="">{t("store.anyVisibility")}</option>
            <option value="public">{t("store.public")}</option>
            <option value="private">{t("store.private")}</option>
          </select>
        </label>
        <label className={field}>
          {t("store.price")}
          <select value={price} onChange={(e) => setPrice(e.target.value)} className={control}>
            <option value="">{t("store.anyPrice")}</option>
            <option value="free">{t("store.free")}</option>
            <option value="paid">{t("store.paid")}</option>
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-content">
          <input type="checkbox" checked={certifiedOnly} onChange={(e) => setCertifiedOnly(e.target.checked)} className="h-4 w-4" />
          {t("store.certifiedOnly")}
        </label>
        <label className={`${field} min-w-[12rem] flex-1`}>
          {t("store.search")}
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("store.searchPlaceholder")} className={control} />
        </label>
      </div>

      {error && <p className="mt-4 text-danger">{t("store.loadError", { message: error })}</p>}
      {plugins === null && !error && <p className="mt-4 text-content-muted">{t("common.loading")}</p>}
      {plugins !== null && shown.length === 0 && <p className="mt-4 text-content-muted">{t("store.empty")}</p>}

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => {
          const langs = pluginLanguages(p);
          const addresses = p.corpora.reduce((a, c) => a + c.addresses, 0);
          return (
            <a
              key={p.key}
              href={pluginPath(p.key)}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(pluginPath(p.key));
              }}
              className="flex flex-col gap-3 rounded-2xl border bg-surface p-4 hover:border-primary"
            >
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-lg font-semibold text-primary-fg" aria-hidden>
                  {p.title.slice(0, 1)}
                </span>
                <h2 className="text-lg font-semibold text-content">{p.title}</h2>
              </div>
              <p className="flex-1 text-sm text-content-muted">{p.summary}</p>
              <p className="text-xs text-content-subtle">
                {t("store.stats", { languages: langs.length.toLocaleString(i18n.language), addresses: addresses.toLocaleString(i18n.language) })}
              </p>
              <PluginBadges plugin={p} />
            </a>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-content-subtle">{t("store.priceNote")}</p>
    </main>
  );
}
