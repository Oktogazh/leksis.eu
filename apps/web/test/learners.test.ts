// Who follows a course (ADR-0031) in the whole app rendered by jsdom, in English and in French: the page of the owner.
// Layout needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { ACCOUNT_METHODS, NO_PROGRESS, type CourseLearner, type CourseLearnersResponse } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.learners-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const [ANA, BOB, CAT] = ["a", "b", "c"].map((c) => `did:plc:${c.repeat(24)}`) as [string, string, string];
const LONG = "llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch.example.org";
const PATH = "/plugins/br-course/learners";

// ---- the server --------------------------------------------------------------------------------

let list: CourseLearner[];
let total: number;
let unnamed: number;
let status: number;
let asked: { verb: string; path: string; word: string | null; session: string | null }[];

const me = () => ({ learner: "l1", did: ANA, known: [], hidden: [], languages: {}, courses: {} });
function answer(verb: string, path: string): unknown {
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me/progress") return { me: me(), progress: NO_PROGRESS };
  if (path.startsWith("/learn/me")) return me();
  if (path === "/editor/br-course/learners") return { pluginTitle: "Le breton en 3 mois", lessons: 9, today: "2026-12-24", total, week: Math.min(total, 2), unnamed, learners: list } satisfies CourseLearnersResponse;
  return undefined;
}

// ---- the page ----------------------------------------------------------------------------------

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
const agent = { com: { atproto: {
  server: { getServiceAuth: async ({ lxm }: { lxm: string }) => ({ data: { token: lxm } }) },
  repo: {
    getRecord: async () => Promise.reject(Object.assign(new Error("none"), { error: "RecordNotFound" })),
    putRecord: async () => ({ data: { cid: "c2" } }),
    listRecords: async () => ({ data: { records: [] } }),
  },
} } };
const CONNECTED = { status: "connected", did: ANA, handle: "ana.test", agent, profile: { interfaceLanguage: "en", languages: ["br"] } };
const NOBODY = { status: "disconnected", did: null, handle: null, agent: null, profile: null, loggedOut: true };
const session = (s: unknown) => Object.defineProperty(globalThis, "testSession", { value: s, configurable: true });

