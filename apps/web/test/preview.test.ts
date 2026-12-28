// The learners' view of a draft (PreviewPage) in jsdom, in English and in French: the learners' own pages
// on the draft, marked as a preview, nothing kept anywhere, and the way back to the editor.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { learnerTarget } from "@leksis/types";
import en from "../src/i18n/locales/en.json";
import { sectionFromLocation } from "../src/lib/routes";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.preview-test`;
const corpus = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(corpus("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(corpus("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const PLUGIN = "p1";
const summary = (id: string, title: Record<string, string>, duration: number | null, sentences: number) => ({ id, title, duration, sentences });
const LESSONS = [summary("1", { fr: "Leçon brouillon" }, 60, 2), summary("2", {}, null, 0)];
const COURSE = {
  plugin: PLUGIN, title: { fr: "Cours brouillon" }, pluginTitle: "Cours brouillon", description: { fr: "Une description de brouillon." },
  teaches: "br", textLanguages: ["fr"], rhythm: { every: "day" }, version: "1.0.1", revision: 1, lessons: LESSONS,
};
const lessonView = (i: number) => ({
  id: LESSONS[i]!.id, title: LESSONS[i]!.title, text: { fr: "Texte de brouillon, [demat](#10), [la suite](lesson:2)." },
  media: i ? null : { kind: "file", url: "https://media.test/a.mp3", type: "audio/mpeg", duration: 60 },
  practice: i ? null : { corpus: "c", addresses: [1, 2] }, position: i + 1, previous: LESSONS[i - 1] ?? null, next: LESSONS[i + 1] ?? null,
  course: { plugin: PLUGIN, title: COURSE.title, pluginTitle: COURSE.pluginTitle, teaches: "br", textLanguages: ["fr"], rhythm: COURSE.rhythm, lessons: 2 },
});
const rating = (r: number) => ({ r, rd: 90, vol: 0.06 });
const SENTENCE = "Bremañ em eus c'hoant deskiñ.";
const next = {
  item: { kind: "segment", key: "k1", language: "br", text: SENTENCE, origin: { corpus: "c", address: 1 }, difficulty: null },
  gap: { id: "word-part:17-21", kind: "word-part", start: 17, end: 21, answers: ["oant"], rating: rating(learnerTarget(300)), stored: true },
  hint: { language: "fr", text: "Maintenant j’ai envie d’apprendre." }, learner: { rating: rating(300), plays: 0 },
};
const FIELDS = { title: COURSE.title, description: COURSE.description, teaches: "br", textLanguages: ["fr", "en"], lessons: ["1", "2"] };
const VIEW = {
  plugin: PLUGIN, pluginTitle: "Cours publié", published: { revision: 1, version: "1.0.0", publishedAt: "2026-12-01T00:00:00Z", source: "app" }, fields: FIELDS, tag: "t1",
  lessons: LESSONS.map((l) => ({ ...l, languages: ["fr"], practice: null, changed: true })), changed: true,
};

let asked: { method: string; path: string; body?: unknown }[] = [];
let refused: { status: number; error: string } | null = null;
const NONE = { added: [], removed: [], changed: [], moved: false, fields: [] };
const published = (revision: number, changes: unknown) => ({ revision, version: `1.0.${revision}`, publishedAt: "2026-12-01T10:00:00Z", changes });
const VERSIONS = {
  pluginTitle: "Cours publié", changed: false, tag: "w1",
  versions: [published(3, { ...NONE, removed: ["2"], fields: ["title"] }), published(2, { ...NONE, changed: Array.from({ length: 15 }, (_, i) => `${i + 1}`), moved: true }), published(1, null)],
};
let versions = VERSIONS;
/** The page of a lesson that is closed for whoever asks. */
let withCourse = false;
let closedWhy: "account" | "add" | null = null;
/** The account that asks is the owner of the plugin: nothing is closed to it. */
let asksAsOwner = false;
let restored: { status: number; body: unknown } = { status: 200, body: { changed: true } };
/** A course started in the app and never published. */
const DRAFT = { ...VIEW, plugin: "p2", pluginTitle: "Cours neuf", published: null, fields: { ...FIELDS, title: { fr: "Cours neuf" }, lessons: [] }, lessons: [], tag: "n1" };
/** Lesson 1 with a recording, once a test asks for it. */
let recorded: Record<string, unknown> | null = null;
/** Logging in alone tells the server whose session this is: not the preview's doing. */
const linking = (a: { path: string }) => ["/learn/sessions", "/learn/me", "/learn/me/account"].includes(a.path);
let own: { mayStart: boolean; unpublished: unknown[]; published: unknown[] } = { mayStart: true, unpublished: [], published: [] };
let started: { status: number; body: unknown } = { status: 201, body: { plugin: "p2" } };
function answer(path: string): unknown {
  if (path === "/editor") return own;
  if (path === "/editor/p2") return DRAFT;
  if (path === "/editor/p2/check") return { tag: "n2", version: "1.0.0", issues: [], removed: [] };
  if (path === "/editor/p2/delete") return {};
  if (path === "/editor/p2/versions") return { pluginTitle: "Cours neuf", changed: true, tag: "n2", versions: [] };
  if (path === `/editor/${PLUGIN}/versions`) return versions;
  if (path.endsWith("?revision=2")) return answer(path.slice(0, -"?revision=2".length));
  if (path === `/editor/${PLUGIN}/preview`) return COURSE;
  if (path === `/editor/${PLUGIN}/preview/lessons/1`) return lessonView(0);
  if (path === `/editor/${PLUGIN}/preview/lessons/2`) return lessonView(1);
  if (path === `/editor/${PLUGIN}/preview/next`) return next;
  if (path === `/editor/${PLUGIN}`) return VIEW;
  if (path === `/editor/${PLUGIN}/lessons/1` && recorded) return { lesson: recorded, tag: "t3" };
  if (path === `/editor/${PLUGIN}/lessons/1`) return { lesson: { id: "1", title: LESSONS[0]!.title, text: { fr: "Texte de brouillon.", en: "A draft text." } }, tag: "t2" };
  if (path === `/editor/${PLUGIN}/sentences`) return { language: "br", corpora: [] };
  if (path === `/courses/${PLUGIN}`) return COURSE;
  if (path === `/courses/${PLUGIN}/lessons/1`) return lessonView(0);
  if (path === `/courses/${PLUGIN}/lessons/2`) return { ...lessonView(1), sentences: 2 };
  if (path === `/corpora/plugins/${PLUGIN}`) return { key: PLUGIN, title: "Cours brouillon", summary: "", ownerDID: "did:plc:x", visibility: "public", price: null, course: withCourse ? { teaches: "br", lessons: 2, textLanguages: ["fr"], title: null } : null, corpora: [] };
  if (path === "/corpora/c") {
    return {
      corpus: { key: "c", title: "Frazennoù", summary: "", licence: null, citation: "", version: "1.0.0", addresses: 2, sourceLanguage: "br", languages: ["br"], purpose: "learning", closed: false },
      plugin: { key: PLUGIN, title: "Cours brouillon", ownerDID: "did:plc:x", visibility: "public", price: null },
      editions: [{ language: "br", counts: { translated: 2, toVerify: 0, toTranslate: 0, disputed: 0 }, completion: 100 }], browsable: true,
    };
  }
  if (path === "/corpora/languages") return { languages: [{ language: "uk", segments: 60 }] };
  return undefined;
}

type Page = {
  App: unknown; ThemeProvider: unknown; StrictMode: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;
const agent = { com: { atproto: { server: { getServiceAuth: async () => ({ data: { token: "a.b.c" } }) }, repo: { getRecord: async () => Promise.reject(new Error("no account in this test")) } } } };
const OWNER = { status: "connected", did: "did:plc:owner", handle: "owner.test", agent, profile: { interfaceLanguage: "en" } };
const NOBODY = { status: "disconnected", did: null, handle: null, agent: null, profile: null };
const OTHER = { ...OWNER, did: "did:plc:other", handle: "other.test" };
const session = (s: unknown) => Object.defineProperty(globalThis, "testSession", { value: s, configurable: true });

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = ((_x: number, y: number) => Object.defineProperty(w, "scrollY", { value: y, configurable: true })) as typeof w.scrollTo;
  w.HTMLElement.prototype.scrollTo = () => undefined;
  w.HTMLMediaElement.prototype.load = () => undefined;
  w.HTMLMediaElement.prototype.pause = () => undefined;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const path = url.replace(/^\/api/, "");
    asked.push({ method: init?.method ?? "GET", path, ...(init?.body ? { body: JSON.parse(init.body as string) } : {}) });
    if (refused && path.startsWith("/editor/")) return new Response(JSON.stringify({ error: refused.error }), { status: refused.status });
    if (path === `/editor/${PLUGIN}/restore`) return new Response(JSON.stringify(restored.body), { status: restored.status });
    if (path === "/editor" && init?.method === "POST") return new Response(JSON.stringify(started.body), { status: started.status });
    if (closedWhy && path === `/courses/${PLUGIN}/lessons/2` && !(asksAsOwner && new Headers(init?.headers).has("authorization"))) {
      const { text: _t, media: _m, practice: _p, ...lesson } = lessonView(1);
      void [_t, _m, _p];
      return new Response(JSON.stringify({ error: "closed", why: closedWhy, lesson: { ...lesson, title: { fr: "Leçon fermée" }, duration: 120 } }), { status: 403 });
    }
    const body = answer(path);
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  const ENTRY = "virtual:preview";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "preview-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/app.mjs`).href)) as Page;
  for (const [key, text] of Object.entries(french)) page.i18n.addResource("fr", "translation", key, text);
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});
beforeEach(() => {
  asked = [];
  refused = null;
  closedWhy = null;
  asksAsOwner = false;
  versions = VERSIONS;
  recorded = null;
  own = { mayStart: true, unpublished: [], published: [] };
  started = { status: 201, body: { plugin: "p2" } };
  restored = { status: 200, body: { changed: true } };
  session(OWNER);
});

