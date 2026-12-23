// The play screen (PlayPage) rendered in jsdom, in English and in French: its one button, what
// comes in which order, and what is gone. Layout (what fits above a keyboard) needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { roundAction, sentenceSize } from "../src/lib/play-screen";

test("Check once every place is filled, Skip until then", () => {
  assert.equal(roundAction("", 3), "skip");
  assert.equal(roundAction("ab", 3), "skip");
  assert.equal(roundAction("a  ", 3), "skip", "a space fills nothing");
  assert.equal(roundAction("abc", 3), "check");
  assert.equal(roundAction("e\u0301", 2), "skip", "a letter and its accent are one place");
  assert.equal(roundAction("e\u0301", 1), "check");
  assert.equal(roundAction("", 0), "skip");
});

test("a long sentence is written smaller on a phone, never under 16 px", () => {
  assert.match(sentenceSize("Bremañ em eus c'hoant deskiñ."), /^text-2xl /);
  assert.match(sentenceSize("a".repeat(100)), /^text-xl /);
  assert.match(sentenceSize("a".repeat(200)), /^text-lg /);
  assert.match(sentenceSize("日".repeat(50)), /^text-xl /, "a wide glyph counts for two");
});

// ---- the page ------------------------------------------------------------------------------

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.play-screen-test`;
const corpus = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n")
    .map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(corpus("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(corpus("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const SENTENCE = "Bremañ em eus c'hoant deskiñ.";
const rating = (r: number) => ({ r, rd: 90, vol: 0.06 });
const mask = {
  id: "word-part:17-21", kind: "word-part", start: 17, end: 21, answers: ["oant"], rating: rating(100),
  plays: 3, correct: 2, draws: 0, relevance: 1, state: "proven", createdAt: "2026-12-01T00:00:00Z",
};
let played: Record<string, unknown> = {};
let sent: { answer: string; try: number }[] = [];
const answers = (path: string, body: string | undefined): unknown => {
  if (path === "/corpora/languages") return { languages: ["br", "fr", "uk"].map((language) => ({ language, segments: 60 })) };
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me") return { learner: "l1", did: null, known: [], hidden: [], languages: played, courses: {} };
  if (path.startsWith("/learn/next"))
    return {
      item: { kind: "segment", key: "k1", language: "br", text: SENTENCE, origin: { corpus: "br-fluens", address: 1 }, difficulty: null },
      exercise: { text: SENTENCE, masks: [mask] }, hint: { language: "fr", text: "Maintenant j’ai envie d’apprendre." },
      learner: { rating: rating(300), plays: 0 }, lately: [],
    };
  if (path === "/learn/attempts") {
    const attempt = JSON.parse(body!) as { answer: string; try: number };
    sent.push(attempt);
    const right = attempt.answer === "oant";
    return {
      attempt: "a1", exercise: "s:k1", maskId: mask.id, stored: true, verdict: right ? "correct" : "wrong", score: right ? 1 : 0, solution: "oant",
      learner: { before: rating(300), after: rating(right ? 309 : 273), weight: 1 }, mask: { before: rating(100), after: rating(95), state: "proven" },
    };
  }
  return undefined;
};

type Page = {
  PlayPage: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  i18n: { addResourceBundle: (l: string, ns: string, texts: unknown) => void; changeLanguage: (l: string) => Promise<unknown>; options: { keySeparator?: unknown } };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/?study=br", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => undefined;
  w.HTMLElement.prototype.scrollTo = () => undefined;
  const globals = { window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const body = answers(url.replace(/^\/api/, ""), init?.body as string | undefined);
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  // Vite compiles the page, as for the app; the account is nobody's.
  const ENTRY = "virtual:play";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { PlayPage } from "/src/pages/PlayPage.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => ({ status: "disconnected", did: null, agent: null, profile: null });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "play-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /auth\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "play.mjs" } } },
  });
  // Vite set it to "production", where React has no `act`.
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/play.mjs`).href)) as Page;
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});
beforeEach(() => {
  sent = [];
  played = {};
});

