import { useEffect, useMemo, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { Marked } from "marked";
import { DOC_PAGES } from "../docs";
import { docsPath, navigateTo } from "../lib/routes";
import { usePageTitle } from "../lib/page-title";

/** Heading anchors, so a page can link to `#the-life-of-a-mask`. */
export const headingId = (text: string): string =>
  text
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z0-9#]+;/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

const marked = new Marked({
  gfm: true,
  async: false,
  renderer: {
    heading({ tokens, depth }) {
      const html = this.parser.parseInline(tokens);
      return `<h${depth} id="${headingId(html)}">${html}</h${depth}>\n`;
    },
    link({ href, title, tokens }) {
      const text = this.parser.parseInline(tokens);
      const external = /^https?:\/\//.test(href);
      const t = title ? ` title="${title}"` : "";
      return `<a href="${href}"${t}${external ? ' target="_blank" rel="noopener noreferrer"' : ""}>${text}</a>`;
    },
  },
});

/**
 * The docs section (ADR-0022 decision 18): a table of contents and one Markdown page at a time.
 * The sources are bundled from `src/docs/` (trusted, written in this repo), so rendering them
 * to HTML needs no sanitiser and no network.
 */
export function DocsPage({ page }: { page: string | null }) {
  const { t, i18n } = useTranslation();
  const current = page === null ? DOC_PAGES[0]! : DOC_PAGES.find((p) => p.slug === page);
  const html = useMemo(() => (current ? (marked.parse(current.markdown) as string) : ""), [current]);

  usePageTitle(current && t(`docs.titles.${current.slug}`), t("nav.docs"));
  useEffect(() => {
    const hash = decodeURIComponent(window.location.hash.slice(1));
    const target = hash ? document.getElementById(hash) : null;
    if (target) target.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [current]);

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
          {i18n.language !== "en" && <p className="mb-2 px-3 text-xs text-content-muted">{t("docs.inEnglish")}</p>}
          <ul lang="en" className="flex flex-wrap gap-1 md:flex-col">
            {DOC_PAGES.map((p) => {
              const active = p === current;
              return (
                <li key={p.slug}>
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
        {current ? (
          <article lang="en" className="docs-prose min-w-0" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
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
