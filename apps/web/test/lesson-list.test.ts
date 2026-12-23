// The editor's list of lessons, rendered in jsdom: the name a new lesson is offered, and those it may not take.
import { rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";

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
/** `known`: the lessons the server listed at the last reading. */
async function show(lists: { order: string[]; known?: string[]; removed?: string[]; retired?: string[] }) {
  order = lists.order;
  const known = new Map((lists.known ?? lists.order).map((id) => [id, { id, title: {}, languages: [], duration: null, practice: null, changed: false }]));
  await page.act(async () =>
    root.render(page.createElement(page.LessonList, {
      plugin: "p", order, known, titleOf: (l: string) => l, removed: lists.removed ?? [], retired: lists.retired ?? [], onChange: (next: string[]) => (order = next),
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