const doc = () => dom.window.document;
const wait = () => page.act(() => new Promise((r) => setTimeout(r, 80)));
const main = () => doc().querySelector("main")!.textContent!;
const at = () => dom.window.location.pathname + dom.window.location.hash;
const say = (language: "en" | "fr", key: string): string => (language === "fr" ? french[key]! : (key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string));
async function open(address: string, language: "en" | "fr") {
  await page.act(async () => root?.unmount());
  dom.window.history.replaceState(null, "", address);
  await page.i18n.changeLanguage(language);
  root = page.createRoot(doc().querySelector("#root")!);
  await page.act(async () => root!.render(page.createElement(page.StrictMode, { children: page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) }) })));
  await wait();
}
const NOTHING = { status: "connected", did: "did:plc:owner", handle: "owner.test", agent, profile: { interfaceLanguage: "en", languages: ["br"] } };

for (const language of ["en", "fr"] as const) {
  test(`${language}: one way back, at the top left, on every page that is not in the menu`, async () => {
    const [teach, plugins, translate, dictionary, edit] = ["nav.teach", "nav.store", "nav.translate", "nav.dictionary", "editor.title"].map((k) => say(language, k));
    /** Null: a page of the menu. */
    const pages: [address: string, to: string | null, href?: string][] = [
      ["/", null], ["/translate", null], ["/learn", null], ["/progress", null], ["/leaderboards", null], ["/activity", null], ["/plugins", null], ["/teach", null], ["/docs", null], ["/docs/courses", null], ["/dictionary", null], ["/settings", null],
      ["/translate/br/write", translate!, "/translate?l=br"], ["/translate/br/judge", translate!, "/translate?l=br"], ["/translate/br/yours", translate!, "/translate?l=br"],
      [`/plugins/${PLUGIN}`, plugins!, "/plugins"], ["/plugins/none", plugins!, "/plugins"],
      ["/corpus/c", "Cours brouillon", `/plugins/${PLUGIN}`], ["/corpus/c?l=br", "Frazennoù", "/corpus/c"], ["/corpus/none", plugins!, "/plugins"],
      [`/plugins/${PLUGIN}/lesson/1`, "Cours brouillon", `/plugins/${PLUGIN}`], [`/plugins/${PLUGIN}/lesson/9`, PLUGIN, `/plugins/${PLUGIN}`],
      ["/new-course", teach!, "/teach"], ["/new-plugin", teach!, "/teach"], ["/teach/c", teach!, "/teach"], [`/plugins/${PLUGIN}/edit`, teach!, "/teach"], [`/plugins/${PLUGIN}/learners`, teach!, "/teach"], [`/plugins/${PLUGIN}/versions`, teach!, "/teach"],
      [`/plugins/${PLUGIN}/edit/1`, edit!, `/plugins/${PLUGIN}/edit`],
      ["/dictionary/entry/br-x-1", dictionary!, "/dictionary"], ["/dictionary/language/br", dictionary!, "/dictionary"], ["/dictionary/source/123", dictionary!, "/dictionary"], ["/dictionary/user/did:plc:x", dictionary!, "/dictionary"],
    ];
    const kinds = new Set<string>(["preview"]); // Below: its way back is above the page.
    for (const [address, to, href] of pages) {
      session(NOTHING);
      await open(address, language);
      kinds.add(sectionFromLocation().kind);
      const back = [...doc().querySelectorAll("[data-back]")];
      assert.deepEqual(back.map((b) => b.textContent), to === null ? [] : [`← ${to}`], address);
      assert.doesNotMatch(doc().querySelector("main")!.textContent!, /‹/, address);
      if (to === null) continue;
      const main = doc().querySelector("main")!;
      assert.equal(back[0]!.querySelector("a")!.getAttribute("href"), href, address);
      assert.ok(main.querySelector("a, button, input") === back[0]!.querySelector("a"), `${address}: first on the page`);
    }
    const all = [...readFileSync(new URL("../src/App.tsx", import.meta.url), "utf-8").matchAll(/^ {4}case "(\w+)":/gm)].map((m) => m[1]!);
    assert.deepEqual([...kinds].sort(), all.sort(), "a page is missing from this list");

    // A preview: in its band, beside the learner's own way back in a lesson.
    for (const [address, to, href] of [["/preview", teach!, "/teach"], ["/preview/learn", teach!, "/teach"], ["/preview/lesson/1", "Leçon brouillon", `/plugins/${PLUGIN}/edit/1`], ["/versions/2", say(language, "versions.title"), `/plugins/${PLUGIN}/versions`]] as const) {
      await open(`/plugins/${PLUGIN}${address}`, language);
      const back = doc().querySelector("[role=note] [data-back] a")!;
      assert.deepEqual([back.textContent, back.getAttribute("href")], [`← ${to}`, href], address);
      assert.equal(doc().querySelectorAll("main [data-back]").length, address.includes("lesson") ? 1 : 0, address);
      assert.equal(doc().querySelector("[role=region] a"), null, "no longer at the bottom");
    }
  });
}

