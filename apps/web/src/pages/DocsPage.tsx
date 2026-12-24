import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { DOC_PAGES, docPages, isTranslated, type DocPage } from "../docs";
import { renderDoc, type DrawEquation } from "../docs/render";
import { hasEquations } from "../docs/settings";
import { docsPath, navigateTo } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/**
 * The docs section (ADR-0022 decision 18): a table of contents and one Markdown page at a time.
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
    () => (current && !waits ? renderDoc(current.markdown, current.english, equations?.draw) : null),
    [current, waits, equations],
  );

  usePageTitle(exists ? t(`docs.titles.${slug as DocPage["slug"]}`) : null, t("nav.docs"));
  useEffect(() => {
    if (html === null) return;
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const target = hash ? document.getElementById(hash) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [html]);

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

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <div className="grid gap-6 md:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
        <nav aria-label={t("docs.label")} className="md:sticky md:top-4 md:self-start">
          {current && language !== "en" && (
            <p className="mb-2 px-3 text-xs text-content-muted">{t(current.language === "en" ? "docs.inEnglish" : "docs.draft")}</p>
          )}
          <ul className="flex flex-wrap gap-1 md:flex-col">
            {pages?.map((p) => {
              const active = p === current;
              return (
                <li key={p.slug} lang={p.language}>
                  <a
                    href={docsPath(p.slug)}
                    aria-current={active ? "page" : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      navigateTo(docsPath(p.slug));
                    }}
                    className={`block rounded-lg px-3 py-2 text-sm ${active ? "border bg-surface font-medium text-content" : "text-content-muted hover:text-content"}`}
                  >
                    {p.title}
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
        {current && html !== null ? (
          <article ref={article} lang={current.language} className="docs-prose min-w-0" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
        ) : exists ? (
          <p className="text-content-muted">{t("common.loading")}</p>
        ) : (
          <div className="text-content">
            <p>{t("docs.notFound", { page })}</p>
            <a
              href={docsPath()}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(docsPath());
              }}
              className="mt-2 inline-block text-primary hover:underline"
            >
              {t("docs.backToFirst")}
            </a>
          </div>
        )}
      </div>
    </main>
  );
}
