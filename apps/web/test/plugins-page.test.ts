// Plugins, which was the Store: the whole app rendered in jsdom at its new and old addresses, in
// English and in French, and no text left with the old name.
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { corpusPath, editPath } from "../src/lib/routes";
import { namesAsInChrome } from "./chrome-names";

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
  key: "br-fluens", title: "Le breton en 3 mois", summary: "Kentelioù", ownerDID: "did:plc:x", visibility: "public", price: null, course: null,
  corpora: [{ key: "br-fluens", title: "Frazennoù", summary: "", licence: null, version: "1.0.0", addresses: 10, sourceLanguage: "br", languages: ["br", "fr"] }],
};
let down = false;
/** What the owner changed, and what the server says of it. */
let puts: [string, unknown][] = [];
let putAnswer: unknown;
const counts = (translated: number, toVerify: number, toTranslate = 0) => ({ translated, toVerify, toTranslate, disputed: 0 });
/** The app's own corpus, as leksis.eu has it: withdrawn sentences and plural forms make three numbers. */
const INTERFACE = {
  corpus: { key: "leksis-interface", title: "Leksis interface", summary: "", licence: null, citation: "", version: "1.16.0", addresses: 1610, sourceLanguage: "en", languages: ["en", "fr"], purpose: "reference", closed: false },
  plugin: { key: "leksis-interface", title: "Leksis interface", ownerDID: "did:plc:x", visibility: "public", price: null },
  editions: [{ language: "en", counts: counts(1444, 0), completion: 100 }, { language: "fr", counts: counts(1, 1482), completion: 0.1 }], browsable: true,
};
const FLORES = { ...INTERFACE, corpus: { ...INTERFACE.corpus, key: "flores200", addresses: 2010 }, editions: ["en", "ace"].map((language) => ({ language, counts: counts(2009, 0), completion: 100 })) };
const answers: Record<string, unknown> = {
  "/corpora/leksis-interface": INTERFACE, "/corpora/flores200": FLORES,
  "/corpora/plugins": { plugins: [PLUGIN] }, "/corpora/plugins/br-fluens": PLUGIN };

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
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    if (init?.method === "PUT") {
      puts.push([url, JSON.parse(init.body as string)]);
      return new Response(JSON.stringify(putAnswer ?? { error: "no such account" }), { status: putAnswer ? 200 : 404 });
    }
    const body = down ? undefined : answers[url.replace(/^\/api/, "")];
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  // Vite compiles the app; the account is nobody's.
  const ENTRY = "virtual:app";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { normalizeLegacyRoutes } from "/src/lib/routes.ts"; export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.session ?? { status: "disconnected", did: null, agent: null, profile: null };`,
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

  test(`${language}: the stars of a course: the mean and the number, on its card and its page; the number alone while there are few`, async () => {
    const key = "/corpora/plugins/br-fluens";
    try {
      for (const [rating, said] of [[null, null], [{ count: 1, mean: null }, language === "fr" ? "1 avis" : "1 rating"], [{ count: 12, mean: 4 }, language === "fr" ? "★ 4,0 · 12 avis" : "★ 4.0 · 12 ratings"]] as const) {
        const rated = { ...PLUGIN, rating };
        Object.assign(answers, { [key]: rated, "/corpora/plugins": { plugins: [rated] } });
        for (const address of ["/plugins", "/plugins/br-fluens"]) {
          await load(address, language);
          const text = main().textContent!;
          if (said) assert.ok(text.includes(said), text);
          else assert.doesNotMatch(text, /★|avis|rating/);
          assert.ok(!main().querySelector("[aria-pressed]"), "nobody rates without following the course");
        }
      }
    } finally {
      Object.assign(answers, { [key]: PLUGIN, "/corpora/plugins": { plugins: [PLUGIN] } });
    }
  });

  test(`${language}: "Play this plugin" plays that plugin, a course's too`, async () => {
    const plays = () => [...main().querySelectorAll("a")].map((a) => a.getAttribute("href")!).filter((h) => h.startsWith("/?"));
    await load("/plugins/br-fluens", language);
    assert.deepEqual(plays(), ["/?study=br&plugin=br-fluens"]);
  });

  test(`${language}: Play comes first, then Translate, in the menu and at the top`, async () => {
    await load("/plugins", language);
    const links = (within: string) => [...dom.window.document.querySelectorAll(`${within} a`)].map((x) => x.getAttribute("href"));
    assert.deepEqual(links("header nav"), ["/", "/translate"]);
    assert.deepEqual(links(".xl\\:block nav"), ["/", "/translate", "/progress", "/leaderboards", "/activity", "/plugins", "/teach", "/docs", "/dictionary"]);
    assert.deepEqual([...dom.window.document.querySelectorAll(".xl\\:block nav ul")].map((ul) => ul.children.length), [2, 6, 1], "a line between them");
  });

  test(`${language}: sharing: the phone's sheet, else the link copied, else the link shown`, async () => {
    const said = (key: string) => (language === "fr" ? french[key]! : english.find((l) => l.label === key)!.text);
    const nav = dom.window.navigator;
    const has = (name: string, value: unknown) => Object.defineProperty(nav, name, { value, configurable: true });
    const matchMedia = dom.window.matchMedia;
    const press = async () => {
      const button = [...main().querySelectorAll("button")].find((b) => b.textContent === said("share.button"))!;
      await page.act(async () => void button.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
      await wait();
      return main().querySelector("[role=status]")!.textContent;
    };
    const url = "https://leksis.test/plugins/br-fluens";
    try {
      await load("/plugins/br-fluens", language);
      assert.equal(await press(), said("share.refused"), "a browser without a clipboard");
      assert.equal(main().querySelector<HTMLInputElement>("input[readonly]")!.value, url);
      const copied: string[] = [];
      has("clipboard", { writeText: async (text: string) => void copied.push(text) });
      const sheet: unknown[] = [];
      has("share", async (what: unknown) => void sheet.push(what));
      assert.equal(await press(), said("share.copied"), "a computer copies, also when it has a sheet");
      assert.equal(main().querySelector("input[readonly]"), null);
      assert.deepEqual([copied, sheet], [[url], []]);
      dom.window.matchMedia = ((query: string) => ({ matches: query.includes("coarse"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
      assert.equal(await press(), "");
      assert.deepEqual([copied, sheet], [[url], [{ title: PLUGIN.title, url }]], "a title and an address, nothing about the person");
      has("share", async () => Promise.reject(Object.assign(new Error("closed"), { name: "AbortError" })));
      assert.equal(await press(), "", "a sheet closed is not a failure");
      assert.equal(copied.length, 1);
    } finally {
      dom.window.matchMedia = matchMedia;
      has("clipboard", undefined);
      has("share", undefined);
    }
  });

  test(`${language}: the menu closed, the focus is on its button, also when the click did not give it, as in Safari`, async () => {
    await load("/plugins", language);
    const { document, Event, MouseEvent, HTMLDialogElement } = dom.window;
    // jsdom has the element, not its methods.
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event("close")); };
    const button = document.querySelector<HTMLElement>("header button[aria-haspopup=dialog]")!;
    await page.act(async () => void button.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    assert.ok(document.activeElement === document.body);
    await page.act(async () => document.querySelector("dialog")!.close());
    assert.ok(!document.querySelector("dialog"));
    assert.ok(document.activeElement === button);
  });

  test(`${language}: "Log in" from the menu, given up: the focus is on the menu's button, also as in Safari`, async () => {
    await load("/plugins", language);
    const { document, Event, KeyboardEvent, MouseEvent, HTMLDialogElement } = dom.window;
    HTMLDialogElement.prototype.showModal = function () { this.open = true; };
    // As in a browser, the event comes later.
    HTMLDialogElement.prototype.close = function () { this.open = false; setTimeout(() => this.dispatchEvent(new Event("close"))); };
    const click = (el: Element) => page.act(async () => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));
    const button = document.querySelector<HTMLElement>("header button[aria-haspopup=dialog]")!;
    await click(button);
    await click([...document.querySelectorAll("dialog button")].at(-1)!);
    await wait();
    assert.ok(!document.querySelector("dialog"));
    assert.ok(document.activeElement === document.querySelector("#handle"));
    await page.act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    assert.ok(!document.querySelector("#handle"));
    assert.ok(document.activeElement === button);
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

const digits = (s: string) => s.replace(/(\d)[\s,\u00a0\u202f](?=\d)/g, "$1");

for (const language of ["en", "fr"] as const) {
  test(`${language}: the corpus's page and its French table count the same sentences`, async () => {
    await load(corpusPath("leksis-interface"), language);
    const overview = digits(main().textContent!);
    assert.match(overview, language === "fr" ? /De 1444 à 1483 phrases, selon la langue/ : /1444 to 1483 sentences, depending on the language/);
    assert.doesNotMatch(overview, /1610/);
    await load(corpusPath("leksis-interface", "fr"), language);
    assert.match(digits(main().textContent!), /1483/);
    await load(corpusPath("flores200"), language);
    assert.match(digits(main().textContent!), language === "fr" ? /2009 phrases, les mêmes/ : /2009 sentences, the same/);
  });

  test(`${language}: the corpus's own language has the same buttons as the others: write what is missing, else judge`, async () => {
    const said = (key: string) => (language === "fr" ? french[key]! : english.find((l) => l.label === key)!.text);
    const buttons = () => [...main().querySelectorAll("a")].filter((a) => a.getAttribute("href")!.startsWith("/translate/")).map((a) => [a.textContent, a.getAttribute("href")]);
    const before = INTERFACE.editions;
    try {
      // As leksis.eu had them: every text written, none judged.
      INTERFACE.editions = [{ language: "en", counts: counts(0, 1444), completion: 0 }, { language: "fr", counts: counts(1, 1482), completion: 0.1 }];
      const judge = (l: string) => [said("translating.judge"), `/translate/${l}/judge?corpus=leksis-interface`];
      await load(corpusPath("leksis-interface"), language);
      assert.deepEqual(buttons().sort(), [judge("en"), judge("fr")]);
      for (const l of ["en", "fr"]) {
        await load(corpusPath("leksis-interface", l), language);
        assert.deepEqual(buttons(), [judge(l)]);
        assert.equal(main().querySelectorAll("[role=group] button").length, 4, "the same lists");
        assert.equal(main().textContent!.includes(said("corpusView.source")), l === "en");
      }
      INTERFACE.editions = [{ language: "en", counts: counts(1444, 0), completion: 100 }, { language: "fr", counts: counts(1400, 0, 83), completion: 94 }];
      await load(corpusPath("leksis-interface"), language);
      assert.deepEqual(buttons().sort(), [judge("en"), [said("store.translate"), "/translate/fr/write?corpus=leksis-interface"]].sort(), "all verified: still to judge");
    } finally {
      INTERFACE.editions = before;
    }
  });

  test(`${language}: whose a plugin is, the levels and difficulties of its corpora; its owner changes the levels and who edits`, async () => {
    const said = (key: string, values: Record<string, string> = {}) => Object.entries(values).reduce((s, [k, v]) => s.replace(`{{${k}}}`, v), language === "fr" ? french[key]! : english.find((l) => l.label === key)!.text);
    const [OWNER, HELPER] = [`did:plc:${"o".repeat(18)}abcdef`, `did:plc:${"h".repeat(18)}uvwxyz`];
    const difficulties = { graded: 8, sentences: 10, lowest: 0, highest: 260 };
    const corpora = [{ ...PLUGIN.corpora[0]!, levels: { from: 100, to: 500 }, difficulties }];
    const plugin = { ...PLUGIN, ownerDID: OWNER, maintainers: [HELPER], corpora };
    const before = { "/corpora/plugins": answers["/corpora/plugins"], "/corpora/plugins/br-fluens": PLUGIN, "/corpora/flores200": FLORES };
    const setValue = (el: HTMLInputElement, value: string) => page.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    const press = async (label: string) => {
      const b = [...main().querySelectorAll("button")].find((x) => x.textContent === label);
      assert.ok(b, label);
      await page.act(async () => b.click());
      await wait();
    };
    const range = said("corpusLevels.range", { from: "100", to: "500" });
    const graded = said("corpusLevels.some", { range: said("corpusLevels.range", { from: "0", to: "260" }), graded: "8", sentences: "10" });
    try {
      Object.assign(answers, {
        "/corpora/plugins": { plugins: [plugin] }, "/corpora/plugins/br-fluens": plugin,
        "/corpora/flores200": { ...FLORES, corpus: { ...FLORES.corpus, purpose: "learning", levels: { from: 100, to: 500 }, difficulties, difficultyBands: [{ label: "A1", from: 0, to: 90 }] }, plugin: { ...FLORES.plugin, ownerDID: OWNER, maintainers: [HELPER] } },
      });
      await load("/plugins", language);
      assert.ok(main().textContent!.includes(`${said("pluginPeople.owner")} …abcdef`));
      assert.ok(!main().querySelector("a a"), "no link within the card's");
      await load("/plugins/br-fluens", language);
      for (const x of [range, graded, "…abcdef", "…uvwxyz"]) assert.ok(main().textContent!.includes(x), x);
      assert.ok(!main().textContent!.includes(said("pluginPeople.title")), "a visitor changes nothing");
      await load(corpusPath("flores200"), language);
      for (const x of [range, graded, said("corpusLevels.band", { name: "A1", from: "0", to: "90" })]) assert.ok(main().textContent!.includes(x), x);
      assert.ok(!main().textContent!.includes(said("corpusLevels.change")));

      const agent = { com: { atproto: { server: { getServiceAuth: async () => ({ data: { token: "t" } }) } } } };
      const as = (did: string) => Object.assign(globalThis, { session: { status: "connected", did, agent, profile: null } });
      as(HELPER);
      await load(corpusPath("flores200"), language);
      await press(said("corpusLevels.change"));
      const [from, to] = [...main().querySelectorAll<HTMLInputElement>("input[type=number]")];
      assert.deepEqual([from!.value, to!.value], ["100", "500"]);
      await setValue(to!, "50");
      await press(said("corpusLevels.save"));
      assert.equal(puts.length, 0);
      assert.equal(main().querySelector("[role=alert]")!.textContent, said("corpusLevels.invalid", { max: "4000" }));
      await setValue(to!, "600");
      putAnswer = { levels: { from: 100, to: 600 } };
      await press(said("corpusLevels.save"));
      assert.deepEqual(puts, [["/api/corpora/flores200/levels", { levels: { from: 100, to: 600 } }]]);
      assert.ok(main().textContent!.includes(said("corpusLevels.range", { from: "100", to: "600" })));
      await load("/plugins/br-fluens", language);
      assert.ok(!main().textContent!.includes(said("pluginPeople.title")), "whoever edits does not choose who does");

      as(OWNER);
      puts = [];
      await load("/plugins/br-fluens", language);
      const field = main().querySelector<HTMLInputElement>("#maintainers ~ form input")!;
      await setValue(field, "@nobody.test");
      putAnswer = undefined;
      await press(said("pluginPeople.add"));
      assert.ok(main().querySelector("#maintainers ~ [role=alert]")!.textContent!.includes(said("serverErrors.known.noSuchAccount")));
      putAnswer = { maintainers: [] };
      await press(said("pluginPeople.remove"));
      assert.deepEqual(puts, [["/api/corpora/plugins/br-fluens/maintainers", { maintainers: [HELPER, "nobody.test"] }], ["/api/corpora/plugins/br-fluens/maintainers", { maintainers: [] }]]);
      assert.ok(!main().textContent!.includes("…uvwxyz"));
    } finally {
      Object.assign(answers, before);
      Object.assign(globalThis, { session: undefined });
      puts = [];
      putAnswer = undefined;
    }
  });

  test(`${language}: with Chrome's names, a language to add shows its name, also when typed by its code`, async () => {
    const restore = namesAsInChrome();
    try {
      await load(corpusPath("leksis-interface"), language);
      for (const [typed, shown] of [
        ["ace", language === "fr" ? "Aceh ace" : "Acehnese ace"],
        ["kw", language === "fr" ? "Kernewek cornique kw" : "Kernewek Cornish kw"],
        ["cornique", "Kernewek cornique kw"],
      ] as const) {
        const field = main().querySelector<HTMLInputElement>("input[type=search]")!;
        await page.act(async () => {
          Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(field, typed);
          field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
        });
        for (let i = 0; i < 6; i++) await wait();
        assert.ok([...main().querySelectorAll("li p")].some((p) => p.textContent === shown), `${typed}: ${main().querySelector("li p")?.textContent}`);
      }
    } finally {
      restore();
    }
  });

  test(`${language}: the browser's titles of the docs and of the editor, for a visitor`, async () => {
    const said = (key: string) => (language === "fr" ? french[key]! : english.find((l) => l.label === key)!.text);
    const docs = new URL("../src/docs/", import.meta.url);
    for (const file of readdirSync(docs).filter((f) => f.endsWith(".md"))) {
      const slug = file.slice(0, -3);
      await load(`/docs/${slug}`, language);
      assert.equal(dom.window.document.title, `${said(`docs.titles.${slug}`)} · ${said("nav.docs")} · Leksis`);
      if (language === "en") assert.equal(readFileSync(new URL(file, docs), "utf-8").split("\n")[0], `# ${said(`docs.titles.${slug}`)}`);
    }
    for (const address of [editPath("br-fluens"), editPath("br-fluens", "1")]) {
      await load(address, language);
      assert.equal(dom.window.document.title, `${said("editor.title")} · Leksis`, address);
    }
  });
}
