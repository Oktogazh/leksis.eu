// The editor's list of lessons, rendered in jsdom: the name a new lesson is offered, and those it may not take.
import { rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { dragOver, fromRows, lessonGroups, step, toRows } from "../src/lib/chapters";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.lesson-list-test`;
type Page = {
  LessonList: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]>;

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  for (const [k, value] of Object.entries({ window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, IS_REACT_ACT_ENVIRONMENT: true }))
    Object.defineProperty(globalThis, k, { value, configurable: true });
  const ENTRY = "virtual:lesson-list";
  // The account is nobody's: the real login client would keep the process alive.
  const virtual: Record<string, string> = {
    [ENTRY]: `import "/src/i18n/index.ts"; export { LessonList } from "/src/components/editor/LessonList.tsx"; export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => ({ status: "disconnected", did: null, agent: null, profile: null });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "lesson-list-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "list.mjs" } } },
  });
  // Vite set it to "production", where React has no `act`.
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/list.mjs`).href)) as Page;
  root = page.createRoot(w.document.querySelector("#root")!);
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});

const $ = <T extends Element>(selector: string) => dom.window.document.querySelector<T>(selector)!;
let order: string[];
let chapters: { before: string; title: Record<string, string> }[] = [];
/** `known`: the lessons the server listed at the last reading. */
async function show(lists: { order: string[]; chapters?: typeof chapters; known?: string[]; removed?: string[]; retired?: string[] }) {
  order = lists.order;
  chapters = lists.chapters ?? [];
  const known = new Map((lists.known ?? lists.order).map((id) => [id, { id, title: {}, languages: [], duration: null, practice: null, changed: false }]));
  await page.act(async () =>
    root.render(page.createElement(page.LessonList, {
      plugin: "p", order, chapters, language: "fr", languages: ["fr"], known, titleOf: (l: string) => l, removed: lists.removed ?? [], retired: lists.retired ?? [], onChange: (next: { lessons: string[]; chapters: typeof chapters }) => ((order = next.lessons), (chapters = next.chapters)),
    })),
  );
}
const offered = () => $<HTMLInputElement>("form input").value;
const type = (text: string) =>
  page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call($("form input"), text);
    $("form input").dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
const add = () => page.act(async () => $<HTMLButtonElement>("form button").click());
const refused = () => $<HTMLButtonElement>("form button").disabled;

test("the name offered is after the highest ever used", async () => {
  await show({ order: ["1", "2"] });
  assert.equal(offered(), "3");
  await show({ order: ["1", "2"], retired: ["7", "verbs"] });
  assert.equal(offered(), "8");
  await show({ order: ["1", "2"], retired: ["3"], removed: ["4"] });
  assert.equal(offered(), "5");
  // Taken out a moment ago: the server has not been read again.
  await show({ order: ["1", "2"], known: ["1", "2", "3"] });
  assert.equal(offered(), "4");
  await add();
  assert.deepEqual(order, ["1", "2", "4"]);
});

test("a deleted lesson's name is refused; one taken out since the last publication comes back, and the page says so", async () => {
  await show({ order: ["1"], removed: ["2"], retired: ["3"] });
  await type("3");
  assert.ok(refused());
  assert.match($("form").textContent!, /A deleted lesson had this name/);
  await type("2");
  assert.ok(!refused());
  assert.match($("form").textContent!, /brings that lesson back/);
  await add();
  assert.deepEqual(order, ["1", "2"]);
});

const A = { before: "1", title: { fr: "A" } };
const B = { before: "3", title: { fr: "B" } };
/** "A 1 2 B 3 4": the rows as one line. */
const line = (rows: ReturnType<typeof toRows> | null) => rows && rows.map((r) => (r.kind === "lesson" ? r.id : r.title.fr)).join(" ");

test("moving: a chapter is a step on the way, and none is ever left empty", () => {
  const rows = toRows(["1", "2", "3", "4"], [B, A]);
  assert.equal(line(rows), "A 1 2 B 3 4");
  const go = (what: string, by: -1 | 1, from = rows) => line(step(from, line(from)!.split(" ").indexOf(what), by));
  assert.equal(go("3", -1), "A 1 2 3 B 4");
  assert.equal(go("2", 1), "A 1 B 2 3 4");
  assert.equal(go("B", 1), "A 1 2 3 B 4");
  assert.equal(go("A", -1), null);
  assert.equal(go("4", 1), null);
  const alone = toRows(["1", "2", "3"], [A, { ...B, before: "2" }, { before: "3", title: { fr: "C" } }]);
  assert.equal(line(alone), "A 1 B 2 C 3");
  assert.equal(go("2", 1, alone), "A 1 C 3 B 2", "the only lesson of a chapter takes it along");
  assert.equal(go("2", -1, alone), "B 2 A 1 C 3");
  assert.equal(go("B", 1, alone), null);
  assert.equal(go("3", 1, alone), null);
  assert.equal(line(dragOver(rows, "1", "4")), "A 2 B 3 4 1");
  assert.equal(line(dragOver(rows, "4", "3")), "A 1 2 B 4 3");
  assert.equal(line(dragOver(alone, "3", "1")), "C 3 A 1 B 2");
  // Every move keeps every lesson and every chapter.
  for (const all of [rows, alone]) all.forEach((_, i) => ([-1, 1] as const).forEach((by) => {
    const next = step(all, i, by);
    if (next) assert.equal(line(toRows(fromRows(next).lessons, fromRows(next).chapters)), line(next));
    if (next) assert.equal(next.length, all.length);
  }));
});

test("the lessons under their chapters, with their numbers", () => {
  const l = ["1", "2", "3"].map((id) => ({ id }));
  assert.deepEqual(lessonGroups(l, null), [{ title: null, from: 1, lessons: l }]);
  assert.deepEqual(lessonGroups(l, [B]).map((g) => [g.title?.fr, g.from, g.lessons.length]), [[undefined, 1, 2], ["B", 3, 1]]);
});

test("chapters in the editor: added before a lesson, named, removed; a lesson removed gives its chapter to the next", async () => {
  const button = (name: RegExp) => [...dom.window.document.querySelectorAll<HTMLButtonElement>("ol button")].find((b) => name.test(b.getAttribute("aria-label") ?? ""))!;
  const press = (name: RegExp) => page.act(async () => button(name).click());
  await show({ order: ["1", "2", "3"] });
  await press(/^Add a chapter before 2$/);
  assert.deepEqual([order, chapters], [["1", "2", "3"], [{ before: "2", title: {} }]]);
  await show({ order, chapters });
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call($("ol input"), "Sizhun 1");
    $("ol input").dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  assert.deepEqual(chapters, [{ before: "2", title: { fr: "Sizhun 1" } }]);
  await show({ order, chapters });
  await press(/^Remove 2$/);
  await page.act(async () => $<HTMLButtonElement>("[role=alertdialog] button").click());
  assert.deepEqual([order, chapters], [["1", "3"], [{ before: "3", title: { fr: "Sizhun 1" } }]]);
  await show({ order, chapters });
  await press(/^Remove the chapter Sizhun 1/);
  assert.deepEqual([order, chapters], [["1", "3"], []]);
});
