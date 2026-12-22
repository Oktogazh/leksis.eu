// The one way a course text becomes HTML (ADR-0023), shared by the importer, the server, the
// lesson page and the editor's preview:
//   1. `marked` turns Markdown and the HTML inside it into HTML;
//   2. DOMPurify removes what could run code or restyle the app, and everything removed is listed;
//   3. the links of the clean result are read: `#59` is a timecode, `lesson:13` a lesson.
//
// DOMPurify needs a DOM: pass the browser's `window`, or a jsdom one on the server.

import createDOMPurify, { type Config, type WindowLike } from "dompurify";
import { Marked } from "marked";
import {
  courseContentIssues,
  courseShapeIssues,
  formatTimecode,
  parseLessonHref,
  parseTimecode,
  type CourseContent,
  type CourseIssue,
  type CourseTextAnalysis,
  type LessonLink,
  type RemovedMarkup,
} from "@leksis/types";

/** Put before every id of a text, so that a heading called "59" is not second 59, nor an id of the app. */
export const ANCHOR_PREFIX = "text-";

/** What the sanitiser keeps. Everything else is removed and reported. */
export const COURSE_SANITIZE_CONFIG = {
  USE_PROFILES: { html: true },
  // Media are declared in `media`, never embedded; forms and dialogs belong to the app.
  FORBID_TAGS: [
    "style", "template", "audio", "video", "source", "track", "picture", "dialog",
    "form", "input", "button", "textarea", "select", "option", "optgroup", "datalist", "fieldset", "legend", "output",
  ],
  FORBID_ATTR: ["srcset", "popover", "popovertarget", "popovertargetaction", "autoplay", "background"],
  // `target` is rewritten below, so an author's own is not a loss.
  ADD_ATTR: ["target"],
  ALLOW_DATA_ATTR: false,
  // The course's own link scheme on top of the web's. Links are checked again, by attribute, below.
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|lesson):|[^a-z]|[a-z+.-]+(?:[^a-z+.:-]|$))/i,
  // Without it, a script or comment opening a text would vanish without being reported.
  FORCE_BODY: true,
  RETURN_DOM: true,
} satisfies Config;

