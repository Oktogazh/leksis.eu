// The leaderboards (ADR-0030) in the whole app rendered by jsdom, in English and in French: the lists, one's own row,
// and above all the choice to appear, which nothing makes for anybody.
// Layout, and the row that stays in view while one scrolls, need a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { ACCOUNT_METHODS, EXERCISE_BOARDS, LEADERBOARDS, type Leaderboard, type LeaderboardRow, type OwnPlace } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.leaderboards-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const [ANA, BOB, CAT] = ["a", "b", "c"].map((c) => `did:plc:${c.repeat(24)}`) as [string, string, string];
const LONG = "llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch.example.org";
const HANDLES: Record<string, string | null> = { [BOB]: LONG, [CAT]: null };

// ---- the server --------------------------------------------------------------------------------

let members: Set<string>;
let rows: LeaderboardRow[];
let mine: Partial<Record<Leaderboard, OwnPlace>>;
/** The calls to `/leaderboards…`: verb, path, what they carry. */
let asked: { verb: string; path: string; q: URLSearchParams; word: string | null; session: string | null }[];
let down: "" | "all" | "own" | "lost answer" = "";

function answer(verb: string, path: string, q: URLSearchParams, word: string | null): unknown {
  if (path === "/learn/me") return { learner: "l1", did: null, known: [], hidden: [], languages: {}, courses: {} };
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/leaderboards") {
    const listed = rows.filter((r) => r.did !== ANA || members.has(ANA));
    return { list: q.get("list"), period: q.get("period"), language: q.get("language"), from: q.get("period") === "all" ? null : "2026-12-01T00:00:00.000Z", rows: listed };
  }
  if (path !== "/leaderboards/me") return undefined;
  if (verb === "PUT") return members.add(ANA) && {};
  if (verb === "DELETE") return members.delete(ANA), {};
  const places = Object.fromEntries((word ? LEADERBOARDS : EXERCISE_BOARDS).map((l) => [l, mine[l] ?? { rank: null, why: "none", exercises: 0 }]));
  return { listed: word ? members.has(ANA) : null, places };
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
  repo: { getRecord: async () => Promise.reject(Object.assign(new Error("none"), { error: "RecordNotFound" })), listRecords: async () => ({ data: { records: [] } }) },
} } };
const CONNECTED = { status: "connected", did: ANA, handle: "ana.test", agent, profile: { interfaceLanguage: "en", languages: ["br", "ar"] } };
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
    const json = (x: unknown) => new Response(JSON.stringify(x ?? { error: "not in this test" }), { status: x ? 200 : 404 });
    if (url.hostname === "plc.directory") return json({ id: url.pathname.slice(1), service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.test" }] });
    if (url.pathname.endsWith("describeRepo")) return json(HANDLES[url.searchParams.get("repo")!] ? { handle: HANDLES[url.searchParams.get("repo")!] } : undefined);
    if (url.hostname !== "leksis.test") return json(undefined);
    const [path, verb, headers] = [url.pathname.replace(/^\/api/, ""), init?.method ?? "GET", new Headers(init?.headers)];
    const word = headers.get("authorization");
    if (path.startsWith("/leaderboards")) {
      asked.push({ verb, path, q: url.searchParams, word, session: headers.get("x-learner-session") });
      if (down === "all" || (down === "own" && path.endsWith("/me"))) throw new TypeError("fetch failed");
      if (down === "lost answer" && verb !== "GET") {
        answer(verb, path, url.searchParams, word);
        throw new TypeError("fetch failed");
      }
    }
    return json(answer(verb, path, url.searchParams, word));
  }) as typeof fetch;
  const ENTRY = "virtual:leaderboards";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "leaderboards-test", enforce: "pre",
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
  down = "";
  members = new Set([BOB, CAT]);
  asked = [];
  rows = [
    { did: BOB, rank: 1, value: 1482, exercises: 312, language: "br" },
    { did: ANA, rank: 2, value: 1377, exercises: 1, language: "br" },
    { did: CAT, rank: 2, value: 1377, exercises: 96, language: "br" },
  ];
  mine = { gap: { rank: 2, value: 1377, exercises: 1, language: "br" }, progress: { rank: null, why: "few", exercises: 7 }, votes: { rank: 4, value: 3, exercises: null, language: "br" } };
  session(CONNECTED);
});