const $ = <T extends Element = HTMLElement>(selector: string) => dom.window.document.querySelector<T>(selector);
const text = () => $("main")!.textContent!;
const wait = (ms = 60) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const buttons = () => [...dom.window.document.querySelectorAll("form p[lang=br] button")] as HTMLButtonElement[];
const click = async (el: HTMLElement) => {
  await page.act(async () => el.click());
  await wait();
};
async function type(value: string) {
  const input = $<HTMLInputElement>("form input")!;
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
const enter = async () => {
  await page.act(async () => void $("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  await wait();
};
async function open(language: "en" | "fr") {
  if (root) await page.act(async () => root!.unmount());
  if (language === "fr") {
    const tree: Record<string, unknown> = {};
    for (const [path, value] of Object.entries(french)) {
      const keys = path.split(".");
      let at = tree;
      for (const k of keys.slice(0, -1)) at = (at[k] ??= {}) as Record<string, unknown>;
      at[keys.at(-1)!] = value;
    }
    page.i18n.addResourceBundle("fr", "translation", tree);
  }
  await page.i18n.changeLanguage(language);
  root = page.createRoot($("#root")!);
  await page.act(async () => root!.render(page.createElement(page.PlayPage, { course: null })));
  await wait();
}

const SAID = {
  en: { skip: "Skip", check: "Check", next: "Next", show: "Show the translation", plus: "Practise another language", right: "Right!", wrong: "Not quite.", contest: "Unfit for learning", improve: "Improve", gone: ["Fill the gap", "Items come at random", "See the courses", "Studying"] },
  fr: { skip: "Passer", check: french["learn.check"]!, next: "Suivant", show: french["learn.showHint"]!, plus: "Pratiquer une autre langue", right: french["learn.correct"]!, wrong: french["learn.wrong"]!, contest: french["learn.contestUnfit"]!, improve: french["choosing.improve"]!, gone: ["Complétez le mot", "Les phrases sont tirées", "Voir les cours", "Langue étudiée"] },
};

for (const language of ["en", "fr"] as const) {
  const said = SAID[language];

  test(`${language}: the chips, the sentence, its button, the translation line, and nothing before them`, async () => {
    await open(language);
    for (const gone of said.gone) assert.ok(!text().includes(gone), gone);
    const main = $("main")!;
    assert.deepEqual([...main.children].slice(0, 2).map((e) => e.tagName), ["H1", "NAV"]);
    assert.equal(main.children[0]!.className, "sr-only");
    const bar = main.children[1]!;
    const plus = bar.querySelector("select")!;
    assert.ok(bar.firstElementChild!.contains(plus), "the plus is on the left");
    assert.equal(plus.getAttribute("aria-label"), said.plus);
    assert.deepEqual([...plus.options].map((o) => o.value), ["br", "fr", "uk"]);
    // Never played yet, and there with its level all the same.
    assert.match(bar.querySelector("li")!.textContent!, /300$/);
    const sentence = $("form")!.firstElementChild!;
    assert.deepEqual(buttons().map((b) => b.textContent), [said.skip]);
    assert.equal(sentence.lastElementChild, buttons()[0], "the button ends the sentence");
    assert.equal(buttons()[0]!.lang, language);
    assert.ok(sentence.nextElementSibling!.textContent!.startsWith(said.show));
    assert.ok(!text().includes("Maintenant"));
  });

  test(`${language}: Check when every place is filled, then Next in its place, and the points`, async () => {
    await open(language);
    await type("oan");
    assert.deepEqual(buttons().map((b) => b.textContent), [said.skip]);
    await enter();
    assert.equal(sent.length, 0, "Enter never skips");
    await type("oant");
    assert.deepEqual(buttons().map((b) => b.textContent), [said.check]);
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => a.answer), ["oant"]);
    assert.deepEqual(buttons().map((b) => b.textContent), [said.next]);
    assert.ok(text().includes(`${said.right} +9`));
    assert.ok(text().includes("Maintenant"));
    assert.ok(text().includes(said.improve));
  });

  test(`${language}: Skip gives the answer, and reporting a problem stays reachable`, async () => {
    await open(language);
    await type("oa");
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => a.answer), ["?"]);
    assert.ok(text().includes(said.wrong));
    assert.deepEqual(buttons().map((b) => b.textContent), [said.next]);
    assert.ok(text().includes(said.contest));
    assert.ok(text().includes(said.improve));
  });
}

test("the languages practised are chips with their levels; the plus plays another one", async () => {
  played = {
    fr: { rating: rating(977), plays: 9, lastPlayedAt: "2026-12-20T00:00:00Z" },
    br: { rating: rating(300), plays: 2, lastPlayedAt: "2026-12-22T00:00:00Z" },
  };
  await open("en");
  const chips = () => [...$("main nav")!.querySelectorAll("li")].map((li) => li.textContent!.replace(/^.*?(\d*)$/, "$1"));
  assert.deepEqual(chips(), ["300", "977"]);
  const plus = $<HTMLSelectElement>("main nav select")!;
  await page.act(async () => {
    plus.value = "uk";
    plus.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  await wait();
  assert.equal($("main nav [aria-pressed=true]")!.querySelector("bdi")!.lang, "uk");
  assert.equal(chips().length, 3);
});