const LINK_RE = /^(?:https?:\/\/|mailto:|tel:|lesson:|#)/i;
const IMAGE_RE = /^https:\/\//i;

/** CSS properties a `style` attribute may set: how text looks, never where the page puts it. */
const STYLE_PROPERTY =
  /^(?:color|background-color|text-(?:align|decoration|indent|transform|emphasis)(?:-[a-z]+)*|font(?:-[a-z]+)*|(?:letter|word)-spacing|line-height|white-space|vertical-align|direction|unicode-bidi|writing-mode|ruby-[a-z]+|list-style(?:-type)?|(?:max-|min-)?(?:width|height)|(?:margin|padding|border)(?:-[a-z]+)*|caption-side|table-layout|float|clear)$/;
/** Values that load something, hide an escape, or (negative margins) leave the text's own box. */
const styleAllowed = (property: string, value: string) =>
  STYLE_PROPERTY.test(property) &&
  !/url\(|image|expression|var\(|[\\<]/i.test(value) &&
  !(property.startsWith("margin") && /-\s*[\d.]|calc/i.test(value));

export interface RenderOptions {
  /** Address of a lesson link; by default `lesson:13` is kept as written. */
  lessonHref?: (lesson: string, second: number | null) => string;
}

export interface RenderedText {
  /**
   * Safe HTML. A timecode is `<a href="#59" data-second="59" data-time="0:59">`; a lesson link
   * carries `data-lesson` (and `data-second`); the player's code hooks on these attributes.
   */
  html: string;
  links: LessonLink[];
  removed: RemovedMarkup[];
}

export type CourseRenderer = (markdown: string, options?: RenderOptions) => RenderedText;

const excerpt = (s: string) => {
  const one = s.replace(/\s+/g, " ").trim();
  return one.length > 80 ? `${one.slice(0, 79)}…` : one;
};

const slug = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

const marked = new Marked({
  gfm: true,
  async: false,
  renderer: {
    // A task list would need a form field, which texts may not have.
    checkbox: ({ checked }) => (checked ? "☑" : "☐"),
  },
});

/** Tags the author wrote that the HTML parser itself drops (`<body>`, `<frame>`, a `<td>` outside a table). */
function droppedByParser(html: string, win: WindowLike): RemovedMarkup[] {
  const doc = new win.DOMParser().parseFromString(`<!doctype html><body>${html}`, "text/html");
  const written = new Map<string, { count: number; first: string }>();
  // Neither comments nor the inside of raw-text elements holds tags.
  const visible = html.replace(/<!--[\s\S]*?-->|(<(script|style|textarea|title|xmp|iframe|noembed|noframes)\b[^>]*>)[\s\S]*?<\/\2\s*>/gi, "$1");
  for (const m of visible.matchAll(/<([a-z][a-z0-9:-]*)(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const name = m[1]!.toLowerCase();
    const w = written.get(name);
    if (w) w.count++;
    else written.set(name, { count: 1, first: m[0] });
  }
  const out: RemovedMarkup[] = [];
  for (const [name, { count, first }] of written) {
    // `<image>` is read as `<img>`; html, head and body exist in every document.
    const kept = name === "html" || name === "head" || name === "body" ? 0 : doc.getElementsByTagName(name === "image" ? "img" : name).length;
    if (kept < count) out.push({ kind: "element", name, excerpt: excerpt(first) });
  }
  return out;
}

/** Build a renderer on a DOM window. Keep one per window: it is not free to create. */
export function createCourseRenderer(win: WindowLike): CourseRenderer {
  const purify = createDOMPurify(win);
  let found: RemovedMarkup[] = [];

  purify.addHook("uponSanitizeAttribute", (node, data) => {
    const on = node.nodeName.toLowerCase();
    const value = data.attrValue.trim();
    if (data.attrName === "style") {
      const kept: string[] = [];
      for (const declaration of value.split(";")) {
        if (!declaration.trim()) continue;
        const colon = declaration.indexOf(":");
        const property = declaration.slice(0, Math.max(colon, 0)).trim().toLowerCase();
        if (colon > 0 && styleAllowed(property, declaration.slice(colon + 1))) kept.push(declaration.trim());
        else found.push({ kind: "style", name: property || "style", on, excerpt: excerpt(declaration) });
      }
      data.attrValue = kept.join("; ");
      if (!kept.length) data.keepAttr = false;
    } else if (data.attrName === "class") {
      // The app's own classes would restyle it. `language-…` is written by Markdown code blocks.
      if (!/^language-[\w+-]+$/.test(value)) data.keepAttr = false;
    } else if (data.attrName === "href") {
      if (!LINK_RE.test(value)) data.keepAttr = false;
    } else if (data.attrName === "src") {
      if (!IMAGE_RE.test(value)) data.keepAttr = false;
    }
  });

  return (markdown, options = {}) => {
    found = [];
    const dirty = marked.parse(markdown) as string;
    const parserDrops = droppedByParser(dirty, win);
    const body = purify.sanitize(dirty, COURSE_SANITIZE_CONFIG) as unknown as HTMLElement;

    const removed: RemovedMarkup[] = [...parserDrops];
    for (const r of purify.removed) {
      if ("element" in r) {
        const node = r.element as Node;
        if (node.nodeType === 8) removed.push({ kind: "comment", name: "comment", excerpt: excerpt(node.textContent ?? "") });
        else {
          const name = node.nodeName.toLowerCase();
          if (name === "remove" && !node.hasChildNodes() && !(node as Element).attributes.length) continue; // FORCE_BODY's marker
          removed.push({ kind: "element", name, excerpt: excerpt((node as Element).outerHTML ?? node.textContent ?? "") });
        }
      } else if (r.attribute) {
        // A style emptied by the hook is already listed, property by property.
        if (r.attribute.name === "style") continue;
        removed.push({
          kind: "attribute",
          name: r.attribute.name,
          on: r.from.nodeName.toLowerCase(),
          excerpt: excerpt(r.attribute.value),
        });
      }
    }
    removed.push(...found);

    // Ids: every heading gets one, and all are prefixed.
    const used = new Set<string>();
    for (const el of body.querySelectorAll("[id], [name], h1, h2, h3, h4, h5, h6")) {
      const own = el.getAttribute("id") ?? el.getAttribute("name");
      el.removeAttribute("name");
      const base = own ?? (slug(el.textContent ?? "") || "section");
      let id = base;
      for (let n = 1; used.has(id); n++) id = `${base}-${n}`;
      used.add(id);
      el.setAttribute("id", ANCHOR_PREFIX + id);
    }
    for (const attr of ["aria-labelledby", "aria-describedby", "headers"]) {
      for (const el of body.querySelectorAll(`[${attr}]`)) {
        el.setAttribute(attr, el.getAttribute(attr)!.trim().split(/\s+/).map((id) => ANCHOR_PREFIX + id).join(" "));
      }
    }

    const links: LessonLink[] = [];
    for (const a of body.querySelectorAll("a[href]")) {
      const href = a.getAttribute("href")!.trim();
      const text = excerpt(a.textContent ?? "");
      a.removeAttribute("target");
      const second = parseTimecode(href);
      const lesson = parseLessonHref(href);
      if (second !== null) {
        links.push({ kind: "time", second, text });
        a.setAttribute("data-second", String(second));
        a.setAttribute("data-time", formatTimecode(second));
      } else if (lesson) {
        links.push({ kind: "lesson", ...lesson, text });
        a.setAttribute("data-lesson", lesson.lesson);
        if (lesson.second !== null) {
          a.setAttribute("data-second", String(lesson.second));
          a.setAttribute("data-time", formatTimecode(lesson.second));
        }
        if (options.lessonHref) a.setAttribute("href", options.lessonHref(lesson.lesson, lesson.second));
      } else if (/^lesson:/i.test(href)) {
        // Not a lesson id: reported by the validator as a lesson that does not exist.
        links.push({ kind: "lesson", lesson: href.slice("lesson:".length), second: null, text });
        a.removeAttribute("href");
      } else if (href.startsWith("#")) {
        let id = href.slice(1);
        try {
          id = decodeURIComponent(id);
        } catch {
          // a stray % : keep it as written
        }
        links.push({ kind: "anchor", id, found: used.has(id), text });
        a.setAttribute("href", `#${ANCHOR_PREFIX}${id}`);
      } else {
        links.push({ kind: "external", url: href, text });
        a.setAttribute("target", "_blank");
        a.setAttribute("rel", "noopener noreferrer nofollow");
      }
    }
    for (const img of body.querySelectorAll("img")) {
      img.setAttribute("loading", "lazy");
      img.setAttribute("referrerpolicy", "no-referrer");
    }
    return { html: body.innerHTML, links, removed };
  };
}

export interface CourseReport {
  issues: CourseIssue[];
  /** One per text, in course order; the description first. */
  texts: CourseTextAnalysis[];
}

/**
 * The whole check of a course before publication: shape, then every text rendered, then links,
 * timecodes and practice addresses. `corpora` is as in `courseContentIssues`.
 */
export function checkCourse(
  course: unknown,
  render: CourseRenderer,
  corpora: ReadonlyMap<string, ReadonlySet<number> | null>,
): CourseReport {
  const shape = courseShapeIssues(course);
  if (shape.length) return { issues: shape, texts: [] };
  const c = course as CourseContent;
  const texts: CourseTextAnalysis[] = [];
  const analyse = (lesson: string | null, text: Record<string, string>) => {
    for (const [language, markdown] of Object.entries(text)) {
      const { links, removed } = render(markdown);
      texts.push({ lesson, language, links, removed });
    }
  };
  if (c.description) analyse(null, c.description);
  for (const l of c.lessons) analyse(l.id, l.text);
  return { issues: courseContentIssues(c, texts, corpora), texts };
}