before(async () => {
  console.warn = () => undefined;
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = (() => undefined) as typeof w.scrollTo;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (address: string, init?: RequestInit) => {
    const url = new URL(address, "https://leksis.test");
    const json = (x: unknown, code = x ? 200 : 404) => new Response(JSON.stringify(x ?? { error: "not in this test" }), { status: code });
    if (url.hostname === "plc.directory") return json({ id: url.pathname.slice(1), service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.test" }] });
    if (url.pathname.endsWith("describeRepo")) return json(url.searchParams.get("repo") === BOB ? { handle: LONG } : undefined);
    if (url.hostname !== "leksis.test") return json(undefined);
    const [path, verb, headers] = [url.pathname.replace(/^\/api/, ""), init?.method ?? "GET", new Headers(init?.headers)];
    asked.push({ verb, path, word: headers.get("authorization"), session: headers.get("x-learner-session") });
    if (path.startsWith("/editor") && status !== 200) return json({ error: "no" }, status);
    return json(answer(verb, path));
  }) as typeof fetch;
  const ENTRY = "virtual:learners";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "learners-test", enforce: "pre",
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
  [asked, status] = [[], 200];
  list = [
    { did: BOB, reached: 7, day: "2026-12-24", rating: 1120 },
    { did: CAT, reached: 4, day: "2026-12-23", rating: 980 },
    { did: ANA, reached: 0, day: "2025-12-20", rating: null },
  ];
  [total, unnamed] = [list.length, 0];
  session(CONNECTED);
});

const doc = () => dom.window.document;
const wait = (ms = 80) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const main = () => doc().querySelector("main")!;
const said = () => main().textContent!;
type Language = "en" | "fr";
const say = (language: Language, key: string, values: Record<string, unknown> = {}): string =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{{${k}}}`, String(v)), language === "fr" ? french[key]! : (key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string));
async function open(address: string, language: Language) {
  await page.act(async () => root?.unmount());
  dom.window.history.replaceState(null, "", address);
  await page.i18n.changeLanguage(language);
  root = page.createRoot(doc().querySelector("#root")!);
  await page.act(async () => root!.render(page.createElement(page.StrictMode, { children: page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) }) })));
  await wait();
}
const find = (text: string) => [...main().querySelectorAll<HTMLElement>("a, button")].find((x) => x.textContent!.trim() === text);
async function press(text: string) {
  const el = find(text);
  assert.ok(el, `no "${text}": ${said()}`);
  await page.act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
  await wait();
}

for (const language of ["en", "fr"] as const) {
  const number = (n: number) => new Intl.NumberFormat(language).format(n);
  const rows = () => [...main().querySelectorAll("ul > li")].map((li) => [...li.querySelectorAll("p")].map((p) => p.textContent!));

  test(`${language}: the learners of a course, as its owner reads them`, async () => {
    await open(PATH, language);
    const call = asked.find((a) => a.path.startsWith("/editor"))!;
    assert.deepEqual([call.verb, call.word], ["GET", `Bearer ${ACCOUNT_METHODS.editorLearners}`]);
    assert.equal(doc().title, `${say(language, "learners.title")} · Leksis`);
    assert.ok(said().includes("Le breton en 3 mois"));
    assert.ok(said().includes(say(language, "learners.about")));
    assert.ok(said().includes(`${say(language, "learners.count_other", { count: 3 })} · ${say(language, "learners.week", { n: 2 })}`));
    const day = new Intl.DateTimeFormat(language, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date("2025-12-20"));
    const rating = (n: number) => `${say(language, "learners.rating")} ${number(n)}`;
    assert.deepEqual(rows(), [
      [LONG, `${say(language, "learners.lesson", { n: 7, total: 9 })} · ${say(language, "learners.today")}`, rating(1120)],
      [say(language, "choosing.someone"), `${say(language, "learners.lesson", { n: 4, total: 9 })} · ${say(language, "learners.yesterday")}`, rating(980)],
      [say(language, "choosing.someone"), `${say(language, "learners.noLesson")} · ${day}`, `${say(language, "learners.noRating")} –`],
    ]);
    assert.ok(!said().includes("did:"));
    assert.equal(main().querySelector("a")!.getAttribute("href"), "/teach");
    assert.deepEqual([...main().querySelectorAll<HTMLElement>("li [style]")].map((x) => Math.round(parseFloat(x.style.width))), [78, 44, 0]);
  });

  test(`${language}: many learners, fifty at a time, and nobody yet`, async () => {
    list = Array.from({ length: 70 }, (_, i) => ({ did: `did:plc:${String(i).padStart(24, "a")}`, reached: 1, day: "2026-12-01", rating: 300 }));
    total = 1234;
    await open(PATH, language);
    assert.equal(rows().length, 50);
    await press(say(language, "learners.more"));
    assert.equal(rows().length, 70);
    assert.ok(!find(say(language, "learners.more")));
    assert.ok(said().includes(say(language, "learners.latest", { n: 70 })));
    assert.ok(!said().includes(say(language, "learners.unnamed_other", { count: 2 })));
    [list, total, unnamed] = [list.slice(0, 1), 3, 2];
    await open(PATH, language);
    assert.equal(rows().length, 1);
    assert.ok(said().includes(say(language, "learners.count_other", { count: 3 })) && said().includes(say(language, "learners.unnamed_other", { count: 2 })));
    assert.ok(!said().includes(say(language, "learners.latest", { n: 1 })), "those without a line are not a list cut short");
    [list, total, unnamed] = [[], 0, 0];
    await open(PATH, language);
    assert.ok(said().includes(say(language, "learners.none")));
    assert.equal(main().querySelector("li"), null);
  });

  test(`${language}: refused, not found, unreachable, logged out`, async () => {
    for (const [code, key] of [[403, "editor.notOwner"], [404, "editor.notFound"]] as const) {
      status = code;
      await open(PATH, language);
      assert.ok(said().includes(say(language, key)));
      assert.equal(main().querySelector("li"), null);
    }
    status = 503;
    await open(PATH, language);
    status = 200;
    await press(say(language, "editor.retry"));
    assert.equal(rows().length, 3);
    session(NOBODY);
    asked = [];
    await open(PATH, language);
    assert.ok(find(say(language, "auth.logIn")));
    assert.ok(!asked.some((a) => a.path.startsWith("/editor")));
  });
}
