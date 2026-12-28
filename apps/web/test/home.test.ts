// Play at its address (src/App.tsx, src/lib/welcome.ts), the whole app rendered in jsdom: who is shown the welcome (ADR-0052), and
// what becomes of a language chosen on a link to another one.
import { rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.cache/home-test`;
interface Page {
  App: unknown; ThemeProvider: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
}
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;

/** What the account's server answers to a record asked for. */
type Held = "nothing" | "progress" | "failure" | "silence";
const account = (did: string, held: Held) => {
  const missing = Object.assign(new Error("no such record"), { error: "RecordNotFound" });
  const getRecord = async ({ collection }: { collection: string }) => {
    if (held === "silence") return new Promise(() => undefined);
    if (held === "failure") throw new Error("the server is down");
    if (held === "nothing" || collection !== "eu.leksis.progress") throw missing;
    return { data: { cid: "c", value: { $type: collection, languages: [{ language: "br", rating: 500, deviation: 80, volatility: 60_000, lastPlayedAt: "2026-12-01T00:00:00.000Z", parts: [] }], hidden: [], courses: [], createdAt: "2026-12-01T00:00:00.000Z" } } };
  };
  const repo = { getRecord, listRecords: async () => ({ data: { records: [] } }), putRecord: async () => ({ data: {} }) };
  const agent = { com: { atproto: { server: { getServiceAuth: async () => ({ data: { token: "a.b.c" } }) }, repo } } };
  return { status: "connected", loggedOut: false, reconnecting: false, did, handle: "somebody.test", agent, profile: null };
};
const NOBODY = { status: "disconnected", loggedOut: true, reconnecting: false, did: null, handle: null, agent: null, profile: null };

const TEXTS: Record<string, string> = { br: "Kan ar mor.", cy: "Mae hi'n braf." };
before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = (() => undefined) as typeof w.scrollTo;
  w.HTMLElement.prototype.scrollTo = () => undefined;
  w.HTMLElement.prototype.scrollIntoView = () => undefined;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string) => {
    const { pathname, searchParams } = new URL(url, "https://leksis.test");
    const path = pathname.replace(/^\/api/, "");
    const language = searchParams.get("language")!;
    const rating = { r: 300, rd: 350, vol: 0.06 };
    const body =
      path === "/corpora/languages" ? { languages: Object.keys(TEXTS).map((l) => ({ language: l, segments: 50 })) }
      : path === "/learn/sessions" ? { secret: "s".repeat(43), learner: "1" }
      : path === "/learn/next" ? {
          item: { kind: "segment", key: `${language}1`, language, text: TEXTS[language], difficulty: null, origin: { corpus: "c", address: 1 } },
          gap: { id: "word-part:1-3", kind: "word-part", start: 1, end: 3, answers: [TEXTS[language]!.slice(1, 3)], rating, stored: false },
          hint: null, learner: { rating, plays: 0 }, spelling: {},
        }
      : null;
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  const ENTRY = "virtual:home";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "home-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/app.mjs`).href)) as Page;
});
after(async () => {
  // Nobody: what waits for the account's server stops waiting.
  if (page) await show("/docs", NOBODY);
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});
beforeEach(async () => {
  // An account with progress drops what was done before it, and leaves with its own: the page is as new.
  await show("/docs", account("did:plc:before", "progress"));
  await show("/docs", NOBODY);
  dom.window.localStorage.clear();
});

const doc = () => dom.window.document;
const wait = (ms = 120) => page.act(() => new Promise((r) => setTimeout(r, ms)));
async function show(address: string, session: unknown) {
  await page.act(async () => root?.unmount());
  Object.defineProperty(globalThis, "testSession", { value: session, configurable: true });
  dom.window.history.replaceState(null, "", address);
  root = page.createRoot(doc().querySelector("#root")!);
  await page.act(async () => root!.render(page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) })));
  await wait();
}
const main = () => doc().querySelector("main")!.textContent!;
const welcomed = () => main().includes(en.welcome.title);
/** The language of the sentence on screen. */
const played = () => doc().querySelector("form p[lang]")?.getAttribute("lang") ?? null;
const press = async (named: string) => {
  const button = [...doc().querySelectorAll<HTMLButtonElement>("main button")].find((b) => b.getAttribute("aria-label") === named || b.textContent!.startsWith(named));
  assert.ok(button, `no button "${named}" in: ${main()}`);
  await page.act(async () => button.click());
  await wait();
};

test("who has never played is shown the welcome, logged out or with an account that holds nothing", async () => {
  await show("/", NOBODY);
  assert.ok(welcomed(), main());
  await show("/", account("did:plc:new", "nothing"));
  assert.ok(welcomed(), main());
});

test("who has played never is: their account says so, and after a logout what it left in the browser", async () => {
  await show("/", account("did:plc:player", "progress"));
  assert.ok(!welcomed() && main() !== "", main());
  dom.window.localStorage.removeItem("leksis.welcomed");
  await show("/", NOBODY);
  assert.ok(!welcomed() && main() !== "", main());
});

test("on a link to a language, the one chosen instead is played, and kept", async () => {
  await show("/#cy", NOBODY);
  assert.equal(played(), "cy");
  await press(en.learn.addLanguage);
  await press("Brezhoneg");
  assert.equal(played(), "br");
  assert.equal(dom.window.location.hash, "");
  assert.equal(JSON.parse(dom.window.localStorage.getItem("leksis.learn.v1")!).study, "br");
});

test("on a link to a language with nothing to play, somebody new plays the one they choose, without the welcome", async () => {
  await show("/#xx", NOBODY);
  assert.match(main(), /nothing to play in this language yet/);
  await press("Brezhoneg");
  assert.equal(played(), "br");
  assert.ok(!welcomed());
});

test("an account whose server fails or does not answer: Play after a few seconds, never the welcome", async () => {
  await show("/", account("did:plc:down", "failure"));
  assert.equal(main(), "");
  await wait(4_200);
  assert.ok(!welcomed() && main() !== "", main());
  await show("/", account("did:plc:slow", "silence"));
  assert.ok(!welcomed() && main() !== "", "not waited for again in the same page");
});
