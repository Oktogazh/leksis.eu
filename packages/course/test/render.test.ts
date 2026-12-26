// The shared renderer: what it keeps, what it removes, and that it says so.
//   npm test -w @leksis/course

import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import type { CourseContent } from "@leksis/types";
import { checkCourse, createCourseRenderer } from "../src/index";

const render = createCourseRenderer(new JSDOM("").window as unknown as Parameters<typeof createCourseRenderer>[0]);
const removedNames = (md: string) => render(md).removed.map((r) => `${r.kind}:${r.name}`).sort();

test("ordinary Markdown and HTML lose nothing", () => {
  const md = [
    "# Title", "", "**bold** *it* ~~old~~ `code` <u>under</u> <sub>1</sub> <kbd>k</kbd> <mark>m</mark>", "",
    "| a | b |", "|:--|--:|", "| 1 | 2 |", "",
    '<table><tr><td colspan="2" align="center">x</td></tr></table>', "",
    "<center>mid</center>", "", "<details open><summary>s</summary>\n\n**in**\n\n</details>", "",
    '<ruby>橋<rt>hashi</rt></ruby> <font color="red">f</font> <span lang="br" dir="ltr" title="t">s</span>', "",
    "![alt](https://example.org/a.png)", "", "1. one", "2. two", "", "- [x] done", "- [ ] todo", "",
    "```js\n1 < 2\n```", "", "a &amp; b &lt;c&gt; 1 < 2", "", '<p style="text-align:center;color:#333">p</p>',
  ].join("\n");
  const r = render(md);
  assert.deepEqual(r.removed, []);
  for (const s of ["<u>under</u>", 'colspan="2"', 'align="center"', "<center>", "<details open", "<strong>in</strong>",
    "<rt>hashi</rt>", 'color="red"', 'lang="br"', 'src="https://example.org/a.png"', "☑ done", "☐ todo",
    'class="language-js"', "1 &lt; 2", "text-align:center; color:#333"]) {
    assert.ok(r.html.includes(s), `${s} missing from ${r.html}`);
  }
});

