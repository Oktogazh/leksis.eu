import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "../components/Link";
import { DOC_PAGES, DOC_TABS, docPages, isTranslated, movedTo, type DocPage } from "../docs";
import { renderDoc, withPartLinks, type DrawEquation } from "../docs/render";
import { searchDocs } from "../docs/search";
import { hasEquations } from "../docs/settings";
import { docsPath, navigateTo } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/**
 * The docs section (ADR-0022 decision 18), a small site: tabs, the chapters of a tab, one chapter at a time, and a search.
 * The English sources are bundled from `src/docs/`; a translation is downloaded when it is shown, and
 * English stands in for a page it lacks or when it cannot be had.
 */
export function DocsPage({ page }: { page: string | null }) {
  const { t, i18n } = useTranslation();
  const { language } = i18n;
  const [loaded, setLoaded] = useState<{ language: string; pages: DocPage[] } | null>(null);
  useEffect(() => {
    let stale = false;
    void docPages(language).then((pages) => !stale && setLoaded({ language, pages }));
    return () => {
      stale = true;
    };
  }, [language]);
  /** Null while a translation is on its way. */
  const pages = loaded?.language === language ? loaded.pages : isTranslated(language) ? null : DOC_PAGES;
  const slug = page ?? DOC_PAGES[0]!.slug;
  // A link from before the pages were cut into chapters.
  useEffect(() => {
    const moved = movedTo(slug, decodeURIComponent(window.location.hash.slice(1)));
    if (!moved) return;
    window.history.replaceState(null, "", docsPath(moved.slug) + (moved.hash && `#${moved.hash}`));
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [slug]);
  const [query, setQuery] = useState("");
  /** On a phone, the chapters are behind a button. */
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [slug]);
  const exists = DOC_PAGES.some((p) => p.slug === slug);
  const current = pages?.find((p) => p.slug === slug);
  // What draws equations is downloaded by the pages that have some; without it, they show as LaTeX.
  const [equations, setEquations] = useState<{ draw?: DrawEquation } | null>(null);
  const waits = !!current && !equations && hasEquations(current.markdown);
  useEffect(() => {
    if (!waits) return;
    let stale = false;
    import("../docs/equations").then(
      ({ drawEquation }) => !stale && setEquations({ draw: drawEquation }),
      () => !stale && setEquations({}),
    );
    return () => {
      stale = true;
    };
  }, [waits]);
  const html = useMemo(
    () => (current && !waits ? withPartLinks(renderDoc(current.markdown, current.english, equations?.draw), t("docs.partLink")) : null),
    [current, waits, equations, t],
  );

  const searching = query.trim() !== "";
  usePageTitle(exists ? t(`docs.titles.${slug as DocPage["slug"]}`) : null, t("nav.docs"));
  useEffect(() => {
    if (html === null) return;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const target = hash ? document.getElementById(hash) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [html, searching]);

  // Boxes wider than the page scroll sideways. Safari gives them no keyboard focus by itself: without
  // it, their end cannot be reached with the arrow keys.
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    const boxes = [...(article.current?.querySelectorAll<HTMLElement>(".equation, table, pre") ?? [])];
    if (html === null || !boxes.length) return;
    const look = () => {
      for (const box of boxes) {
        if (box.scrollWidth > box.clientWidth + 1) box.tabIndex = 0;
        else box.removeAttribute("tabindex");
      }
    };
    window.addEventListener("resize", look);
    look();
    // The fonts of the equations come after them, and change their width.
    void document.fonts?.ready.then(look);
    return () => window.removeEventListener("resize", look);
  }, [html]);

  // In-app links inside the prose navigate without a reload; anchors and external links behave as usual.
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href || !href.startsWith("/") || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    navigateTo(href);
    const hash = href.split("#")[1];
    if (hash) document.getElementById(decodeURIComponent(hash))?.scrollIntoView();
  };

  const tab = DOC_TABS.find((x) => (x.chapters as readonly string[]).includes(slug));
  const titleOf = (chapter: string) => pages?.find((p) => p.slug === chapter);
  const place = DOC_PAGES.findIndex((p) => p.slug === slug);
  const around = exists ? [DOC_PAGES[place - 1], DOC_PAGES[place + 1]].map((p) => p && titleOf(p.slug)) : [];
  const found = useMemo(() => (pages && query.trim() ? searchDocs(pages, query) : null), [pages, query]);

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <nav aria-label={t("docs.tabsLabel")} className="-mx-4 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-5">
          {DOC_TABS.map((x) => (
            <li key={x.key} ref={x === tab ? intoView : undefined} className="shrink-0">
              <Link
                href={docsPath(x.chapters[0])}
                current={x === tab}
                onFollow={() => setQuery("")}
                className={`-mb-px block border-b-2 py-2 text-sm ${x === tab ? "border-primary font-medium text-content" : "border-transparent text-content-muted hover:text-content"}`}
              >
                {t(`docs.tabs.${x.key}`)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)] md:gap-8">
        <div className="md:sticky md:top-4 md:self-start">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Escape" && setQuery("")}
            aria-label={t("docs.search")}
            placeholder={t("docs.search")}
            className="w-full rounded-lg border bg-surface px-3 py-2 text-base text-content placeholder:text-content-muted sm:text-sm"
          />
          {tab && found === null && (
            <nav aria-label={t("docs.label")} className="mt-3">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="flex w-full items-center justify-between rounded-lg border px-3 py-2 text-left text-sm text-content md:hidden"
              >
                <span className="min-w-0 truncate">{current?.title ?? t("docs.label")}</span>
                <span aria-hidden className="text-content-muted">{open ? "▴" : "▾"}</span>
              </button>
              <ul className={`mt-1 flex-col gap-1 ${open ? "flex" : "hidden"} md:flex`}>
                {tab.chapters.map((chapter) => {
                  const p = titleOf(chapter);
                  return p && (
                    <li key={chapter} lang={p.language}>
                      <Link
                        href={docsPath(chapter)}
                        current={chapter === slug}
                        className={`block rounded-lg px-3 py-2 text-sm ${chapter === slug ? "border bg-surface font-medium text-content" : "text-content-muted hover:text-content"}`}
                      >
                        {p.title}
                      </Link>
                    </li>
                  );
                })}
              </ul>
              {current && language !== "en" && (
                <p className="mt-2 px-3 text-xs text-content-muted">{t(current.language === "en" ? "docs.inEnglish" : "docs.draft")}</p>
              )}
            </nav>
          )}
        </div>
        {found !== null ? (
          <section aria-label={t("docs.results")} className="min-w-0">
            <p role="status" className="text-sm text-content-muted">{found.length ? t("docs.found", { count: found.length }) : t("docs.nothingFound")}</p>
            <ul className="mt-3 space-y-4">
              {found.map((f) => (
                <li key={`${f.slug}#${f.hash}`} lang={f.language}>
                  <Link href={docsPath(f.slug) + (f.hash && `#${f.hash}`)} onFollow={() => setQuery("")} className="group block">
                    <span className="font-medium text-primary group-hover:underline">{f.heading || f.page}</span>
                    {f.heading && <span className="text-sm text-content-muted"> · {f.page}</span>}
                    <span className="mt-0.5 block break-words text-sm text-content-muted">{f.before}<mark className="bg-transparent font-semibold text-content">{f.match}</mark>{f.after}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : current && html !== null ? (
          <div className="min-w-0">
            <article ref={article} lang={current.language} className="docs-prose" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
            <nav aria-label={t("docs.around")} className="mt-10 flex max-w-[72ch] justify-between gap-4 border-t pt-4 text-sm">
              {around.map((p, i) =>
                p ? (
                  <Link key={p.slug} href={docsPath(p.slug)} className={`min-w-0 ${i ? "ml-auto text-right" : ""}`}>
                    <span className="block text-xs text-content-muted">{t(i ? "docs.next" : "docs.previous")}</span>
                    <span lang={p.language} className="text-primary hover:underline">{p.title}</span>
                  </Link>
                ) : null,
              )}
            </nav>
          </div>
        ) : exists ? (
          <p className="text-content-muted">{t("common.loading")}</p>
        ) : (
          <div className="text-content">
            <p>{t("docs.notFound", { page })}</p>
            <Link href={docsPath()} className="mt-2 inline-block text-primary hover:underline">{t("docs.backToFirst")}</Link>
          </div>
        )}
      </div>
    </main>
  );
}

/** The current tab, in a row wider than a phone. */
function intoView(li: HTMLLIElement | null) {
  const row = li?.closest("nav");
  if (li && row) row.scrollLeft = li.offsetLeft - row.offsetLeft - 24;
}