const doc = () => dom.window.document;
const wait = (ms = 60) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const main = () => doc().querySelector("main")!;
const at = () => dom.window.location.pathname + dom.window.location.search;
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
/** Each row: place, name with what is under it, value. */
const table = () => [...main().querySelectorAll("ol > li")].map((li) => [...li.firstElementChild!.children].map((x) => x.textContent!));
const ownRow = () => main().querySelector<HTMLElement>("li[aria-current]");
const said = () => main().textContent!;
const joins = () => asked.filter((a) => a.verb !== "GET").map((a) => [a.verb, a.word]);

for (const language of LANGUAGES) {
  const number = (n: number) => new Intl.NumberFormat(language).format(n);
  const exercises = (n: number) => say(language, `boards.exercises_${n === 1 ? "one" : "other"}`, { n });

  test(`${language}: looking never makes anybody appear, and one's place is one's own`, async () => {
    await open("/leaderboards", language);
    // The first of one's languages, fill the gap, this month.
    assert.deepEqual(asked.filter((a) => a.path === "/leaderboards").at(-1)!.q.toString(), "list=gap&period=month&language=br");
    const you = say(language, "boards.you");
    assert.deepEqual(table(), [
      ["1", `${LONG}${exercises(312)}`, number(1482)],
      ["2", `${say(language, "choosing.someone")}${exercises(96)}`, number(1377)],
      ["2", `${you}${say(language, "boards.onlyYou")}${exercises(1)}`, number(1377)],
    ]);
    assert.ok(ownRow()!.className.includes("sticky"));
    assert.ok(said().includes(say(language, "boards.ask.public")), "what becomes public is said before the button");
    // Every list, period and language, and the way back: still nothing asked.
    for (const list of LEADERBOARDS) await open(`/leaderboards?l=br&list=${list}&period=week`, language);
    await click(button(say(language, "boards.all")));
    assert.match(at(), /l=\*/);
    assert.equal(asked.at(-1)!.q.get("language"), null);
    assert.deepEqual(joins(), []);
    assert.ok(!members.has(ANA));
    for (const a of asked.filter((x) => x.path.endsWith("/me"))) assert.equal(a.word, `Bearer ${ACCOUNT_METHODS.getOwnPlaces}`);
    for (const a of asked.filter((x) => !x.path.endsWith("/me"))) assert.deepEqual([a.word, a.session], [null, null], "a list is asked for without saying who asks");
  });

  test(`${language}: one press to appear, one press to stop`, async () => {
    await open("/leaderboards?l=br&list=gap&period=week", language);
    await click(button(say(language, "boards.ask.agree")));
    assert.deepEqual(joins(), [["PUT", `Bearer ${ACCOUNT_METHODS.joinLeaderboards}`]]);
    assert.ok(said().includes(say(language, "boards.listed.title")));
    assert.equal(doc().activeElement!.getAttribute("aria-labelledby"), "appearing");
    // Now where it belongs, once.
    assert.deepEqual(table().map(([rank, who]) => [rank, who!.startsWith(say(language, "boards.you"))]), [["1", false], ["2", true], ["2", false]]);
    assert.ok(!said().includes(say(language, "boards.onlyYou")));
    await click(button(say(language, "boards.listed.stop")));
    assert.deepEqual(joins().at(-1), ["DELETE", `Bearer ${ACCOUNT_METHODS.leaveLeaderboards}`]);
    assert.ok(!members.has(ANA));
    assert.ok(said().includes(say(language, "boards.ask.title")));
    assert.ok(ownRow()!.textContent!.includes(say(language, "boards.onlyYou")));
  });

  test(`${language}: without an answer, nothing is taken for granted`, async () => {
    await open("/leaderboards?l=br&list=gap&period=week", language);
    await click(button(say(language, "boards.ask.agree")));
    down = "all";
    await click(button(say(language, "boards.listed.stop")));
    assert.ok(said().includes(say(language, "boards.listed.failed")));
    assert.ok(members.has(ANA));
    // The request arrived, its answer did not: the next reading tells.
    down = "lost answer";
    await click(button(say(language, "boards.listed.stop")));
    assert.ok(!members.has(ANA));
    assert.ok(said().includes(say(language, "boards.ask.title")));
    assert.ok(!main().querySelector("[role=alert]"));
    down = "all";
    await click(button(say(language, "boards.ask.agree")));
    assert.ok(said().includes(say(language, "boards.ask.failed")));
    down = "own";
    await click(button(say(language, "learn.retry")));
    assert.ok(said().includes(say(language, "boards.ownFailed")));
    assert.equal(table().length, 2, "the list shows without one's own place");
  });

  test(`${language}: why one has no place, and what the lists cannot know`, async () => {
    await open("/leaderboards?l=br&list=progress&period=month", language);
    assert.ok(ownRow()!.textContent!.includes(say(language, "boards.why.few", { done: 7, needed: 20 })));
    assert.equal(table()[0]![2], `+${number(1482)}`);
    const day = (d: string) => new Intl.DateTimeFormat(language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(d));
    assert.ok(said().includes(say(language, "boards.from", { date: day("2026-12-01") })));
    assert.ok(said().includes(say(language, "boards.since", { date: day("2026-12-21") })), "the month began before exercises were kept");
    await open("/leaderboards?l=br&list=votes&period=all", language);
    assert.ok(!said().includes(say(language, "boards.since", { date: day("2026-12-21") })));
    rows = [];
    mine = {};
    await open("/leaderboards?l=br&list=rating&period=all", language);
    assert.ok(said().includes(say(language, "boards.empty")));
    assert.ok(said().includes(say(language, "boards.sameToday")));
    assert.deepEqual(table(), [["", `${say(language, "boards.you")}${say(language, "boards.why.none")}`]]);
  });

  test(`${language}: logged out`, async () => {
    session(NOBODY);
    dom.window.localStorage.clear();
    await open("/leaderboards?l=br&list=votes&period=week", language);
    assert.equal(table().length, 3);
    await click(button(say(language, "boards.loginPlace")));
    assert.ok(doc().querySelector("[role=dialog]"), "the login is offered");
    assert.ok(![...main().querySelectorAll("button")].some((b) => b.textContent === say(language, "boards.ask.agree")));
    assert.deepEqual(joins(), []);
    assert.ok(asked.every((a) => a.word === null));
  });

  test(`${language}: the menu, the list, the period and a language more`, async () => {
    await open("/progress", language);
    await click(button(say(language, "nav.leaderboards")));
    assert.equal(at(), "/leaderboards");
    assert.equal(doc().title, `${say(language, "nav.leaderboards")} · Leksis`);
    const select = main().querySelector("select")!;
    assert.deepEqual([...select.options].map((o) => o.textContent), LEADERBOARDS.map((l) => say(language, `boards.lists.${l}`)));
    await page.act(async () => {
      Object.getOwnPropertyDescriptor(dom.window.HTMLSelectElement.prototype, "value")!.set!.call(select, "votes");
      select.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
    });
    await wait();
    await click(button(say(language, "boards.periods.all")));
    assert.equal(at(), "/leaderboards?list=votes&period=all");
    await click([...main().querySelectorAll("button[aria-pressed]")].find((b) => b.querySelector("[lang=ar]"))!);
    assert.equal(at(), "/leaderboards?l=ar&list=votes&period=all");
    await click(button(say(language, "boards.otherLanguage")));
    assert.ok(main().querySelector("input"), "the search of languages");
    await click(main().querySelector("a[href='/progress']")!);
    assert.equal(at(), "/progress");
  });
}