/** Follow the first link or button whose text holds `text`. */
async function follow(text: string, within = "#root") {
  const el = [...doc().querySelectorAll<HTMLElement>(`${within} a, ${within} button`)].find((x) => x.textContent!.includes(text));
  assert.ok(el, `no "${text}" on ${at()}: ${doc().querySelector("#root")!.textContent}`);
  await page.act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
  await wait();
}
const marked = (language: "en" | "fr") => {
  assert.ok(doc().querySelector("[role=note]")!.textContent!.endsWith(say(language, "preview.note")));
  assert.ok(doc().querySelector("[role=region]")!.textContent!.includes(say(language, "preview.title")));
};
const stored = () => JSON.stringify([Object.entries(dom.window.localStorage), Object.entries(dom.window.sessionStorage)]);

for (const language of ["en", "fr"] as const) {
  test(`${language}: the course, a lesson, its end, its exercises, and nothing kept`, async () => {
    await open(`/plugins/${PLUGIN}`, language); // Whatever the app keeps of itself is there before.
    dom.window.localStorage.setItem("leksis.other", "1");
    const was = stored();
    asked = [];

    await open(`/plugins/${PLUGIN}/preview`, language);
    marked(language);
    assert.match(main(), /Cours brouillon/);
    assert.match(main(), /Une description de brouillon/);
    assert.ok(main().includes(say(language, "editor.noTitle").replace("{{id}}", "2")), "a lesson without a title is still named");
    assert.ok(!main().includes(say(language, "editor.open")));

    await follow("Leçon brouillon", "main");
    assert.equal(at(), `/plugins/${PLUGIN}/preview/lesson/1`);
    marked(language);
    assert.match(main(), /Texte de brouillon/);
    assert.ok(doc().querySelector("audio"));
    assert.ok([...doc().querySelectorAll("main a")].every((a) => !a.getAttribute("href")!.startsWith("/plugins/") || a.getAttribute("href")!.startsWith(`/plugins/${PLUGIN}/preview`)), "no link leaves the preview");
    await follow(say(language, "lesson.finish"), "main");
    assert.equal(at(), `/plugins/${PLUGIN}/preview/practice`);
    marked(language);
    assert.ok(main().includes("Bremañ"));
    assert.deepEqual((asked.findLast((a) => a.path.endsWith("/next"))!.body as { lessons: string[] }).lessons, ["1"]);

    const input = doc().querySelector<HTMLInputElement>("form input")!;
    await page.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, "oant");
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    await page.act(async () => void doc().querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
    await wait();
    assert.ok(main().includes(say(language, "learn.correct")), main());
    assert.ok(!main().includes(say(language, "learn.report.open")));

    assert.equal(stored(), was, "nothing in the browser");
    const sent = asked.filter((a) => a.method !== "GET" && !linking(a));
    assert.ok(sent.length > 0 && sent.every((a) => a.path === `/editor/${PLUGIN}/preview/next`), JSON.stringify(sent));
    assert.ok(!asked.some((a) => (a.path.startsWith("/learn") && !linking(a)) || a.path.startsWith("/courses/p1/")), JSON.stringify(asked.map((a) => a.path)));

    // The preview was not opened from a lesson being written: back to Teach.
    await follow(`← ${say(language, "nav.teach")}`, "[role=note]");
    assert.equal(at(), "/teach");
    // A new preview starts again.
    await open(`/plugins/${PLUGIN}/preview/practice`, language);
    assert.ok(main().includes(say(language, "course.closed.noLessonDone")), main());
  });

  test(`${language}: the focus is not lost when a course is removed, then added`, async () => {
    await open(`/plugins/${PLUGIN}/preview`, language);
    const focused = () => doc().activeElement!.textContent;
    await follow(say(language, "course.remove"), "main");
    assert.equal(focused(), say(language, "course.add"));
    await follow(say(language, "course.add"), "main");
    assert.equal(focused(), say(language, "course.start").replace("{{n}}", "1"));
    // The same button after a lesson: it goes, Play stays.
    await follow(say(language, "course.remove"), "main");
    await follow("Leçon brouillon", "main");
    await follow(say(language, "lesson.finish"), "main");
    await page.act(async () => dom.window.history.back());
    await wait();
    await follow(say(language, "course.add"), "main");
    assert.equal(focused(), say(language, "nav.play"));
  });

  test(`${language}: from a lesson of the editor and back, at the same place`, async () => {
    await open(`/plugins/${PLUGIN}/edit/1`, language);
    await follow("English", "main");
    const area = () => doc().querySelector("textarea")!;
    assert.equal(area().value, "A draft text.");
    area().setSelectionRange(2, 7);
    area().scrollTop = 40;
    dom.window.scrollTo(0, 120);
    await follow(say(language, "preview.open"));
    assert.equal(at(), `/plugins/${PLUGIN}/preview/lesson/1`);
    marked(language);
    await follow("← Leçon brouillon", "[role=note]");
    assert.equal(at(), `/plugins/${PLUGIN}/edit/1`);
    assert.deepEqual([area().value, area().selectionStart, area().selectionEnd, area().scrollTop, dom.window.scrollY], ["A draft text.", 2, 7, 40, 120]);
  });

  test(`${language}: chapters over the lessons, on the course page and in Learn, and a menu from two on`, async () => {
    const course = COURSE as { chapters?: unknown };
    try {
      for (const chapters of [undefined, [{ before: "2", title: { fr: "Sizhun 1" } }], [{ before: "1", title: { fr: "Sizhun 1" } }, { before: "2", title: { fr: "Sizhun 2" } }]]) {
        course.chapters = chapters;
        for (const page of ["", "/learn"]) {
          await open(`/plugins/${PLUGIN}/preview${page}`, language);
          const inside = doc().querySelector("main")!;
          const titles = [...inside.querySelectorAll('[id^="chapter-"]')].map((h) => h.textContent);
          assert.deepEqual(titles, (chapters ?? []).map((c) => c.title.fr), page);
          const menu = [...inside.querySelectorAll("select")].filter((x) => x.closest("label")!.textContent!.startsWith(say(language, "course.goTo")));
          assert.equal(menu.length, titles.length > 1 ? 1 : 0);
          assert.equal(inside.querySelectorAll("ol").length, Math.max(1, titles.length + (chapters?.length === 1 ? 1 : 0)));
        }
      }
    } finally {
      delete course.chapters;
    }
  });

  test(`${language}: the course in Learn, and Play at large, where the preview stops`, async () => {
    await open(`/plugins/${PLUGIN}/preview/learn`, language);
    marked(language);
    assert.match(main(), /Cours brouillon[^]*Leçon brouillon/);
    assert.ok([...doc().querySelectorAll("main a")].every((a) => a.getAttribute("href")!.startsWith(`/plugins/${PLUGIN}/preview`)));
    await open(`/plugins/${PLUGIN}/preview/play`, language);
    marked(language);
    assert.ok(main().startsWith(say(language, "preview.play").split("{{")[0]!));
    assert.ok(!asked.some((a) => a.path.startsWith("/learn") && !linking(a)));
  });

  test(`${language}: sentences from the recording: marked, written, translated, and saved in the lesson`, async () => {
    const text = (key: string, values: Record<string, unknown> = {}) => say(language, `editor.fromRecording.${key}`).replace(/{{(\w+)}}/g, (_, k: string) => String(values[k]));
    const markdown = "**Selaou** : [demat <u>deoc'h</u>](#10), [kenavo](#20.5).";
    recorded = { id: "1", title: LESSONS[0]!.title, text: { fr: markdown }, media: { kind: "file", url: "https://media.test/a.mp3", type: "audio/mpeg", duration: 60 } };
    await open(`/plugins/${PLUGIN}/edit/1`, language);
    const audio = doc().querySelector("audio")!;
    let [second, paused, stops] = [3.21, true, 0];
    Object.defineProperties(audio, {
      readyState: { value: 4 }, duration: { value: 60 }, paused: { get: () => paused }, played: { value: { length: 0 } },
      currentTime: { get: () => second, set: (x: number) => (second = x) },
      play: { value: async () => void ((paused = false), audio.dispatchEvent(new dom.window.Event("play"))) },
      pause: { value: () => void ((paused = true), stops++, audio.dispatchEvent(new dom.window.Event("pause"))) },
    });
    await page.act(async () => void audio.dispatchEvent(new dom.window.Event("loadedmetadata")));
    const rows = () => [...doc().querySelectorAll<HTMLElement>("[data-sentence]")];
    const type = (el: Element, value: string) => page.act(async () => {
      const proto = el instanceof dom.window.HTMLTextAreaElement ? dom.window.HTMLTextAreaElement : dom.window.HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, "value")!.set!.call(el, value);
      el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    const saved = async () => {
      await page.act(() => new Promise((ok) => setTimeout(ok, 1500)));
      return (asked.findLast((a) => a.method === "PUT")!.body as { lesson: { text: { fr: string }; sentences?: { id: string; start: number; end: number; text: string; translations?: Record<string, string> }[] } }).lesson;
    };

    // An end before the start is refused, and the start kept.
    await follow(text("start"), "main");
    second = 2;
    await follow(text("end"), "main");
    assert.ok(main().includes(text("endFirst", { second: 3.2 })));
    assert.equal(rows().length, 0);
    second = 5.04;
    await follow(text("end"), "main");
    assert.equal(rows().length, 1);
    assert.equal(stops, 1, "the recording waits while the sentence is written");
    assert.equal(doc().activeElement, rows()[0]!.querySelector("[data-text]"));
    const [breton, french1, english] = [...rows()[0]!.querySelectorAll("textarea")];
    await type(breton!, "Demat\ndeoc'h !");
    await type([...rows()[0]!.querySelectorAll("textarea")][1]!, "Bonjour !");
    assert.ok(french1 && english, "a field per language of the texts");

    // Its moment is corrected by hand, then heard from its start to its end.
    await type(rows()[0]!.querySelector("input")!, "3.4");
    await follow(text("hear"), "main [data-sentence]");
    assert.deepEqual([second, paused], [3.4, false]);
    second = 5.05;
    await wait();
    assert.equal(paused, true);

    // From the moments of the text, whose formatting is not touched; put in the order of the recording.
    await page.act(async () => void (doc().querySelector("main details")! as HTMLDetailsElement).setAttribute("open", ""));
    await follow(text("use"), "main details");
    const lesson = await saved();
    assert.equal(lesson.text.fr, markdown);
    assert.deepEqual(lesson.sentences!.map(({ id: _id, ...x }) => (void _id, x)), [
      { start: 3.4, end: 5, text: "Demat deoc'h !", translations: { fr: "Bonjour !" } },
      { start: 10, end: 20.5, text: "demat deoc'h" },
    ]);
    assert.match(lesson.sentences![0]!.id, /^[a-z0-9]{12}$/);

    // Removed, once asked.
    await follow(say(language, "editor.remove"), "main [data-sentence]");
    await follow(say(language, "editor.remove"), "main [data-sentence] [role=alertdialog]");
    assert.equal(doc().activeElement!.textContent, text("title"), "the focus is not lost");
    assert.deepEqual((await saved()).sentences!.map((x) => x.start), [10]);
  });

  test(`${language}: another recording: the warning about the moments only when there are sentences`, async () => {
    const warning = say(language, "editor.fromRecording.replaced");
    const create = doc().createElement.bind(doc());
    // A video element that plays everything: what `testMedia` asks of the browser.
    doc().createElement = ((tag: string) => {
      const el = create(tag) as HTMLVideoElement;
      if (tag === "video") Object.defineProperties(el, { duration: { value: 60 }, src: { set: () => void setTimeout(() => el.onloadedmetadata?.(new dom.window.Event("loadedmetadata"))) } });
      return el;
    }) as typeof document.createElement;
    try {
      for (const sentences of [undefined, [], [{ id: "a", start: 1, end: 2, text: "Demat" }]]) {
        recorded = { id: "1", title: LESSONS[0]!.title, text: { fr: "Demat." }, media: { kind: "file", url: "https://media.test/a.mp3", type: "audio/mpeg", duration: 60 }, ...(sentences ? { sentences } : {}) };
        await open(`/plugins/${PLUGIN}/edit/1`, language);
        const link = doc().querySelector<HTMLInputElement>("main input[type=url]")!;
        await page.act(async () => {
          Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(link, "https://media.test/b.mp3");
          link.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
        });
        await follow(say(language, "editor.test"), "main form");
        assert.equal(doc().querySelector("audio")!.getAttribute("src"), "https://media.test/b.mp3");
        assert.equal(main().includes(warning), !!sentences?.length);
        // Marked on the new recording, a sentence needs no second hearing, unlike those marked before.
        const audio = doc().querySelector("audio")!;
        let second = 3;
        Object.defineProperties(audio, { readyState: { value: 4 }, duration: { value: 60 }, currentTime: { get: () => second }, played: { value: { length: 0 } } });
        await page.act(async () => void audio.dispatchEvent(new dom.window.Event("loadedmetadata")));
        await follow(say(language, "editor.fromRecording.start"), "main");
        second = 5;
        await follow(say(language, "editor.fromRecording.end"), "main");
        const old = sentences?.length ?? 0;
        assert.equal(doc().querySelectorAll("[data-sentence]").length, old + 1);
        assert.equal(main().includes(warning), old > 0);
        if (old) {
          await follow(say(language, "editor.remove"), "main [data-sentence=a]");
          await follow(say(language, "editor.remove"), "main [data-sentence=a] [role=alertdialog]");
          assert.equal(doc().querySelectorAll("[data-sentence]").length, 1);
          assert.ok(!main().includes(warning), "no sentence of the former recording is left");
        }
        // Saved: nothing is left in this browser for the next one.
        await page.act(() => new Promise((ok) => setTimeout(ok, 1500)));
      }
    } finally {
      doc().createElement = create;
    }
  });

  test(`${language}: beyond the free lessons: a lock in the list, and a closed lesson says what it takes`, async () => {
    const course = COURSE as { freeLessons?: number };
    course.freeLessons = 1;
    withCourse = true;
    try {
      for (const [who, why, note, title] of [[NOBODY, "account", "course.withAccount", "lesson.closedAccount"], [OTHER, "add", "course.onceAdded", "lesson.closedAdd"]] as const) {
        session(who);
        closedWhy = why;
        await open(`/plugins/${PLUGIN}`, language);
        const rows = [...doc().querySelectorAll("main ol li")].map((li) => li.textContent!.includes(say(language, note)));
        assert.deepEqual(rows, [false, true]);
        assert.ok(main().includes(say(language, who === NOBODY ? "course.freeThenAccount" : "course.freeThenAdd").replace("{{n}}", "1").replace("{{all}}", "2")));
        await open(`/plugins/${PLUGIN}/lesson/2`, language);
        assert.equal(doc().querySelector("main h1")!.textContent, "Leçon fermée");
        assert.ok(main().includes(say(language, title)));
        assert.doesNotMatch(main(), /Texte de brouillon/);
        const button = [...doc().querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === say(language, who === NOBODY ? "lesson.logIn" : "course.add"));
        assert.ok(button);
        if (who === NOBODY) {
          await page.act(async () => button.click());
          assert.ok(doc().querySelector("[role=dialog]")!.textContent!.includes(say(language, "lesson.closedWhy")));
          // The course cannot be added either: the same window, and nothing is sent.
          await open(`/plugins/${PLUGIN}`, language);
          asked = [];
          await page.act(async () => [...doc().querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === say(language, "course.add"))!.click());
          assert.ok(doc().querySelector("[role=dialog]")!.textContent!.includes(say(language, "course.accountToAdd")));
          assert.deepEqual(asked.filter((a) => a.method === "PUT" && a.path.startsWith("/learn/me/courses")), []);
        }
      }
    } finally {
      delete course.freeLessons;
      withCourse = false;
    }
  });

  test(`${language}: "I have finished" leads to the sentences of the course, or to the language where they would be refused`, async () => {
    const finish = async () => {
      await page.act(async () => [...doc().querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.textContent === say(language, "lesson.finish"))!.click());
      const reached = dom.window.location.pathname + dom.window.location.search;
      dom.window.localStorage.removeItem("leksis.lessons.v1:did:plc:owner");
      return reached;
    };
    await open(`/plugins/${PLUGIN}/lesson/1`, language);
    assert.equal(await finish(), `/?study=br&course=${PLUGIN}`, "open to everybody, the course not added");
    [closedWhy, asksAsOwner] = ["add", true];
    await open(`/plugins/${PLUGIN}/lesson/2`, language);
    assert.equal(await finish(), "/?study=br", "open to its owner alone");
  });

  test(`${language}: only for the owner`, async () => {
    refused = { status: 403, error: "only the owner of this plugin can edit its course" };
    for (const page of ["", "/learn", "/lesson/1", "/practice", "/play"]) {
      await open(`/plugins/${PLUGIN}/preview${page}`, language);
      assert.ok(!/brouillon|Bremañ/.test(doc().querySelector("#root")!.textContent!), page);
      assert.equal(doc().querySelector("[role=note]"), null);
    }
    refused = null;
    asked = [];
    session(NOBODY);
    await open(`/plugins/${PLUGIN}/preview`, language);
    assert.ok(!/brouillon/.test(doc().querySelector("#root")!.textContent!));
    assert.deepEqual(asked.filter((a) => a.path.startsWith("/editor")), []);
  });

  test(`${language}: the versions: what changed, one looked at, one brought back after a clear warning`, async () => {
    const text = (key: string, values: Record<string, unknown> = {}) => say(language, `versions.${key}`).replace(/{{(\w+)}}/g, (_, k: string) => String(values[k]));
    await open(`/plugins/${PLUGIN}/edit`, language);
    assert.ok(doc().querySelector(`main a[href="/plugins/${PLUGIN}/learners"]`), "who follows it");
    await follow(text("open"), "main");
    assert.equal(at(), `/plugins/${PLUGIN}/versions`);
    const rows = () => [...doc().querySelectorAll("main ol > li")];
    assert.equal(rows().length, 3);
    for (const [i, said] of [
      [0, [text("current"), text("removed", { lessons: "2" }), text("course", { fields: text("fields.title") })]],
      [1, [text("changed", { lessons: text("andMore", { lessons: "1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12", n: 3 }) }), text("moved")]],
      [2, [text("first")]],
    ] as const) for (const x of said) assert.ok(rows()[i]!.textContent!.includes(x), `${x} in ${rows()[i]!.textContent}`);
    assert.equal(rows()[0]!.querySelector("button"), null, "what is published is not brought back");

    // Looked at: the learners' pages, on that version throughout.
    await follow(text("look", { version: "1.0.2" }), "main");
    assert.equal(at(), `/plugins/${PLUGIN}/versions/2`);
    assert.equal(doc().querySelector("[role=note]")!.textContent, `← ${say(language, "versions.title")}${text("note", { version: COURSE.version })}`);
    await follow("Leçon brouillon", "main");
    assert.equal(at(), `/plugins/${PLUGIN}/versions/2/lesson/1`);
    assert.ok([...doc().querySelectorAll("main a")].every((a) => !a.getAttribute("href")!.startsWith("/plugins/") || a.getAttribute("href")!.startsWith(`/plugins/${PLUGIN}/versions/2`)));
    await follow(say(language, "lesson.finish"), "main");
    assert.equal(at(), `/plugins/${PLUGIN}/versions/2/practice`);
    assert.ok(asked.filter((a) => a.path.includes("/preview")).every((a) => a.path.endsWith("?revision=2")), JSON.stringify(asked));
    await follow(`← ${say(language, "versions.title")}`, "[role=note]");
    assert.equal(at(), `/plugins/${PLUGIN}/versions`);

    // Brought back: asked first, and nothing sent on Cancel.
    asked = [];
    const sent = () => asked.filter((a) => a.path.endsWith("/restore")).map((a) => a.body);
    await follow(text("restore"), "main ol > li:nth-child(3)");
    assert.ok(rows()[2]!.textContent!.includes(text("confirm", { version: "1.0.1" })));
    await follow(say(language, "editor.cancel"), "main");
    assert.deepEqual(sent(), []);
    // With unpublished changes the question says what is lost.
    versions = { ...VERSIONS, changed: true, tag: "w2" };
    await open(`/plugins/${PLUGIN}/versions`, language);
    await follow(text("restore"), "main ol > li:nth-child(3)");
    assert.ok(rows()[2]!.textContent!.includes(text("replace", { version: "1.0.1" })));
    // Changed again since: refused, and asked anew.
    restored = { status: 409, body: { error: "the course changed since this page was read" } };
    versions = { ...versions, tag: "w3" };
    await follow(text("restore"), "main [role=alertdialog]");
    assert.deepEqual(sent(), [{ revision: 1, tag: "w2" }]);
    assert.equal(doc().querySelector("main [role=alert]")!.textContent, text("error", { message: say(language, "serverErrors.known.changedSinceRead") }));
    restored = { status: 200, body: { changed: true } };
    await follow(text("restore"), "main ol > li:nth-child(3)");
    await follow(text("restore"), "main [role=alertdialog]");
    assert.deepEqual(sent()[1], { revision: 1, tag: "w3" });
    const done = doc().querySelector("main [role=status]")!;
    assert.ok(done.textContent!.includes(text("done", { version: "1.0.1" })));
    assert.ok(done.parentElement === doc().activeElement, "the focus is on what was done");
    assert.deepEqual([...done.querySelectorAll("a")].map((a) => a.getAttribute("href")), [`/plugins/${PLUGIN}/edit`, `/plugins/${PLUGIN}/preview`]);

    refused = { status: 403, error: "only the owner of this plugin can edit it" };
    for (const page of ["", "/2", "/2/lesson/1", "/2/practice"]) {
      await open(`/plugins/${PLUGIN}/versions${page}`, language);
      assert.ok(!/1\.0\.|brouillon|Bremañ/.test(main()), page);
      assert.ok(main().includes(say(language, "editor.notOwner")), page);
    }
  });

  test(`${language}: starting a course: from Teach to an empty draft, refused addresses, and deleted`, async () => {
    const text = (key: string, values: Record<string, unknown> = {}) => say(language, `start.${key}`).replace(/{{(\w+)}}/g, (_, k: string) => String(values[k]));
    const type = (i: number, value: string) => page.act(async () => {
      const input = doc().querySelectorAll<HTMLInputElement>("main form input")[i]!;
      Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
      input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    });
    const address = () => doc().querySelectorAll<HTMLInputElement>("main form input")[3]!.value;
    const button = () => doc().querySelector<HTMLButtonElement>("main form button[type=submit]")!;
    const send = async () => {
      await page.act(async () => void doc().querySelector("main form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
      await wait();
    };
    const sent = () => asked.filter((a) => a.path === "/editor" && a.method === "POST").map((a) => a.body);

    await open("/teach", language);
    assert.ok(main().includes(say(language, "teach.none")));
    assert.ok(doc().querySelector('main a[href="/docs/building-a-course"]'));
    await follow(say(language, "teach.new"), "main");
    assert.equal(at(), "/new-course");
    assert.ok(button().disabled);
    await type(0, "Kentelioù nevez");
    assert.equal(address(), "kenteliou-nevez");
    await type(1, "qtr");
    assert.ok(!button().disabled);
    await type(3, "Pas bon");
    assert.ok(button().disabled && main().includes(text("addressInvalid")));
    await type(3, "p2");
    await type(0, "Cours neuf");
    assert.equal(address(), "p2", "an address chosen by hand stays");

    started = { status: 409, body: { error: "this address is taken" } };
    await send();
    const said = () => doc().querySelector("main [role=alert]")?.textContent ?? null;
    assert.equal(said()!.trim(), text("error", { message: say(language, "serverErrors.known.addressTaken") }));
    started = { status: 409, body: { error: "you already have a course at this address", own: true } };
    await send();
    assert.equal(doc().querySelector("main [role=alert] a")!.getAttribute("href"), "/plugins/p2/edit");
    await type(3, "p2");
    started = { status: 201, body: { plugin: "p2" } };
    // A language written and not added is meant all the same.
    await type(2, "br");
    await send();
    assert.deepEqual(sent().at(-1), { plugin: "p2", title: "Cours neuf", teaches: "qtr", textLanguages: [language, "br"] });

    assert.equal(at(), "/plugins/p2/edit");
    assert.ok(main().includes(text("never")));
    const links = [...doc().querySelectorAll("main a")].map((a) => a.getAttribute("href"));
    assert.ok(links.includes("/teach") && !links.includes("/plugins/p2") && !links.includes("/plugins/p2/versions") && !links.includes("/plugins/p2/learners"), links.join(" "));
    assert.ok(!main().includes(say(language, "editor.discard")));
    dom.window.localStorage.setItem("leksis.editor.v1|did:plc:owner|p2/1|x", "{}");
    dom.window.localStorage.setItem("leksis.editor.v1|did:plc:owner|p20|x", "{}");
    await follow(text("delete"), "main");
    assert.ok(!asked.some((a) => a.path === "/editor/p2/delete"), "asked first");
    await follow(text("delete"), "main [role=alertdialog]");
    assert.deepEqual(asked.filter((a) => a.path === "/editor/p2/delete").map((a) => a.body), [{ tag: "n2" }]);
    assert.equal(at(), "/teach");
    assert.deepEqual(Object.keys(dom.window.localStorage).filter((k) => k.startsWith("leksis.editor.v1|did:plc:owner|p2")), ["leksis.editor.v1|did:plc:owner|p20|x"]);
    dom.window.localStorage.removeItem("leksis.editor.v1|did:plc:owner|p20|x");

    await open("/plugins/p2/versions", language);
    assert.ok(main().includes(say(language, "versions.none")));
  });

  test(`${language}: Teach: one's own courses, for whoever has some, may start one, or is logged out`, async () => {
    const text = (key: string) => say(language, `start.${key}`);
    const links = () => [...doc().querySelectorAll("main a")].map((a) => a.getAttribute("href"));
    const course = (plugin: string, title: string) => ({ plugin, title: title ? { fr: title } : {}, teaches: "br", textLanguages: ["fr"] });
    own = { mayStart: false, unpublished: [], published: [] };
    await open("/teach", language);
    assert.equal(doc().title, `${say(language, "nav.teach")} · Leksis`);
    assert.ok(main().includes(say(language, "teach.none")) && main().includes(text("notAllowed")) && main().includes(say(language, "teach.lede")));
    assert.ok(!links().includes("/new-course"));
    await open("/new-course", language);
    assert.ok(main().includes(text("notAllowed")));
    assert.equal(doc().querySelector("main form"), null);
    // Taken off the list since: what was started is still there to finish or delete.
    own = { mayStart: false, unpublished: [course("p2", "Cours neuf")], published: [{ ...course("p1", "Cours publié"), changed: true, learners: 1 }, { ...course("p3", ""), changed: false, learners: 12 }] };
    await open("/teach", language);
    const rows = [...doc().querySelectorAll("main li")].map((li) => li.textContent!);
    assert.deepEqual(rows.map((r) => [r.includes(say(language, "teach.draft")), r.includes(say(language, "teach.changed"))]), [[true, false], [false, true], [false, false]]);
    assert.ok(rows[0]!.includes("Cours neuf") && rows[1]!.includes("Cours publié") && rows[2]!.includes("p3"));
    assert.ok(rows[1]!.includes(say(language, "teach.learners_one").replace("{{n}}", "1")) && rows[2]!.includes(say(language, "teach.learners_other").replace("{{n}}", "12")));
    for (const to of ["/plugins/p1/edit", "/plugins/p1/learners", "/plugins/p1/preview", "/plugins/p1/versions", "/plugins/p2/edit", "/plugins/p2/preview"]) assert.ok(links().includes(to), to);
    assert.ok(!links().includes("/plugins/p2/learners") && !links().includes("/plugins/p2/versions"), "nobody follows a course never published");
    // No longer among the plugins.
    asked = [];
    await open("/plugins", language);
    assert.ok(!main().includes("Cours neuf"));
    session(NOBODY);
    asked = [];
    await open("/teach", language);
    assert.ok(main().includes(say(language, "teach.logIn")) && main().includes(say(language, "teach.lede")));
    await open("/new-course", language);
    assert.ok(main().includes(text("logIn")));
    assert.deepEqual(asked.filter((a) => a.path.startsWith("/editor")), []);
  });
}
