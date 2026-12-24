// The versions of a sentence side by side (SentenceChoice) in jsdom, in English and in French: what a vote
// will do is said before it is given, by the scores the API counted.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import type { SentenceResponse, SentenceVersion } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.choice-test`;
const corpus = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(corpus("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(corpus("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const CAT = "did:plc:cat";
const version = (text: string, author: string, status: SentenceVersion["status"], score: number): SentenceVersion =>
  ({ text, authors: [author], uri: null, createdAt: "2026-12-23T00:00:00Z", status, score, agreements: 0, from: "en", outdated: false });
const details = (versions: SentenceVersion[], effects: SentenceResponse["effects"]): SentenceResponse => ({
  address: 1, label: null, source: { language: "en", text: "Dog." }, text: versions[0]!.text, state: "to-verify", outdated: false, disputed: versions.length > 1,
  corpus: "inv", language: "gv", neighbours: [], versions, history: [], others: [], sourceLanguage: "en", licence: null, owner: null, closed: false, votes: [], effects,
});

type Page = {
  SentenceChoice: unknown; createElement: (type: unknown, props: unknown) => unknown; act: (f: () => unknown) => Promise<void>;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]>;

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  const globals = { window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async () => new Response("{}", { status: 404 })) as typeof fetch;
  const ENTRY = "virtual:choice";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { SentenceChoice } from "/src/components/SentenceChoice.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `const s = { status: "connected", did: "${CAT}", agent: null }; export const useSession = () => s;`,
    login: `export const useLoginPrompt = () => ({ requestLogin() {} });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "choice-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : /\/LoginPrompt$/.test(id) ? "\0login" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/app.mjs`).href)) as Page;
  for (const [key, text] of Object.entries(french)) page.i18n.addResource("fr", "translation", key, text);
  root = page.createRoot(dom.window.document.getElementById("root")!);
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});

const shown = async (d: SentenceResponse, onChosen?: (text: string) => void) => {
  await page.act(async () => root.render(page.createElement(page.SentenceChoice, { sentence: { details: d, failed: false, own: [], refresh() {} }, onChosen })));
  return dom.window.document.getElementById("root")!;
};

for (const [language, text] of [["en", (k: keyof typeof en.choosing.effect) => en.choosing.effect[k]], ["fr", (k: string) => french[`choosing.effect.${k}`]!]] as const) {
  test(`what a vote will do is said by the scores, ${language}`, async () => {
    await page.act(async () => void (await page.i18n.changeLanguage(language)));
    const both = [version("A", "import", "current", 9.7), version("B", "did:plc:bob", "waiting", 1)];
    let el = await shown(details(both, [{ text: "A", shown: true }, { text: "B", shown: false }]));
    assert.ok(el.textContent!.includes(text("stays")) && el.textContent!.includes(text("counts")));
    el = await shown(details(both, [{ text: "A", shown: true }, { text: "B", shown: true }]));
    assert.ok(el.textContent!.includes(text("replaces")) && !el.textContent!.includes(text("counts")));
    assert.ok(!/choosing\./.test(el.textContent!), "a key is shown instead of its text");
  });
}

test("one's own version has no button, and says why; the other can be chosen", async () => {
  await page.act(async () => void (await page.i18n.changeLanguage("en")));
  const chosen: string[] = [];
  const el = await shown(details([version("A", "import", "current", 1), version("B", CAT, "waiting", 1)], [{ text: "A", shown: true }]), (t) => chosen.push(t));
  assert.ok(el.textContent!.includes(en.choosing.own));
  const buttons = [...el.querySelectorAll("button")];
  assert.equal(buttons.length, 1);
  await new Promise((r) => setTimeout(r, 450));
  await page.act(async () => buttons[0]!.click());
  assert.deepEqual(chosen, ["A"]);
});
