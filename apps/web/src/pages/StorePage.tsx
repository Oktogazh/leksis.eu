import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, type OwnCoursesResponse, type PluginSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { Link } from "../components/Link";
import { knownInterfaceLanguages, subscribeInterface } from "../i18n";
import { courseState, courseTitle, pickLanguage, pickText } from "../lib/course-client";
import { coursePlace } from "../lib/course-place";
import { dataText, errorText } from "../lib/data-texts";
import { fetchOwnCourses } from "../lib/editor-client";
import { fetchPlugins, localState, onLocalChange } from "../lib/learn-client";
import { useLanguageName } from "../lib/language-names";
import { useOwnLanguages } from "../lib/own-languages";
import { corpusPath, editPath, learnPath, navigateTo, pluginPath, startCoursePath } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";
import { useCourses } from "../lib/use-courses";

export function pluginLanguages(p: PluginSummary): string[] {
  return [...new Set([...p.corpora.flatMap((c) => c.languages), ...(p.course ? [p.course.teaches] : [])])];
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

/**
 * The way in for people who come to translate: what there is, said in plain words, and whether their
 * own language is missing. The app's own texts come first while it is incomplete in their language.
 */
function TranslateSection({ plugins }: { plugins: PluginSummary[] }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const own = useOwnLanguages();
  const spoken = useSyncExternalStore(subscribeInterface, knownInterfaceLanguages);
  const open = plugins.filter((p) => p.visibility === "public").flatMap((p) => p.corpora);
  const app = open.find((c) => c.key === INTERFACE_CORPUS);
  const largest = open.filter((c) => c !== app).sort((a, b) => b.addresses - a.addresses)[0];
  const n = (x: number) => x.toLocaleString(i18n.language);

  const share = (l: string) => spoken.find((x) => x.tag === l)?.completion ?? 0;
  const wanted = spoken.length ? own.find((l) => share(l) < 100) : undefined;
  const rows = [
    largest && {
      corpus: largest,
      title: largest.key === "flores200" ? t("store.flores", { count: largest.addresses }) : dataText(largest.title),
      detail: t("store.inLanguages", { corpus: dataText(largest.title), count: largest.languages.length }),
      missing: own.find((l) => !largest.languages.includes(l)),
    },
    app && {
      corpus: app,
      title: t("store.interface"),
      detail: wanted && share(wanted) > 0 ? t("store.interfaceShare", { language: name(wanted), share: n(share(wanted)) }) : t("store.interfaceNote"),
      missing: wanted && share(wanted) === 0 ? wanted : undefined,
    },
  ].filter((r) => !!r);
  if (wanted) rows.reverse();
  if (!rows.length) return null;

  return (
    <section aria-labelledby="store-translate" className="mt-5 rounded-2xl border bg-surface p-4">
      <h2 id="store-translate" className="font-semibold text-content">{t("store.translateTitle")}</h2>
      <ul className="mt-2 divide-y">
        {rows.map(({ corpus, title, detail, missing }) => (
          <li key={corpus.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 last:pb-0">
            <div className="min-w-0 flex-1 basis-56">
              <p className="font-medium text-content">{title}</p>
              <p className="text-sm text-content-muted">
                {detail}
                {missing && <span className="font-medium text-content"> {t("store.notYetIn", { language: name(missing) })}</span>}
              </p>
            </div>
            <Link href={corpusPath(corpus.key)} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
              {t("store.translate")}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What this person added, first on the page. Their courses, the only plugins one can add. */
function MyLibrary() {
  const { t, i18n } = useTranslation();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const courses = useCourses().filter((c) => c.course);
  if (!courses.length) return null;
  return (
    <section aria-labelledby="library" className="mt-4">
      <h2 id="library" className="text-xl font-semibold text-content">{t("store.library")}</h2>
      <ul className="mt-2 space-y-2">
        {courses.map(({ plugin, course }) => {
          const { finished, next } = coursePlace(course!, courseState(plugin, me).done);
          return (
            <li key={plugin} className="flex items-center gap-4 rounded-2xl border border-primary/40 bg-primary/10 px-4 py-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-medium text-content" lang={course!.title ? pickLanguage(course!.title, i18n.language, course!.textLanguages) : undefined}>
                  {courseTitle(course!, i18n.language)}
                </h3>
                <p className="text-sm text-content-muted">
                  {next && `${t("course.isNext", { n: next.n })} · `}
                  {t("course.progress", { done: finished, total: course!.lessons.length })}
                </p>
              </div>
              <Link href={learnPath(plugin)} className="shrink-0 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
                {t("course.open")}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** For the accounts that may start a course, the way in; for whoever started one, the way back to it. */
function OwnCourses() {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [own, setOwn] = useState<OwnCoursesResponse | null>(null);
  useEffect(() => {
    setOwn(null);
    if (!agent) return;
    let stale = false;
    // Everybody logged in is asked about: a failure says nothing here, and the page to start one says it.
    fetchOwnCourses(agent)
      .then((o) => !stale && setOwn(o))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [agent]);
  if (!own || (!own.mayStart && !own.unpublished.length)) return null;
  return (
    <section aria-labelledby="own-courses" className="mt-5 rounded-2xl border bg-surface p-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-56">
          <h2 id="own-courses" className="font-semibold text-content">{t("start.own")}</h2>
          <p className="text-sm text-content-muted">{t(own.unpublished.length ? "start.ownNote" : "start.ownNone")}</p>
        </div>
        {own.mayStart && (
          <Link href={startCoursePath()} className="rounded-lg border px-3 py-2 text-sm text-content hover:border-primary">
            {t("start.title")}
          </Link>
        )}
      </div>
      {own.unpublished.length > 0 && (
        <ul className="mt-2 divide-y">
          {own.unpublished.map((c) => (
            <li key={c.plugin} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 last:pb-0">
              <div className="min-w-0 flex-1 basis-56">
                <p className="break-words font-medium text-content">{pickText(c.title, i18n.language, c.textLanguages) || c.plugin}</p>
                <p className="break-all text-sm text-content-muted">
                  {name(c.teaches)} · {c.plugin}
                </p>
              </div>
              <Link href={editPath(c.plugin)} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
                {t("start.continue")}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The plugins (ADR-0022 §9): one's own first, then all of them as cards with filters. */
export function StorePage() {
  const { t, i18n } = useTranslation();
  usePageTitle(t("nav.store"));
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
      .catch((err: Error) => setError(errorText(err)));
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
    // By what is shown, and by the words of the author.
    const texts = [p.title, p.summary, ...p.corpora.flatMap((c) => [c.title, c.summary])];
    if (q && !texts.flatMap((x) => [x, dataText(x)]).join(" ").toLowerCase().includes(q)) return false;
    return true;
  })
    // Courses first: what someone who comes to learn is looking for.
    .sort((a, b) => Number(!!b.course) - Number(!!a.course));

  const field = "flex min-w-0 max-w-full flex-col gap-1 text-xs text-content-muted";
  const control = "min-w-0 max-w-full rounded-lg border bg-surface px-2 py-1.5 text-sm text-content";

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("store.title")}</h1>
      <MyLibrary />
      <OwnCourses />

      {plugins && <TranslateSection plugins={plugins} />}

      <h2 className="mt-6 text-xl font-semibold text-content">{t("store.all")}</h2>
      <p className="mt-1 max-w-3xl text-sm text-content-muted">{t("store.lede")}</p>

      <div className="mt-3 flex flex-wrap items-end gap-3 rounded-2xl border bg-surface p-4">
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
                  {dataText(p.title).slice(0, 1)}
                </span>
                <h3 className="text-lg font-semibold text-content">{dataText(p.title)}</h3>
              </div>
              <p className="flex-1 text-sm text-content-muted">{dataText(p.summary)}</p>
              {p.corpora.length > 0 && (
                <p className="text-xs text-content-subtle">
                  {t("store.stats", { languages: langs.length.toLocaleString(i18n.language), addresses: addresses.toLocaleString(i18n.language) })}
                </p>
              )}
              <PluginBadges plugin={p} />
            </a>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-content-subtle">{t("store.priceNote")}</p>
    </main>
  );
}