test("what can run code or restyle the app is removed and listed", () => {
  const cases: [string, string[]][] = [
    ["<script>alert(1)</script>\n\nhello", ["element:script"]],
    ["hello <script>alert(1)</script>", ["element:script"]],
    ["<!-- a note -->\n\nhello", ["comment:comment"]],
    ["<style>body{display:none}</style>\n\nhello", ["element:style"]],
    ['<p onclick="x()">hello</p>', ["attribute:onclick"]],
    ["[hello](javascript:alert(1))", ["attribute:href"]],
    ['<a href=" java\nscript:alert(1)">hello</a>', ["attribute:href"]],
    ["[hello](/progress)", ["attribute:href"]],
    ["[hello](//evil.example)", ["attribute:href"]],
    ["hello ![x](data:image/svg+xml;base64,AAAA)", ["attribute:src"]],
    ['<iframe src="https://e.org"></iframe>hello', ["element:iframe"]],
    ['hello <audio src="https://e.org/a.mp3"></audio>', ["element:audio"]],
    ['<form action="https://e.org"><input name="p"></form>hello', ["element:form", "element:input"]],
    ["hello <svg><script>1</script></svg>", ["element:svg"]],
    ['<p class="fixed inset-0">hello</p>', ["attribute:class"]],
    ['<p style="position:fixed;color:red">hello</p>', ["style:position"]],
    ['<p style="background:url(https://e.org/x)">hello</p>', ["style:background"]],
    ['<p style="margin-top:-900px">hello</p>', ["style:margin-top"]],
    ['<p data-second="4">hello</p>', ["attribute:data-second"]],
    ['<body onload="x()">hello', ["element:body"]],
    ["<template><b>x</b></template>hello", ["element:template"]],
    ["hello <td>x</td>", ["element:td"]],
  ];
  for (const [md, expected] of cases) {
    const r = render(md);
    const names = [...new Set(removedNames(md))];
    for (const e of expected) assert.ok(names.includes(e), `${md}: ${e} not listed, got ${names.join()}`);
    assert.ok(r.html.includes("hello"), md);
    assert.doesNotMatch(r.html, /<script|onclick|onload|javascript:|position|url\(|fixed|<iframe|<form|<input|<audio|<svg|<style|<!--|data-second/, md);
  }
});

test("timecodes, lesson links, anchors and external links", () => {
  const r = render(
    '# 59\n\n[Deskiñ](#59) <a href="#215.5">b</a> [c](lesson:13) [d](lesson:2#3723) [e](https://e.org) [top](#59x) [f](#mont-en-dro)\n\n## Mont en-dro\n\n## Mont en-dro',
    { lessonHref: (id, s) => `/store/p/lesson/${id}${s === null ? "" : `#${s}`}` },
  );
  assert.deepEqual(r.removed, []);
  assert.deepEqual(r.links, [
    { kind: "time", second: 59, text: "Deskiñ" },
    { kind: "time", second: 215.5, text: "b" },
    { kind: "lesson", lesson: "13", second: null, text: "c" },
    { kind: "lesson", lesson: "2", second: 3723, text: "d" },
    { kind: "external", url: "https://e.org", text: "e" },
    { kind: "anchor", id: "59x", found: false, text: "top" },
    { kind: "anchor", id: "mont-en-dro", found: true, text: "f" },
  ]);
  for (const s of ['<h1 id="text-59">', 'href="#59" data-second="59" data-time="0:59"', 'data-time="3:35"', 'data-time="1:02:03"',
    'href="/store/p/lesson/2#3723"', 'href="#text-mont-en-dro"', 'id="text-mont-en-dro-1"', 'rel="noopener noreferrer nofollow"']) {
    assert.ok(r.html.includes(s), `${s} missing from ${r.html}`);
  }
});

const course = (over: Partial<CourseContent> = {}): CourseContent => ({
  plugin: "tiny", version: "1.0.0", teaches: "qtp", textLanguages: ["en"],
  lessons: [
    {
      id: "1", title: { en: "One" }, text: { en: "[a](#5) [b](lesson:2)" },
      media: { kind: "file", url: "https://e.org/1.m4a", type: "audio/mp4", duration: 10 },
      practice: { corpus: "tiny", addresses: [1, 2] },
    },
    { id: "2", title: { en: "Two" }, text: { en: "text" } },
  ],
  ...over,
});
const corpora = new Map([["tiny", new Set([1, 2])]]);
const codes = (c: unknown, k = corpora as Map<string, Set<number> | null>) => checkCourse(c, render, k).issues.map((i) => `${i.severity}:${i.code}`);

test("a good course has no issue; bad content is explained", () => {
  assert.deepEqual(codes(course()), []);
  assert.deepEqual(codes(course({ chapters: [{ before: "2", title: { en: "Two" } }, { before: "1", title: { en: "One" } }] })), []);
  const text = (en: string) => course({ lessons: [{ ...course().lessons[0]!, text: { en } }, course().lessons[1]!] });
  assert.deepEqual(codes(text("[a](#10.5)")), ["error:time-beyond-end"]);
  assert.deepEqual(codes(text("[a](lesson:9)")), ["error:unknown-lesson"]);
  assert.deepEqual(codes(text("[a](lesson:No!)")), ["error:unknown-lesson"]);
  assert.deepEqual(codes(text("[a](lesson:2#4)")), ["error:time-without-media"]);
  assert.deepEqual(codes(text("[a](#nowhere)")), ["warning:unknown-anchor"]);
  assert.deepEqual(codes(course(), new Map([["tiny", new Set([1])]])), ["error:unknown-address"]);
  assert.deepEqual(codes(course(), new Map([["tiny", null]])), ["error:unknown-corpus"]);
  assert.deepEqual(codes(course(), new Map()), ["warning:practice-unchecked"]);
  assert.deepEqual(codes(course({ textLanguages: ["en", "fr"] })), ["warning:missing-text", "warning:missing-text"]);
});

test("shape errors", () => {
  const first = (over: object) => ({ ...course(), lessons: [{ ...course().lessons[0]!, ...over }] });
  for (const [bad, code] of [
    [null, "shape"],
    [{ ...course(), home: true }, "unknown-field"],
    [{ ...course(), teaches: "Breton!" }, "shape"],
    [{ ...course(), rhythm: { every: "month" } }, "shape"],
    [{ ...course(), rhythm: { every: "day", reviewEvery: 7 } }, "unknown-field"],
    [{ ...course(), chapters: [] }, "shape"],
    [{ ...course(), chapters: [{ before: "9", title: { en: "X" } }] }, "unknown-lesson"],
    [{ ...course(), chapters: [{ before: "1", title: { en: "X" } }, { before: "1", title: { en: "Y" } }] }, "duplicate"],
    [{ ...course(), chapters: [{ before: "1", title: { fr: "X" } }] }, "shape"],
    [{ ...course(), chapters: [{ before: "1", title: {} }] }, "shape"],
    [{ ...course(), chapters: [{ before: "1", title: { en: "X" }, text: { en: "x" } }] }, "unknown-field"],
    [{ ...course(), lessons: [] }, "shape"],
    [{ ...course(), lessons: [course().lessons[1], course().lessons[1]] }, "duplicate"],
    [first({ text: { en: " " } }), "missing-text"],
    [first({ title: {} }), "shape"],
    [first({ media: { kind: "embed", url: "https://e.org", type: "audio/mp4", duration: 1 } }), "shape"],
    [first({ media: { kind: "file", url: "http://e.org/a", type: "audio/mp4", duration: 1 } }), "shape"],
    [first({ practice: { corpus: "tiny", addresses: [1, 1] } }), "duplicate"],
  ] as [unknown, string][]) {
    assert.ok(codes(bad).includes(`error:${code}`), `${JSON.stringify(bad)?.slice(0, 80)}: ${codes(bad).join()}`);
  }
});
