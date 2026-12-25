// The docs as a small site: every page is in one tab, the search, and the links from before the pages were cut into chapters.

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";
import type * as Docs from "../src/docs";
import type * as Search from "../src/docs/search";
import { headingIds, withPartLinks } from "../src/docs/render";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = fileURLToPath(new URL("../node_modules/.docs-site-test", import.meta.url));
let docs: typeof Docs & typeof Search;

before(async () => {
  const ENTRY = "virtual:docs-site";
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{ name: "docs-site-test", enforce: "pre", resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : null), load: (id) => (id === `\0${ENTRY}` ? 'export * from "/src/docs/index.ts"; export * from "/src/docs/search.ts";' : null) }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "docs.mjs" } } },
  });
  docs = (await import(pathToFileURL(`${outDir}/docs.mjs`).href)) as typeof docs;
});
after(() => rmSync(outDir, { recursive: true, force: true }));

test("every page is a chapter of one tab, with a title and a text", () => {
  const files = readdirSync(new URL("../src/docs/", import.meta.url)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  assert.deepEqual(docs.DOC_PAGES.map((p) => p.slug).sort(), files.sort());
  for (const p of docs.DOC_PAGES) assert.ok(p.markdown.length > 300 && p.title !== p.slug, p.slug);
});

test("a link made before leads to where its part went", () => {
  assert.deepEqual(docs.movedTo("plugins", "votes-which-version-is-shown"), { slug: "votes", hash: "" });
  assert.deepEqual(docs.movedTo("exercise-settings", "starting-difficulty"), { slug: "difficulty", hash: "starting-difficulty" });
  assert.deepEqual(docs.movedTo("exercise-settings", ""), { slug: "gaps", hash: "" });
  assert.deepEqual(docs.movedTo("building-a-course", "editing-in-the-app"), { slug: "editing-a-course", hash: "editing-in-the-app" });
  assert.deepEqual(docs.movedTo("exercise-settings", "saying-what-is-wrong"), { slug: "reporting", hash: "" });
  assert.equal(docs.movedTo("privacy", "deleting-everything"), null);
  assert.equal(docs.movedTo("privacy", "nowhere"), null);
  assert.equal(docs.movedTo("nothing", ""), null);
});

test("the search: all the words, without accents or case, the headings first, and the anchors of the English page", async () => {
  const fr = await docs.docPages("fr");
  const [first] = docs.searchDocs(docs.DOC_PAGES, "deleting everything");
  assert.deepEqual([first!.slug, first!.hash], ["privacy", "deleting-everything"]);
  const [en, french] = [docs.searchDocs(docs.DOC_PAGES, "starting difficulty")[0]!, docs.searchDocs(fr, "DIFFICULTE de depart")[0]!];
  assert.deepEqual([french.slug, french.hash, french.heading], [en.slug, en.hash, "La difficulté de départ"]);
  for (const f of docs.searchDocs(docs.DOC_PAGES, "orthographi volatil keyboard")) assert.fail(f.slug);
  // A page is found by its title, and opens at its top.
  const [page] = docs.searchDocs(docs.DOC_PAGES, "votes shown");
  assert.deepEqual([page!.slug, page!.hash, page!.heading], ["votes", "", ""]);
  assert.equal(docs.searchDocs(docs.DOC_PAGES, "open library")[0]!.slug, "sources");
  const found = docs.searchDocs(docs.DOC_PAGES, "worldcat");
  assert.deepEqual(found.map((f) => [f.slug, f.match]), [["sources", "WorldCat"]]);
  // A piece of the text itself, tags and entities gone.
  assert.match(found[0]!.before + found[0]!.match + found[0]!.after, /the catalogue of the world's libraries, WorldCat\. In the entry/);
  assert.deepEqual([docs.searchDocs(docs.DOC_PAGES, "a"), docs.searchDocs(docs.DOC_PAGES, "  "), docs.searchDocs(docs.DOC_PAGES, "xyzzy")], [[], [], []]);
  assert.equal(docs.searchDocs(docs.DOC_PAGES, "the").length, 20);
});

test("a link on each part, outside its text", () => {
  assert.equal(withPartLinks('<h1 id="a">A</h1><h2 id="b">B <code>c</code></h2>', 'Go "there"'),
    '<h1 id="a">A</h1><h2 id="b">B <code>c</code><a href="#b" class="part-link" aria-label="Go &quot;there&quot;"></a></h2>');
  assert.deepEqual(headingIds("# A b\n\n## C\n"), ["a-b", "c"]);
});
