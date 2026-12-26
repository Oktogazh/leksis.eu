// Editing the sentences of a corpus of one's own (ADR-0038, ADR-0041) in the whole app rendered by jsdom, in English and in French.
// Layout needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { ACCOUNT_METHODS, NO_PROGRESS, type EditSentence, type AddSentenceRequest, type DeleteCorpusResponse, type ImportCorpusRequest, type ImportCorpusResponse, type ImportTranslationsResponse } from "@leksis/types";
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

let list: EditSentence[];
let removed: EditSentence[];
let refuse: number;
let may: boolean;
let brought: ImportCorpusRequest[];
let reply: Partial<ImportCorpusResponse>;
let filesSent: ImportCorpusRequest[];
let filesReply: Partial<ImportTranslationsResponse>;
let deletions: { path: string; check: boolean }[];
let deletion: Partial<DeleteCorpusResponse>;
let sent: AddSentenceRequest[];
let asked: { verb: string; path: string; word: string | null; session: string | null }[];

const me = () => ({ learner: "l1", did: ANA, known: [], hidden: [], languages: {}, courses: {} });
function answer(verb: string, path: string, body: unknown, query: URLSearchParams): unknown {
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me/progress") return { me: me(), progress: NO_PROGRESS };
  if (path.startsWith("/learn/me")) return me();
  if (path === "/editor") return { mayStart: may, unpublished: [], published: [] };
  if (path === "/corpora/import") {
    brought.push(body as ImportCorpusRequest);
    const corpus = { key: "starter", plugin: "starter", title: "Starter", version: "1.0.0", languages: ["en", "fr"], sentences: 291, visibility: "public" as const };
    return { errors: [], warnings: [], corpus, replaces: false, written: !(body as ImportCorpusRequest).check, ...reply };
  }
  if (path === "/corpora/own") return { corpora: deletions.some((d) => !d.check) ? [] : [BOOK] };
  if (path === "/corpora/br-book/files") {
    filesSent.push(body as ImportCorpusRequest);
    const languages = [{ language: "cy", new: true, added: 120, changed: 0, same: 0, contributed: 0, missing: 2 }];
    return { errors: [], languages, written: !(body as ImportCorpusRequest).check, ...filesReply };
  }
  if (path.endsWith("/delete")) {
    const { check } = body as { check: boolean };
    deletions.push({ path, check });
    return { corpora: ["Ul levr"], plugin: "Ul levr", course: null, sentences: 122, languages: 2, written: 3, votes: 1, comments: 0, usedBy: [], shipped: false, deleted: !check, ...deletion };
  }
  if (path === "/corpora/br-book/added" && verb === "POST") {
    const { text, translations = {}, page = null } = body as AddSentenceRequest;
    sent.push(body as AddSentenceRequest);
    list.push({ address: 1_000_001 + list.length, text, translations, page, people: [] });
    return { address: list.at(-1)!.address };
  }
  if (path === "/corpora/br-book/edit") {
    const view = query.get("view");
    const all = (view === "removed" ? removed : list).filter((x) => (view !== "added" || x.address > 1_000_000) && x.text.toLowerCase().includes((query.get("q") ?? "").toLowerCase()));
    const after = Number(query.get("after"));
    return { corpus: BOOK, sentences: all.slice(after, after + 50), total: all.length };
  }
  if (path.startsWith("/corpora/br-book/edit/")) {
    const mine = (x: EditSentence) => String(x.address) === path.split("/").at(-1);
    if (verb === "DELETE") [removed, list] = [[...list.filter(mine), ...removed], list.filter((x) => !mine(x))];
    else [list, removed] = [[...list, ...removed.filter(mine)], removed.filter((x) => !mine(x))];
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
    if (/\/(added|edit)/.test(path) && refuse) return json({ error: "no" }, refuse);
    return json(answer(verb, path, init?.body ? JSON.parse(String(init.body)) : undefined, url.searchParams));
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
  [asked, list, removed, sent, refuse] = [[], [], [], [], 0];
  [may, brought, reply] = [true, [], {}];
  [filesSent, filesReply, deletions, deletion] = [[], {}, [], {}];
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
    await press(`${say(language, "teach.editSentences")} Ul levr`);
    assert.equal(dom.window.location.pathname, "/teach/br-book");
    assert.ok(said().includes(s("none")));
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

  test(`${language}: one is removed after a question, then put back`, async () => {
    const row = (address: number, text: string, people: EditSentence["people"] = []): EditSentence => ({ address, text, translations: { fr: `fr ${text}` }, page: "kentel 1", people });
    list = [row(1, "Unan."), row(2, "Daou.", [{ language: "fr", written: 2, for: 1, against: 3, comments: 0 }])];
    await open("/teach/br-book", language);
    assert.ok(said().includes("fr Unan.") && said().includes("kentel 1"));
    const figures = [["written_other", 2], ["for_one", 1], ["against_other", 3]].map(([k, n]) => s(`figures.${k}`, { n })).join(", ");
    assert.ok(said().includes(`Français: ${figures}`), said());
    assert.equal(main().querySelectorAll(`[aria-label="${s("people")}"]`).length, 1, "nothing where nobody did anything");
    const rewrite = find(s("edit")) as HTMLAnchorElement;
    assert.equal(rewrite.getAttribute("href"), "/translate/br/write?corpus=br-book&n=br-book.1&fix=1");
    await press(s("remove"));
    assert.ok(said().includes(s("removeConfirm")) && list.length === 2, "nothing before the answer");
    await press(s("remove"));
    assert.deepEqual([list.map((x) => x.text), asked.at(-1)!.word], [["Daou."], `Bearer ${ACCOUNT_METHODS.removeSentence}`]);
    assert.ok(said().includes(s("removed", { text: "Unan." })) && !said().includes("fr Unan."));
    await press(s("remove"));
    assert.ok(said().includes(s("removeContributed")), "somebody wrote on this one");

    await type(s("show"), "removed");
    await wait();
    assert.ok(said().includes("fr Unan.") && !said().includes("fr Daou."));
    await press(s("putBack"));
    assert.deepEqual([list.length, removed.length, asked.at(-1)!.word], [2, 0, `Bearer ${ACCOUNT_METHODS.putSentenceBack}`]);
    assert.ok(said().includes(s("back", { text: "Unan." })) && said().includes(s("none")));
  });

  test(`${language}: searched, and read fifty at a time`, async () => {
    list = Array.from({ length: 120 }, (_, i) => ({ address: i + 1, text: `Frazenn ${i + 1}.`, translations: {}, page: null, people: [] }));
    await open("/teach/br-book", language);
    const rows = () => main().querySelectorAll("li").length;
    assert.equal(rows(), 50);
    await press(s("more"));
    await press(s("more"));
    assert.deepEqual([rows(), find(s("more"))], [120, undefined]);
    await type(s("search"), "frazenn 12");
    await wait(400);
    assert.deepEqual([rows(), asked.filter((a) => a.path.endsWith("/edit")).length], [2, 5], "one question for the whole word");
  });

  test(`${language}: a plugin is brought in from its files, checked first`, async () => {
    const p = (key: string, values?: Record<string, unknown>) => say(language, `addPlugin.${key}`, values);
    const choose = async (files: Record<string, string>) => {
      const el = main().querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(el, "files", { value: Object.entries(files).map(([name, text]) => ({ name, size: text.length, text: async () => text })), configurable: true });
      await page.act(async () => void el.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
      await wait();
    };
    await open("/teach", language);
    await press(say(language, "teach.addPlugin"));
    assert.equal(dom.window.location.pathname, "/new-plugin");
    await choose({ "en.jsonl": "x" });
    assert.deepEqual([alert(), brought], [p("noManifest"), []]);

    const files = { "manifest.json": "{}", "en.jsonl": "x" };
    reply = { errors: ["en:1: not valid"] };
    await choose({ ...files, "build.py": "no" });
    assert.deepEqual(brought, [{ files, check: true }]);
    assert.ok(said().includes("en:1: not valid") && !find(p("add")));

    reply = {};
    await choose(files);
    assert.ok(said().includes("Starter") && said().includes(p("sentences_other", { n: 291 })) && said().includes(p("public")));
    await press(p("add"));
    assert.deepEqual(brought.at(-1), { files, check: false });
    assert.equal(asked.at(-1)!.word, `Bearer ${ACCOUNT_METHODS.importCorpus}`);
    assert.ok(said().includes(p("done")) && !find(p("add")));
    assert.equal((find(p("see")) as HTMLAnchorElement).getAttribute("href"), "/plugins/starter");

    may = false;
    await open("/teach", language);
    assert.equal(find(say(language, "teach.addPlugin")), undefined);
    await open("/new-plugin", language);
    assert.ok(said().includes(p("notAllowed")) && !main().querySelector("input"));
  });

  test(`${language}: translations of the whole corpus from a file, checked first`, async () => {
    const p = (key: string, values?: Record<string, unknown>) => say(language, `translationFiles.${key}`, values);
    const choose = async (files: Record<string, string>) => {
      const el = main().querySelector<HTMLInputElement>('input[type="file"]')!;
      Object.defineProperty(el, "files", { value: Object.entries(files).map(([name, text]) => ({ name, size: text.length, text: async () => text })), configurable: true });
      await page.act(async () => void el.dispatchEvent(new dom.window.Event("change", { bubbles: true })));
      await wait();
    };
    await open("/teach/br-book", language);
    assert.ok(said().includes(p("title")));
    filesReply = { errors: ["cy.jsonl: address 400: the corpus has no such sentence"] };
    await choose({ "cy.jsonl": "x" });
    assert.deepEqual(filesSent, [{ files: { "cy.jsonl": "x" }, check: true }]);
    assert.ok(said().includes("no such sentence") && !find(p("add")));
    filesReply = {};
    await choose({ "cy.jsonl": "x" });
    assert.ok(said().includes(p("new")) && said().includes(p("added_other", { n: 120 })) && said().includes(p("missing_other", { n: 2 })));
    await press(p("add"));
    assert.deepEqual(filesSent.at(-1), { files: { "cy.jsonl": "x" }, check: false });
    assert.ok(asked.some((a) => a.word === `Bearer ${ACCOUNT_METHODS.importTranslations}`));
    assert.ok(said().includes(p("done")) && !find(p("add")));
  });

  test(`${language}: a corpus is deleted, once what goes with it was said`, async () => {
    const p = (key: string, values?: Record<string, unknown>) => say(language, `deleteCorpus.${key}`, values);
    await open("/teach", language);
    await press(p("button"));
    assert.deepEqual(deletions, [{ path: "/corpora/br-book/delete", check: true }]);
    for (const x of [p("whole", { title: "Ul levr" }), p("sentences_other", { n: 122 }), p("written_other", { n: 3 }), p("stays")]) assert.ok(said().includes(x), x);
    assert.ok(!said().includes(p("shipped")) && !/ 0 /.test(main().querySelector('[role="alertdialog"]')!.textContent!));
    await press(say(language, "editor.cancel"));
    assert.ok(!main().querySelector('[role="alertdialog"]') && deletions.length === 1);
    deletion = { usedBy: ["Kentelioù"] };
    await press(p("button"));
    assert.ok(said().includes("Kentelioù") && !find(p("confirm")), "lessons practise on it");
    await press(p("close"));
    deletion = { shipped: true };
    await press(p("button"));
    assert.ok(said().includes(p("shipped")));
    await press(p("confirm"));
    assert.deepEqual(deletions.at(-1), { path: "/corpora/br-book/delete", check: false });
    assert.ok(!said().includes("Ul levr"), "it is gone from the list");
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
