// The activity page (ADR-0035) in the whole app rendered by jsdom, in English and in French: the figures, those that are
// not given, and the page before the first count. Layout needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import type { ActivityResponse } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.activity-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const DAY = "2026-12-24";
let counted: ActivityResponse | undefined;
let down = false;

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
  globalThis.fetch = (async (address: string) => {
    const url = new URL(address, "https://leksis.test");
    const json = (x: unknown) => new Response(JSON.stringify(x ?? { error: "not in this test" }), { status: x ? 200 : 404 });
    if (url.pathname !== "/api/activity") return json(undefined);
    if (down) throw new TypeError("fetch failed");
    return json(counted);
  }) as typeof fetch;
  const ENTRY = "virtual:activity";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "activity-test", enforce: "pre",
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
  down = false;
  counted = {
    to: DAY, since: "2026-12-21",
    week: {
      from: "2026-12-18", people: 1234, before: "few", sessions: { number: 17, languages: ["cy", "gv"] }, newcomers: "few", exercises: 5678, sentences: 12, votes: 0,
      languages: [{ language: "br", people: 1230 }, { language: "ar", people: "few" }, { language: "cy", people: "few" }],
      events: [{ kind: "language", day: DAY, language: "cy" }, { kind: "course", day: DAY, key: "br-course", title: "Kentel", version: "1.0.2" }, { kind: "language", day: DAY, language: "ar" }],
    },
    growth: {
      months: [{ month: "2026-11", people: "few", sentences: 0 }, { month: "2026-12", people: 1234, sentences: 12 }],
      back: [{ weeks: 1, share: 0.25 }, { weeks: 4, share: null }, { weeks: 8, share: null }], alsoTranslate: 0.5, big: [{ language: "br", people: 1230 }],
    },
  };
  session(NOBODY);
});

const doc = () => dom.window.document;
const wait = (ms = 60) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const main = () => doc().querySelector("main")!;
type Language = "en" | "fr";
const LANGUAGES = ["en", "fr"] as const;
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
const click = async (el: Element) => {
  await page.act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
  await wait();
};
function button(text: string, within: Element = main()): HTMLElement {
  const el = [...within.querySelectorAll<HTMLElement>("a, button")].find((x) => x.textContent!.trim() === text || x.getAttribute("aria-label") === text);
  assert.ok(el, `no "${text}": ${within.textContent}`);
  return el;
}
const part = (title: string) => [...main().querySelectorAll("section")].filter((x) => x.querySelector("h2, h3")!.textContent === title).at(-1)!;

for (const language of LANGUAGES) {
  const number = (n: number) => new Intl.NumberFormat(language).format(n);
  const share = (n: number) => new Intl.NumberFormat(language, { style: "percent" }).format(n);
  const few = say(language, "activity.few", { few: 5 });

  test(`${language}: without an account, the week then the growth, and few people are never counted`, async () => {
    await open("/activity", language);
    assert.equal(doc().title, `${say(language, "nav.activity")} · Leksis`);
    const figures = Object.fromEntries([...main().querySelectorAll("dl > div")].map((x) => [x.querySelector("dt")!.textContent, [...x.querySelectorAll("dd")].map((d) => d.textContent)]));
    assert.deepEqual(figures, {
      [say(language, "activity.people")]: [number(1234), say(language, "activity.before", { number: few })],
      [say(language, "activity.newcomers")]: [few], [say(language, "activity.languages")]: ["3"], [say(language, "activity.exercises")]: [number(5678)],
      [say(language, "activity.sentences")]: ["12"], [say(language, "activity.votes")]: ["0"],
    });
    const languages = part(say(language, "activity.byLanguage"));
    assert.deepEqual([...languages.querySelectorAll("li")].map((li) => li.textContent), [`Brezhoneg${number(1230)}`]);
    assert.match(languages.querySelector("p")!.textContent!, /العربية, Cymraeg$/);
    const without = part(say(language, "activity.without")).textContent!;
    assert.ok(without.includes(`${say(language, "activity.sessions")} 17`) && without.includes(`${say(language, "activity.sessionLanguages")} Cymraeg, Gaelg`), without);
    const happened = [...part(say(language, "activity.happened")).querySelectorAll("li")];
    assert.equal(happened.length, 2, "the languages of a day are one line");
    assert.equal(happened[1]!.querySelector("a")!.getAttribute("href"), "/plugins/br-course");
    const back = [...part(say(language, "activity.back")).querySelectorAll("li")].map((li) => li.textContent);
    const later = (n: number) => say(language, `activity.after_${n === 1 ? "one" : "other"}`, { count: n });
    assert.deepEqual(back, [`${later(1)}${share(0.25)}`, `${later(4)}${say(language, "activity.notYet")}`, `${later(8)}${say(language, "activity.notYet")}`]);
    const months = [...part(say(language, "activity.months")).querySelectorAll("li")];
    assert.ok(months[0]!.textContent!.endsWith(few) && !months[0]!.querySelector("[style]"), "no bar to guess from");
    assert.ok(months[1]!.textContent!.includes(say(language, "activity.soFar")));
    assert.ok(main().textContent!.includes(say(language, "activity.little").split("{{")[0]!));
    assert.doesNotMatch(main().textContent!, /\{\{|activity\./);
  });

  test(`${language}: before the first count, and without a network, then again`, async () => {
    counted = undefined;
    await open("/activity", language);
    assert.ok(main().textContent!.includes(say(language, "activity.notCounted")));
    down = true;
    await open("/activity", language);
    down = false;
    counted = { to: DAY, since: "2026-12-21", week: { from: DAY, people: 0, before: null, newcomers: 0, exercises: 0, sentences: 0, votes: 0, languages: [], events: [] }, growth: { months: [], back: [], alsoTranslate: null, big: [] } };
    await click(button(say(language, "learn.retry")));
    assert.ok(!main().textContent!.includes(say(language, "activity.without")), "an API from before the sessions");
    assert.ok(main().textContent!.includes(say(language, "activity.nothing")) && main().textContent!.includes(say(language, "activity.noneYet")));
    assert.equal(doc().querySelector("footer a[href='/activity']")!.textContent, say(language, "nav.activity"));
  });
}
