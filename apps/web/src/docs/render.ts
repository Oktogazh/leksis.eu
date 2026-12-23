// From the Markdown of a docs page to its HTML. The sources are written in this repository, so they
// need no sanitiser.

import { Marked } from "marked";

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

const HEADING = /<h(\d) id="([^"]*)"/g;

/**
 * `english`: the page this one translates. Its headings give the anchors, in order, so that a link to a
 * part of a page works in every language.
 */
export function renderDoc(markdown: string, english?: string): string {
  const html = marked.parse(markdown) as string;
  if (english === undefined) return html;
  const ids = [...renderDoc(english).matchAll(HEADING)].map((m) => m[2]!);
  if (ids.length !== [...html.matchAll(HEADING)].length) return html;
  let n = 0;
  return html.replace(HEADING, (_, depth: string) => `<h${depth} id="${ids[n++]}"`);
}
