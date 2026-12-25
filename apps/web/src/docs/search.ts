// Searching the docs, in the browser: every word typed must be in a part (a heading and what follows it).

import type { DocPage } from ".";
import { renderDoc } from "./render";

interface Part {
  slug: DocPage["slug"];
  language: string;
  page: string;
  /** Empty for the start of a page. */
  heading: string;
  hash: string;
  text: string;
}
export interface Found extends Part {
  /** The words around the first one found. */
  before: string;
  match: string;
  after: string;
}

/** Without case or accents, one character for one, so that a place found in it is the place in the text. */
const fold = (s: string): string =>
  Array.from(s, (c) => {
    const f = c.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace("’", "'");
    return f.length === c.length ? f : c;
  }).join("");

const ENTITIES: Record<string, string> = { "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&amp;": "&" };
const plain = (html: string): string =>
  html.replace(/<div class="equation">[\s\S]*?<\/div>/g, " ").replace(/<\/(p|li|td|th|pre|h\d)>/g, " ").replace(/<[^>]*>/g, "")
    .replace(/&(?:lt|gt|quot|#39|amp);/g, (e) => ENTITIES[e]!).replace(/\s+/g, " ").trim();

function partsOf(p: DocPage): Part[] {
  const pieces = renderDoc(p.markdown, p.english).split(/(?=<h\d id=")/);
  return pieces.map((html, i) => {
    const [, id, title, rest] = /^<h\d id="([^"]*)">([\s\S]*?)<\/h\d>([\s\S]*)$/.exec(html)!;
    return { slug: p.slug, language: p.language, page: p.title, heading: i ? plain(title!) : "", hash: i ? id! : "", text: plain(rest!) };
  });
}

const cut = new WeakMap<readonly DocPage[], { part: Part; heading: string; text: string }[]>();

/** Best first: the words in the heading or the title, then side by side in the text, then anywhere; in reading order otherwise. */
export function searchDocs(pages: readonly DocPage[], query: string, most = 20): Found[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.join("").length < 2) return [];
  let parts = cut.get(pages);
  if (!parts) {
    parts = pages.flatMap(partsOf).map((part) => ({ part, heading: fold(part.heading || part.page), text: fold(part.text) }));
    cut.set(pages, parts);
  }
  return parts
    .map(({ part, heading, text }) => ({ part, text, found: words.every((w) => heading.includes(w)) ? 3 : text.includes(words.join(" ")) ? 2 : words.every((w) => heading.includes(w) || text.includes(w)) ? 1 : 0 }))
    .filter((x) => x.found)
    .sort((a, b) => b.found - a.found)
    .slice(0, most)
    .map(({ part, text }) => {
      const at = words.map((w) => ({ from: text.indexOf(w), length: w.length })).filter((x) => x.from >= 0).sort((a, b) => a.from - b.from)[0] ?? { from: 0, length: 0 };
      const start = at.from < 60 ? 0 : text.lastIndexOf(" ", at.from - 40) + 1;
      const end = at.from + at.length;
      return {
        ...part,
        before: `${start ? "… " : ""}${part.text.slice(start, at.from)}`,
        match: part.text.slice(at.from, end),
        after: `${part.text.slice(end, end + 110)}${part.text.length > end + 110 ? "…" : ""}`,
      };
    });
}
