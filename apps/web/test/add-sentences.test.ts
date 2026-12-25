// Adding sentences to a corpus of one's own (ADR-0038) in the whole app rendered by jsdom, in English and in French.
// Layout needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { ACCOUNT_METHODS, NO_PROGRESS, type AddedSentence, type AddSentenceRequest } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.add-sentences-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const ANA = `did:plc:${"a".repeat(24)}`;
const BOOK = { key: "br-book", title: "Ul levr", sourceLanguage: "br", languages: ["br", "fr"] };

// ---- the server --------------------------------------------------------------------------------

let list: AddedSentence[];
let refuse: number;
let sent: AddSentenceRequest[];
let asked: { verb: string; path: string; word: string | null; session: string | null }[];

const me = () => ({ learner: "l1", did: ANA, known: [], hidden: [], languages: {}, courses: {} });
function answer(verb: string, path: string, body: unknown): unknown {
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me/progress") return { me: me(), progress: NO_PROGRESS };
  if (path.startsWith("/learn/me")) return me();
  if (path === "/editor") return { mayStart: false, unpublished: [], published: [] };
  if (path === "/corpora/own") return { corpora: [BOOK] };
  if (path === "/corpora/br-book/added" && verb === "POST") {
    const { text, translations = {}, page = null } = body as AddSentenceRequest;
    sent.push(body as AddSentenceRequest);
    list.unshift({ address: 1_000_001 + list.length, text, translations, page, removable: true });
    return { address: list[0]!.address };
  }
  if (path === "/corpora/br-book/added") return { corpus: BOOK, sentences: list, total: list.length };
  if (path.startsWith("/corpora/br-book/added/") && verb === "DELETE") {
    list = list.filter((s) => String(s.address) !== path.split("/").at(-1));
    return {};
  }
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
    if (url.hostname !== "leksis.test") return json(undefined);
    const [path, verb, headers] = [url.pathname.replace(/^\/api/, ""), init?.method ?? "GET", new Headers(init?.headers)];
    asked.push({ verb, path, word: headers.get("authorization"), session: headers.get("x-learner-session") });
    if (path.includes("/added") && refuse) return json({ error: "no" }, refuse);
    return json(answer(verb, path, init?.body ? JSON.parse(String(init.body)) : undefined));
  }) as typeof fetch;
  const ENTRY = "virtual:add-sentences";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "add-sentences-test", enforce: "pre",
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
  [asked, list, sent, refuse] = [[], [], [], 0];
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

async function type(label: string, value: string) {
  const id = [...main().querySelectorAll("label")].find((l) => l.textContent!.trim() === label)?.htmlFor;
  const el = doc().getElementById(id ?? "") as HTMLInputElement | null;
  assert.ok(el, `no field "${label}": ${said()}`);
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
  });
  return el;
}
const value = (label: string) => (doc().getElementById([...main().querySelectorAll("label")].find((l) => l.textContent!.trim() === label)!.htmlFor) as HTMLInputElement).value;
const alert = () => main().querySelector('[role="alert"]')?.textContent ?? null;

for (const language of ["en", "fr"] as const) {
  const s = (key: string, values?: Record<string, unknown>) => say(language, `addSentences.${key}`, values);
  const text = () => s("text", { language: "Brezhoneg" });
  const translation = () => s("translation", { language: "Français" });

  test(`${language}: from Teach, a sentence with its translation and its page, then the next one`, async () => {
    await open("/teach", language);
    assert.equal(asked.find((a) => a.path === "/corpora/own")!.word, `Bearer ${ACCOUNT_METHODS.getOwnCorpora}`);
    await press(`${say(language, "teach.addSentences")} Ul levr`);
    assert.equal(dom.window.location.pathname, "/teach/br-book");
    assert.ok(!said().includes(s("list")), "nothing was added yet");
    await type(s("into"), "fr");
    await type(text(), " Ur c'hazh\nzo. ");
    await type(translation(), "Il y a un chat.");
    await type(s("page"), "p. 12");
    await press(s("send"));
    assert.deepEqual(sent, [{ text: "Ur c'hazh zo.", translations: { fr: "Il y a un chat." }, page: "p. 12" }]);
    assert.equal(asked.find((a) => a.verb === "POST" && a.path.endsWith("/added"))!.word, `Bearer ${ACCOUNT_METHODS.addSentence}`);
    assert.deepEqual([value(text()), value(translation()), value(s("page"))], ["", "", "p. 12"], "the page stays");
    assert.ok(said().includes(s("sent")) && said().includes("Ur c'hazh zo.") && said().includes("Il y a un chat."));
    await type(text(), "Ur c'hi zo.");
    await press(s("send"));
    assert.deepEqual(sent[1], { text: "Ur c'hi zo.", page: "p. 12" });
  });

  test(`${language}: what is refused is said, and nothing typed is lost`, async () => {
    await open("/teach/br-book", language);
    assert.ok((find(s("send")) as HTMLButtonElement).disabled);
    await type(text(), "Ur c'hazh zo.");
    refuse = 409;
    await press(s("send"));
    assert.deepEqual([alert(), value(text())], [s("twice"), "Ur c'hazh zo."]);
    refuse = 503;
    await press(s("send"));
    assert.ok(alert()!.startsWith(s("failed").split("{{")[0]!));
    assert.equal(value(text()), "Ur c'hazh zo.");
    refuse = 0;
    await press(s("send"));
    assert.deepEqual([alert(), sent.length], [null, 1]);
  });

  test(`${language}: one is removed after a question, one somebody wrote on is not`, async () => {
    list = [{ address: 1_000_002, text: "Unan.", translations: {}, page: null, removable: true }, { address: 1_000_001, text: "Daou.", translations: {}, page: null, removable: false }];
    await open("/teach/br-book", language);
    assert.equal([...main().querySelectorAll("li")].filter((li) => li.textContent!.includes(s("kept"))).length, 1);
    await press(s("remove"));
    assert.ok(said().includes(s("removeConfirm")) && list.length === 2, "nothing before the answer");
    await press(s("remove"));
    assert.deepEqual(list.map((x) => x.text), ["Daou."]);
    assert.ok(!said().includes("Unan."));
  });

  test(`${language}: a stranger, and a visitor`, async () => {
    refuse = 403;
    await open("/teach/br-book", language);
    assert.ok(said().includes(s("notYours")) && !find(s("send")));
    session(NOBODY);
    await open("/teach/br-book", language);
    assert.ok(said().includes(s("logIn")) && !find(s("send")));
  });
}
