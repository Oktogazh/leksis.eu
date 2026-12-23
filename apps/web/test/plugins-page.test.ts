// Plugins, which was the Store: the whole app rendered in jsdom at its new and old addresses, in
// English and in French, and no text left with the old name.
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.plugins-page-test`;
const corpus = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n")
    .map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const english = corpus("en.jsonl");
const labels = new Map(english.map((l) => [l.address, l.label!]));
const french = Object.fromEntries(corpus("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const OLD_NAME = /\bstores?\b|\bboutiques?\b/i;

test("no text of the interface or of the docs says store or boutique", () => {
  for (const { label, text } of english) assert.doesNotMatch(text, OLD_NAME, label);
  for (const [label, text] of Object.entries(french)) assert.doesNotMatch(text, OLD_NAME, label);
  const docs = new URL("../src/docs/", import.meta.url);
  for (const file of readdirSync(docs).filter((f) => f.endsWith(".md"))) assert.doesNotMatch(readFileSync(new URL(file, docs), "utf-8"), OLD_NAME, file);
});

const PLUGIN = {
  key: "br-fluens", title: "Le breton en 3 mois", summary: "Kentelioù", ownerDID: "did:plc:x", visibility: "public", price: null, certified: true, course: null,
  corpora: [{ key: "br-fluens", title: "Frazennoù", summary: "", licence: null, version: "1.0.0", addresses: 10, sourceLanguage: "br", languages: ["br", "fr"], certified: true }],
};
let down = false;
const answers: Record<string, unknown> = { "/corpora/plugins": { plugins: [PLUGIN] }, "/corpora/plugins/br-fluens": PLUGIN };

type Page = {
  App: unknown;
  ThemeProvider: unknown;
  normalizeLegacyRoutes: () => void;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => undefined;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string) => {
    const body = down ? undefined : answers[url.replace(/^\/api/, "")];
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  // Vite compiles the app; the account is nobody's.
  const ENTRY = "virtual:app";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { normalizeLegacyRoutes } from "/src/lib/routes.ts"; export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => ({ status: "disconnected", did: null, agent: null, profile: null });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "plugins-page-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  // Vite set it to "production", where React has no `act`.
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/app.mjs`).href)) as Page;
  for (const [key, text] of Object.entries(french)) page.i18n.addResource("fr", "translation", key, text);
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});

const wait = () => page.act(() => new Promise((r) => setTimeout(r, 60)));
const main = () => dom.window.document.querySelector("main")!;
/** The app loaded at this address, as from a link. */
async function load(address: string, language: string) {
  await page.act(async () => root?.unmount());
  dom.window.history.replaceState(null, "", address);
  page.normalizeLegacyRoutes();
  await page.i18n.changeLanguage(language);
  root = page.createRoot(dom.window.document.querySelector("#root")!);
  await page.act(async () => root!.render(page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) })));
  await wait();
  return main().innerHTML;
}
const shown = () => dom.window.location.pathname + dom.window.location.search;

for (const [language, title] of [["en", "Plugins"], ["fr", "Extensions"]] as const) {
  test(`${language}: old addresses open the same pages, and every link has the new address`, async () => {
    for (const [now, old, heading] of [["/plugins", "/store", title], ["/plugins/br-fluens?a=1", "/store/br-fluens?a=1", PLUGIN.title]] as const) {
      const expected = await load(now, language);
      assert.equal(main().querySelector("h1")!.textContent, heading);
      assert.equal(await load(old, language), expected);
      assert.equal(shown(), now);
      assert.match(dom.window.document.title, new RegExp(`${title} · Leksis$`));
      const body = dom.window.document.body;
      assert.doesNotMatch(body.textContent!, OLD_NAME);
      assert.deepEqual([...body.querySelectorAll("a")].map((a) => a.getAttribute("href")!).filter((h) => h.startsWith("/store")), []);
      assert.ok(body.querySelector('a[href="/plugins"]'));
    }
  });

  test(`${language}: the error when the plugins do not load`, async () => {
    down = true;
    try {
      await load("/plugins", language);
    } finally {
      down = false;
    }
    assert.ok(main().textContent!.includes(language === "en" ? "Could not load the plugins:" : "Les extensions n’ont pas pu être chargées"));
    assert.doesNotMatch(main().textContent!, OLD_NAME);
  });
}

test("an old address left in the browser's history still opens its page", async () => {
  await load("/plugins", "en");
  await page.act(async () => {
    dom.window.history.pushState(null, "", "/store/br-fluens");
    dom.window.dispatchEvent(new dom.window.PopStateEvent("popstate"));
  });
  await wait();
  assert.equal(main().querySelector("h1")!.textContent, PLUGIN.title);
});
