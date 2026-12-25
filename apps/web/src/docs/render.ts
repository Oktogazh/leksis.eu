// From the Markdown of a docs page to its HTML. The sources are written in this repository, so they
// need no sanitiser.

import { Marked } from "marked";
import { INLINE_MATH } from "./settings";

/** From LaTeX to HTML; `display`: on lines of its own. */
export type DrawEquation = (tex: string, display: boolean) => string;

/** Heading anchors, so a page can link to `#the-life-of-a-mask`. */
export const headingId = (text: string): string =>
  text
    .toLowerCase()
    .replace(/<[^>]*>/g, "")
    .replace(/&[a-z0-9#]+;/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "");

const escape = (s: string): string => s.replaceAll("&", "&amp;").replaceAll("<", "&lt;");
/** What shows when equations cannot be drawn: their LaTeX. */
const asSource: DrawEquation = (tex, display) => (display ? `<pre><code>${escape(tex)}</code></pre>` : `<code>${escape(tex)}</code>`);
/** `marked.parse` is synchronous: the one of the page being rendered. */
let draw = asSource;

const AT_START = new RegExp(`^${INLINE_MATH.source}`);

const marked = new Marked({
  gfm: true,
  async: false,
  extensions: [
    {
      name: "equation",
      level: "inline",
      start: (src) => src.indexOf("$"),
      tokenizer(src) {
        const m = AT_START.exec(src);
        return m ? { type: "equation", raw: m[0], text: m[1]! } : undefined;
      },
      renderer: ({ text }) => draw(text as string, false),
    },
  ],
  renderer: {
    // `false`: as marked writes it.
    code: ({ lang, text }) => (lang === "math" ? `<div class="equation">${draw(text, true)}</div>\n` : false),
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

const HEADING = /<h(\d) id="([^"]*)"/g;

/**
 * `english`: the page this one translates. Its headings give the anchors, in order, so that a link to a
 * part of a page works in every language. `equations`: how they are drawn, from `equations.ts`.
 */
export function renderDoc(markdown: string, english?: string, equations: DrawEquation = asSource): string {
  draw = equations;
  const html = marked.parse(markdown) as string;
  if (english === undefined) return html;
  const ids = headingIds(english);
  draw = equations;
  if (ids.length !== [...html.matchAll(HEADING)].length) return html;
  let n = 0;
  return html.replace(HEADING, (_, depth: string) => `<h${depth} id="${ids[n++]}"`);
}

/** The anchors of a page, in order; the first is its title's. */
export const headingIds = (markdown: string): string[] => [...renderDoc(markdown).matchAll(HEADING)].map((m) => m[2]!);

/** A link on each part, to copy its address. Its sign is drawn by the style sheet, so that the heading's text stays its own. */
export const withPartLinks = (html: string, label: string): string =>
  html.replace(/(<h([23]) id="([^"]*)">)([\s\S]*?)<\/h\2>/g, (_, open: string, depth: string, id: string, text: string) =>
    `${open}${text}<a href="#${id}" class="part-link" aria-label="${escape(label).replaceAll('"', "&quot;")}"></a></h${depth}>`);
