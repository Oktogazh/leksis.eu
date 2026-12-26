// Translate, in the whole app rendered by jsdom, in English and in French: its home, its settings, Write,
// what Send does with and without a network, Judge and its votes, Yours, and the way from an exercise and
// back (ADR-0029).
// Layout, a phone's keyboard and scrolling need a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { learnerTarget, type LeksisSegmentRecord, type LeksisVoteRecord, type SentenceVersion } from "@leksis/types";
import en from "../src/i18n/locales/en.json";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.translate-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

// ---- the API -----------------------------------------------------------------------------------

const LONG = "Leksis-ha-geriadurioù-brezhonek-ha-saozneg-an-oabl-ledan";
const CORPORA = { inv: { title: "Good readings", source: "en" }, "br-fluens": { title: LONG, source: "br" } } as const;
type Corpus = keyof typeof CORPORA;
const SENTENCE = "Bremañ em eus c'hoant deskiñ.";
const FRENCH = "Maintenant j’ai envie d’apprendre.";
let texts: Record<string, Record<string, string>>;
/** No answer from anything. */
let down = false;
let written: { key: string; record: LeksisSegmentRecord }[] = [];
/** What others wrote of some sentences, `corpus.address` → their versions, the best first. */
let people: Record<string, { text: string; score: number }[]> = {};
/** The votes of ANA on her PDS, by key. */
let votes: Map<string, LeksisVoteRecord>;
/** The API has not received what was written since. */
let lagging = false;
/** What it knew when it began to. */
let knownVotes: Map<string, LeksisVoteRecord>;
let refusesVotes = false;
let closed = false;
/** What a vote of ANA weighs. */
const WEIGHT = 9.7;
/** The request being answered carries the account's word. */
let vouched = false;
let asked: { path: string; q: URLSearchParams; body: unknown }[] = [];
let answersContest: (() => void) | null = null;
let slowContest = false;

const others = (corpus: string, address: number, language: string) => Object.entries(texts[`${corpus}.${address}`] ?? {}).filter(([l]) => l !== language).map(([l, text]) => ({ language: l, text }));
const missing = (language: string, corpus: string | null) =>
  Object.keys(texts).filter((p) => !texts[p]![language] && (!corpus || p.startsWith(`${corpus}.`))).map((p) => ({ corpus: p.split(".")[0] as Corpus, address: Number(p.split(".")[1]) }));
const mask = { id: "word-part:17-21", kind: "word-part", start: 17, end: 21, answers: ["oant"], rating: { r: learnerTarget(300), rd: 90, vol: 0.06 }, plays: 3, correct: 2, draws: 0, relevance: 1, state: "proven", createdAt: "2026-12-01T00:00:00Z" };
const rating = (r: number) => ({ r, rd: 90, vol: 0.06 });

/** Told to the account itself alone. */
const weighed = () => (did() !== ANA ? { weight: 1 } : vouched ? { weight: WEIGHT } : {});

/** A sentence's versions as the API tallies them, for the sentences in `people`. */
function tallied(place: string, language: string) {
  const by = [...knownVotes].filter(([, v]) => `${v.renders.corpus}.${v.renders.address}` === place && v.language === language);
  const mine = lagging ? [] : written.filter((w) => `${w.record.renders.corpus}.${w.record.renders.address}` === place && w.record.language === language);
  const all = [...(people[place] ?? []).map((v) => ({ ...v, author: BOB })), ...mine.map((w) => ({ text: w.record.text, score: WEIGHT, author: ANA }))].map((v) => {
    const vote = by.find(([, x]) => x.text === v.text)?.[1].vote;
    const score = vote === undefined ? v.score : v.author === ANA ? (vote === "for" ? WEIGHT : -WEIGHT) : v.score + (vote === "for" ? WEIGHT : -WEIGHT);
    return { ...v, score: Math.round(score * 10) / 10 };
  }).sort((a, b) => b.score - a.score);
  const versions = all.map((v, i): SentenceVersion => ({
    text: v.text, authors: [v.author], uri: null, createdAt: "2026-12-01T00:00:00Z", status: i ? "waiting" : "current", score: v.score, agreements: 0, from: "en", outdated: false,
  }));
  return {
    versions, text: versions[0]?.text ?? null, ...weighed(),
    votes: did() !== ANA ? [] : [
      ...mine.map((w) => ({ uri: `at://${ANA}/eu.leksis.segment/${w.key}`, text: w.record.text, vote: "for", ...weighed(), written: true })),
      ...by.map(([k, v]) => ({ uri: `at://${ANA}/eu.leksis.vote/${k}`, text: v.text, vote: v.vote, ...weighed() })),
    ],
  };
}

function answer(path: string, q: URLSearchParams, body: unknown): unknown {
  const language = q.get("language")!;
  if (path === "/corpora/languages") return { languages: ["br", "fr", "gv", "ar"].map((l) => ({ language: l, segments: 60 })) };
  if (path === "/corpora/work")
    return {
      language, corpora: (Object.keys(CORPORA) as Corpus[]).map((corpus) => {
        const total = Object.keys(texts).filter((p) => p.startsWith(`${corpus}.`)).length;
        const toWrite = missing(language, corpus).length;
        return { corpus, title: CORPORA[corpus].title, total, toWrite, toJudge: total - toWrite, ...(corpus === "inv" && { first: true }) };
      }),
    };
  if (path === "/corpora/write") {
    const not = (q.get("not") ?? "").split(",");
    const all = missing(language, q.get("corpus"));
    // None is missing: those this account has not written.
    const better = Object.keys(texts).filter((p) => texts[p]![language] && (!q.get("corpus") || p.startsWith(`${q.get("corpus")}.`)) && !written.some((w) => w.record.language === language && `${w.record.renders.corpus}.${w.record.renders.address}` === p))
      .map((p) => ({ corpus: p.split(".")[0] as Corpus, address: Number(p.split(".")[1]) }));
    const next = (all.length ? all : better).filter((p) => !not.includes(`${p.corpus}.${p.address}`)).slice(0, Number(q.get("limit"))).map((p) => {
      const has = others(p.corpus, p.address, language);
      const help = (q.get("with") ?? "").split(",").flatMap((l) => has.filter((x) => x.language === l));
      return { ...p, label: null, licence: "CC-BY-4.0", sourceLanguage: CORPORA[p.corpus].source, texts: help.length ? help : has.filter((x) => x.language === CORPORA[p.corpus].source), languages: has.length, text: texts[`${p.corpus}.${p.address}`]![language] ?? null };
    });
    return { next, left: all.length };
  }
  if (path === "/corpora/judge") {
    const not = (q.get("not") ?? "").split(",");
    const all = Object.keys(texts).filter((p) => texts[p]![language]);
    const [corpus, address] = all.find((p) => !not.includes(p))?.split(".") ?? [];
    return { next: corpus ? { corpus, address: Number(address), difficulty: null } : null, left: all.length };
  }
  if (path === "/corpora/written")
    return {
      texts: lagging ? [] : written.filter((w) => w.record.language === language).reverse().map((w) => {
        const place = `${w.record.renders.corpus}.${w.record.renders.address}`;
        const { versions, text } = tallied(place, language);
        const v = versions.find((x) => x.text === w.record.text)!;
        const has = others(w.record.renders.corpus, w.record.renders.address, language);
        return {
          uri: `at://${ANA}/eu.leksis.segment/${w.key}`, corpus: w.record.renders.corpus, address: w.record.renders.address, language, text: w.record.text, at: "",
          source: (q.get("with") ?? "").split(",").flatMap((l) => has.filter((x) => x.language === l))[0] ?? has[0], version: { status: v.status, score: v.score }, shown: text === v.text ? null : text,
        };
      }),
      next: null,
    };
  if (path === "/corpora/contributions")
    return {
      contributions: q.getAll("uri").map((uri) => {
        if (lagging) return { uri, state: "unknown" };
        if (!uri.includes("/eu.leksis.vote/")) return written.some((w) => uri.endsWith(`/${w.key}`)) ? { uri, state: "indexed", version: "current" } : { uri, state: "removed" };
        if (refusesVotes) return { uri, state: "refused", reason: "unknown-version" };
        return { uri, state: votes.has(uri.split("/").at(-1)!) ? "indexed" : "removed" };
      }),
    };
  const sentence = /^\/corpora\/([^/]+)\/sentences\/(\d+)(\/languages)?$/.exec(path);
  if (sentence) {
    const [, corpus, n] = sentence as unknown as [string, Corpus, string];
    const address = Number(n);
    if (sentence[3]) return { languages: others(corpus, address, language) };
    const has = texts[`${corpus}.${address}`];
    if (!has) return undefined;
    const from = q.get("from") ?? CORPORA[corpus].source;
    const judged = people[`${corpus}.${address}`] && language === "gv" ? tallied(`${corpus}.${address}`, language) : null;
    const text = judged ? judged.text : (has[language] ?? null);
    return {
      corpus, language, address, label: null, source: { language: from, text: has[from] }, text, state: text ? "translated" : "to-translate", outdated: false, disputed: false,
      neighbours: [], versions: text ? [{ text, authors: ["did:plc:bob"], uri: null, createdAt: "2026-12-01T00:00:00Z", status: "current", score: 1, agreements: 0, from: null, outdated: false }] : [],
      history: [], others: Object.entries(has).map(([l, x]) => ({ language: l, text: x, state: "translated" })), languages: others(corpus, address, language).length,
      sourceLanguage: CORPORA[corpus].source, licence: "CC-BY-4.0", owner: null, closed, votes: [], effects: [], ...weighed(), ...judged,
    };
  }
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me") return { learner: "l1", did: null, known: [], hidden: [], languages: { gv: { rating: rating(790), plays: 9 }, br: { rating: rating(300), plays: 3 } }, courses: {} };
  if (path.startsWith("/learn/next"))
    return {
      item: { kind: "segment", key: "k1", language: "br", text: SENTENCE, origin: { corpus: "br-fluens", address: 1 }, difficulty: null },
      exercise: { text: SENTENCE, masks: [mask] }, hint: { language: "fr", text: FRENCH }, learner: { rating: rating(300), plays: 0 }, lately: [],
    };
  if (path === "/learn/attempts") {
    const right = (body as { answer: string }).answer === "oant";
    return {
      attempt: "a1", exercise: "s:k1", maskId: mask.id, stored: true, verdict: right ? "correct" : "wrong", score: right ? 1 : 0, solution: "oant",
      learner: { before: rating(300), after: rating(right ? 309 : 273), weight: 1 }, mask: { before: rating(100), after: rating(95), state: "proven" },
    };
  }
  if (path === "/learn/attempts/a1/contest") return { scope: (body as { reason: string }).reason === "translation" ? "none" : "mask", learner: rating(300), takenBack: false };
  return undefined;
}

// ---- the page ----------------------------------------------------------------------------------

type Page = {
  App: unknown; ThemeProvider: unknown; StrictMode: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  forgetExercise: () => void; forgetNext: () => void; send: () => Promise<void>;
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;
const [ANA, BOB] = ["did:plc:ana", "did:plc:bob"];
const did = () => (globalThis as unknown as { testSession: { did: string | null } }).testSession.did;
const agent = { com: { atproto: {
  server: { getServiceAuth: async () => ({ data: { token: "a.b.c" } }) },
  repo: {
    getRecord: async () => Promise.reject(new Error("no account in this test")),
    putRecord: async ({ collection, rkey, record }: { collection: string; rkey: string; record: LeksisSegmentRecord | LeksisVoteRecord }) => {
      if (down) throw Object.assign(new Error("fetch failed"), { status: 1 });
      if (record.$type === "eu.leksis.vote") {
        votes.set(rkey, record);
        if (!lagging && !refusesVotes) knownVotes.set(rkey, record);
      } else if (collection === "eu.leksis.segment") {
        written.push({ key: rkey, record });
        texts[`${record.renders.corpus}.${record.renders.address}`]![record.language] = record.text;
      }
      return { data: { cid: "c1" } };
    },
    deleteRecord: async ({ rkey }: { rkey: string }) => {
      if (down) throw Object.assign(new Error("fetch failed"), { status: 1 });
      written = written.filter((w) => w.key !== rkey);
      votes.delete(rkey);
      if (!lagging) knownVotes.delete(rkey);
    },
  },
} } };
const CONNECTED = { status: "connected", did: ANA, handle: "ana.test", agent, profile: { interfaceLanguage: "en", languages: ["fr", "gv"] } };
const NOBODY = { status: "disconnected", did: null, handle: null, agent: null, profile: null };
const session = (s: unknown) => Object.defineProperty(globalThis, "testSession", { value: s, configurable: true });

before(async () => {
  console.warn = () => undefined; // Failures are provoked here.
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = ((_x: number, y: number) => Object.defineProperty(w, "scrollY", { value: y, configurable: true })) as typeof w.scrollTo;
  w.HTMLElement.prototype.scrollTo = () => undefined;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (address: string, init?: RequestInit) => {
    if (down) throw new TypeError("fetch failed");
    const url = new URL(address, "https://leksis.test");
    const path = url.pathname.replace(/^\/api/, "");
    const body = init?.body ? JSON.parse(init.body as string) : null;
    asked.push({ path, q: url.searchParams, body });
    if (slowContest && path.endsWith("/contest")) await new Promise<void>((r) => (answersContest = r));
    vouched = new Headers(init?.headers).has("authorization");
    const found = answer(path, url.searchParams, body);
    return new Response(JSON.stringify(found ?? { error: "not in this test" }), { status: found ? 200 : 404 });
  }) as typeof fetch;
  const ENTRY = "virtual:translate";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { forgetExercise } from "/src/lib/play-return.ts"; export { forgetNext } from "/src/lib/translate-next.ts"; export { send } from "/src/lib/translations.ts";
      export { act, createElement, StrictMode } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "translate-test", enforce: "pre",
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
beforeEach(async () => {
  await page.act(async () => root?.unmount());
  root = undefined;
  down = slowContest = lagging = refusesVotes = closed = false;
  people = {};
  votes = new Map();
  knownVotes = new Map();
  Object.defineProperty(dom.window.navigator, "onLine", { value: true, configurable: true });
  written = [];
  texts = { "br-fluens.1": { br: SENTENCE, fr: FRENCH, cy: "Nawr dw i eisiau dysgu." } };
  for (let i = 1; i <= 14; i++) texts[`inv.${i}`] = { en: `Sentence ${i}.`, fr: `Phrase ${i}.`, cy: `Brawddeg ${i}.`, de: `Satz ${i}.` };
  texts["inv.14"]!.gv = "Raa 14.";
  // Not cleared: an empty storage would leave what the page holds in memory.
  dom.window.localStorage.setItem("leksis.translations.v1", "{}");
  dom.window.sessionStorage.clear();
  page.forgetExercise();
  page.forgetNext();
  touch(false);
  session(CONNECTED);
});

const doc = () => dom.window.document;
const $ = <T extends Element = HTMLElement>(selector: string) => doc().querySelector<T>(selector);
const wait = (ms = 80) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const main = () => $("main")!.textContent!;
const at = () => dom.window.location.pathname + dom.window.location.search;
type Language = "en" | "fr";
const LANGUAGES = ["en", "fr"] as const;
const say = (language: Language, key: string, values: Record<string, unknown> = {}): string =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{{${k}}}`, String(v)), language === "fr" ? french[key]! : (key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string));
function touch(on: boolean) {
  dom.window.matchMedia = ((q: string) => ({ matches: on && /coarse|hover: none/.test(q), addEventListener() {}, removeEventListener() {} })) as unknown as typeof dom.window.matchMedia;
}
async function mount() {
  root = page.createRoot($("#root")!);
  await page.act(async () => root!.render(page.createElement(page.StrictMode, { children: page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) }) })));
  await wait();
}
async function open(address: string, language: Language) {
  await page.act(async () => root?.unmount());
  dom.window.history.replaceState(null, "", address);
  await page.i18n.changeLanguage(language);
  await mount();
}
const click = async (el: Element) => {
  await page.act(async () => void el.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true, cancelable: true })));
  await wait();
};
/** The first link or button with this text or this name. */
function named(text: string, within = "#root"): HTMLElement {
  const all = [...doc().querySelectorAll<HTMLElement>(`${within} a, ${within} button`)];
  const el = all.find((x) => x.textContent!.trim() === text || x.getAttribute("aria-label") === text) ?? all.find((x) => x.textContent!.includes(text));
  assert.ok(el, `no "${text}" on ${at()}: ${$("#root")!.textContent}`);
  return el;
}
const follow = (text: string, within = "main") => click(named(text, within));
const field = () => $<HTMLTextAreaElement>("main textarea")!;
async function type(value: string) {
  const el = field();
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype, "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
const key = async (el: Element, name: string, more: object = {}) => {
  await page.act(async () => void el.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: name, bubbles: true, cancelable: true, ...more })));
  await wait();
};
const quotes = () => [...doc().querySelectorAll<HTMLElement>("main dd")].map((d) => [d.lang, d.textContent]);
async function online(yes: boolean) {
  down = !yes;
  Object.defineProperty(dom.window.navigator, "onLine", { value: yes, configurable: true });
  if (yes) await page.act(async () => void dom.window.dispatchEvent(new dom.window.Event("online")));
  await page.act(() => page.send());
  await wait();
}

// ---- the home ----------------------------------------------------------------------------------

for (const language of LANGUAGES) {
  test(`${language}: the home has the languages with their levels, "Any" first, then what is left in each corpus`, async () => {
    await open("/?study=br", language); // Where the levels come from.
    await open("/translate?l=gv", language);
    const chips = [...doc().querySelectorAll<HTMLElement>("main ul button[aria-pressed]")];
    const here = chips.find((c) => c.getAttribute("aria-pressed") === "true")!;
    assert.match(here.textContent!, /790$/);
    const cards = [...doc().querySelectorAll<HTMLElement>("main section[aria-label]")];
    assert.deepEqual(cards.map((c) => c.getAttribute("aria-label")), [say(language, "translating.any"), "Good readings", LONG]);
    assert.ok(cards[1]!.textContent!.includes(`${say(language, "translating.toWrite_other", { count: 13 })} · ${say(language, "translating.toJudge_one", { count: 1 })}`), cards[1]!.textContent!);
    assert.match(cards[1]!.textContent!, /7\s?% (written|écrit)/);
    assert.deepEqual(cards.map((c) => c.textContent!.includes(say(language, "translating.first"))), [false, true, false], "the one that goes first says so");
    for (const card of cards) assert.deepEqual([...card.querySelectorAll("a")].map((a) => a.firstChild!.textContent), [say(language, "translating.write"), say(language, "translating.judge")]);
    assert.equal(cards[1]!.querySelector("a")!.getAttribute("href"), "/translate/gv/write?corpus=inv");
    assert.equal($("header nav [aria-current]")!.textContent, say(language, "nav.translate"));
  });

  test(`${language}: the settings hold at once, are remembered, and close by the cross, Escape or a tap beside`, async () => {
    const dialog = () => $("[role=dialog]");
    const opener = say(language, "translating.settings");
    await open("/translate?l=gv", language);
    await follow(opener);
    assert.ok(dialog()!.contains(doc().activeElement));
    await follow(say(language, "translating.anyLevel"), "[role=dialog]");
    await follow(say(language, "translating.asInText"), "[role=dialog]");
    const help = () => [...dialog()!.querySelectorAll("ul button bdi")].map((b) => (b as HTMLElement).lang);
    const before = help();
    assert.ok(before.length > 0 && before.length <= 3, before.join());
    await click(dialog()!.querySelector("ul button")!);
    assert.deepEqual(help(), before.slice(1));
    await follow(say(language, "choosing.closeDialog"), "[role=dialog]");
    assert.ok(!dialog());
    assert.ok(doc().activeElement === named(opener, "main"));

    await open("/translate?l=gv", language);
    await follow(opener);
    assert.deepEqual([...dialog()!.querySelectorAll("[aria-pressed=true]")].map((b) => b.textContent), [say(language, "translating.anyLevel"), say(language, "translating.asInText")]);
    assert.deepEqual(help(), before.slice(1));
    await key(doc().activeElement!, "Escape");
    assert.ok(!dialog(), "Escape");
    await follow(opener);
    await page.act(async () => void $(".fixed.inset-0")!.dispatchEvent(new dom.window.MouseEvent("mousedown", { bubbles: true })));
    assert.ok(!dialog(), "a tap beside");
    await follow(say(language, "translating.write"));
    const q = asked.findLast((a) => a.path === "/corpora/write")!.q;
    assert.deepEqual([q.get("level"), q.get("order"), q.get("with")], [null, "text", before.slice(1).filter((l) => l !== "gv").join(",") || null]);
  });
}

// ---- Write -------------------------------------------------------------------------------------

for (const language of LANGUAGES) {
  test(`${language}: a first translation from a phone: written, sent once, then judged`, async () => {
    touch(true);
    await open("/translate?l=gv", language);
    await follow(say(language, "translating.write"));
    assert.equal(field().value, "");
    assert.equal(field().getAttribute("aria-label"), say(language, "translating.field", { language: "Gaelg" }).replace("Gaelg", field().getAttribute("aria-label")!.split(" ").at(-1)!));
    assert.ok(field().compareDocumentPosition($("main dl")!) & 4, "what it says elsewhere is under the field");
    assert.ok(quotes().every(([l]) => l !== "gv"));
    const button = named(say(language, "translating.send"), "main") as HTMLButtonElement;
    assert.ok(button.disabled);
    const place = new URLSearchParams(at().split("?")[1]).get("n")!;
    const read = quotes().map(([l]) => l!);
    await type("Raa noa.");
    await key(field(), "Enter", { isComposing: true });
    assert.equal(written.length, 0, "Enter ends a composition");
    await key(field(), "Enter");
    assert.deepEqual(written.map((w) => [w.record.text, w.record.language, `${w.record.renders.corpus}.${w.record.renders.address}`, w.record.replaces]), [["Raa noa.", "gv", place, undefined]]);
    const [corpus, address] = place.split(".");
    const from = CORPORA[corpus as Corpus].source;
    const shown = [from, "fr", "en"].find((l) => read.includes(l))!;
    assert.deepEqual(written[0]!.record.renders, { corpus, address: Number(address), language: shown, text: texts[place]![shown], url: `https://leksis.test/corpus/${corpus}` }, "nothing else is published");
    assert.equal(at(), `/translate/gv/judge?n=${place}&sent=1`);
    assert.ok(main().includes("Raa noa.") && main().includes(say(language, "translating.yoursTag")), main());
    assert.ok($("main section")!.contains(doc().activeElement) && doc().activeElement!.tagName !== "BUTTON", "Enter held down presses nothing");
    await follow(say(language, "translating.writeAnother"));
    assert.equal(field().value, "");
    assert.notEqual(new URLSearchParams(at().split("?")[1]).get("n"), place);
  });

  test(`${language}: without a network one goes on, and each text is sent once, later`, async () => {
    await open("/translate/gv/write?corpus=inv", language);
    await online(false);
    const said: string[] = [];
    for (let i = 1; i <= 3; i++) {
      said.push(`Raa ${i}.`);
      await type(`Raa ${i}.`);
      await follow(say(language, "translating.send"));
      assert.ok(main().includes(`Raa ${i}.`) && main().includes(say(language, "translating.waitingHere")), main());
      assert.ok(quotes().length > 0, "what it says elsewhere is still there");
      assert.ok(main().includes(say(language, "translating.othersLater")));
      await follow(say(language, "translating.writeAnother"));
      assert.ok(field(), "another sentence is there");
    }
    assert.equal(written.length, 0);
    // The page is closed and opened again, still without a network.
    await open("/translate/gv/yours?corpus=inv", language);
    for (const text of said) assert.ok(main().includes(text));
    await online(true);
    await online(true);
    assert.deepEqual(written.map((w) => w.record.text), said, "once each, in order");
    assert.equal(new Set(written.map((w) => w.record.renders.address)).size, 3);
  });

  test(`${language}: logged out, the text is kept and the login asked for once`, async () => {
    session(NOBODY);
    await open("/translate/gv/write?corpus=inv", language);
    await type("Raa.");
    await follow(say(language, "translating.send"));
    const asks = $("[role=dialog]");
    if (language === "en") {
      assert.ok(asks!.textContent!.includes(say(language, "translating.loginReason")));
      await key(doc().activeElement!, "Escape");
    }
    assert.ok(!$("[role=dialog]"), "once a visit");
    assert.ok(main().includes("Raa."));
    assert.ok(main().includes(say(language, "translating.loggedOut_one", { count: 1 })), main());
  });
}

test("a text begun is there again after leaving, and Skip goes on without it", async () => {
  await open("/translate/gv/write", "en");
  const first = at();
  await type("Half a sent");
  await follow("Yours");
  await follow("Write");
  assert.deepEqual([at(), field().value], [first, "Half a sent"]);
  await open("/translate/gv/write", "en");
  assert.deepEqual([at(), field().value], [first, "Half a sent"], "after the page is loaded again");
  await follow("Skip");
  assert.notEqual(at(), first);
  assert.equal(field().value, "");
  await click(named("← Translate"));
  assert.equal(at(), "/translate?l=gv");
});

test("the other languages come on demand, and one is found by its name", async () => {
  await open("/translate/gv/write?corpus=inv", "en");
  const few = quotes().length;
  await follow("more language");
  assert.ok(quotes().length > few);
  assert.deepEqual(quotes().map(([l]) => l).sort(), ["cy", "de", "en", "fr"]);
  const search = $<HTMLInputElement>("main input[type=search]")!;
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(search, "wel");
    search.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  assert.deepEqual(quotes().map(([l]) => l), ["cy"]);
});

test("a right-to-left language is written right to left, its helpers their own way", async () => {
  await open("/translate/ar/write?corpus=inv", "en");
  assert.equal(field().dir, "rtl");
  assert.ok([...doc().querySelectorAll<HTMLElement>("main dd")].every((d) => d.dir !== "rtl"));
});

test("a first visit without a network says so, and the page fills once it is back", async () => {
  down = true;
  await open("/translate/gv/write?corpus=inv", "en");
  assert.ok(main().includes("This cannot be loaded now."));
  await online(true);
  assert.ok(field());
});

// ---- Judge and Yours ---------------------------------------------------------------------------

/** Past the moment when a tap could still be meant for the sentence before, and what the API is asked. */
const settled = () => wait(450);
const arrived = () => wait(1_700);
/** What Judge shows: each version, its score, the thumb pressed, and whether it is one's own. */
const judged = (language: Language = "en") =>
  [...doc().querySelectorAll<HTMLElement>("main section ul > li")].map((li) => {
    const [up, down] = [...li.querySelectorAll("[role=group] button")];
    assert.deepEqual([up, down].map((b) => b!.getAttribute("aria-label")), [say(language, "choosing.for"), say(language, "choosing.against")]);
    assert.equal(li.querySelector("[role=group]")!.getAttribute("aria-labelledby"), li.querySelector("p")!.id, "a thumb says of which version it is");
    const pressed = [up, down].map((b) => b!.getAttribute("aria-pressed") === "true");
    return [li.querySelector("p")!.textContent, li.querySelector("bdi")!.textContent, pressed[0] ? "for" : pressed[1] ? "against" : "", li.textContent!.includes(say(language, "translating.yoursTag"))];
  });
const thumb = (n: number, side: "for" | "against") => doc().querySelectorAll<HTMLButtonElement>("main section ul > li")[n]!.querySelectorAll<HTMLButtonElement>("[role=group] button")[side === "for" ? 0 : 1]!;
const MARKET = [{ text: "Fosley ec hoght.", score: 31.4 }, { text: "Ec hoght fosley.", score: 12.9 }, { text: "Foshlit ec 8.", score: 7.4 }];
const firsts = () => [say("en", "translating.judgeAnother"), say("en", "translating.writeAnother"), say("fr", "translating.judgeAnother"), say("fr", "translating.writeAnother")]
  .flatMap((x) => [...doc().querySelectorAll("main a, main button")].filter((b) => b.textContent === x && b.className.includes("bg-primary "))).map((b) => b.textContent);

for (const language of LANGUAGES) {
  const score = (x: string) => (language === "fr" ? x.replace(".", ",") : x);

  test(`${language}: Judge shows the versions best first; a vote moves that one's score, at once, and can be changed or taken back`, async () => {
    people["inv.14"] = MARKET;
    await open("/translate/gv/judge?corpus=inv", language);
    assert.ok(quotes().some(([l]) => l === "fr"), "in the languages that help");
    assert.deepEqual(judged(language), [["Fosley ec hoght.", score("+31.4"), "", false], ["Ec hoght fosley.", score("+12.9"), "", false], ["Foshlit ec 8.", score("+7.4"), "", false]]);
    assert.deepEqual(firsts(), [say(language, "translating.judgeAnother")], "what one was doing comes first");
    await click(thumb(2, "against"));
    assert.equal(judged(language)[2]![2], "", "a second tap meant for the page before does nothing");
    await settled();

    // The server has not received it: it shows all the same.
    lagging = true;
    await click(thumb(2, "against"));
    const down = [["Fosley ec hoght.", score("+31.4"), "", false], ["Ec hoght fosley.", score("+12.9"), "", false], ["Foshlit ec 8.", score("−2.3"), "against", false]];
    assert.deepEqual(judged(language), down);
    assert.deepEqual([...votes.values()].map((v) => [v.text, v.vote, v.language, v.renders.address]), [["Foshlit ec 8.", "against", "gv", 14]]);
    lagging = false;
    knownVotes = new Map(votes);
    await arrived();
    assert.deepEqual(judged(language), down, "nothing moves once it has");
    // The other way: up it goes, but not away from under the finger.
    await click(thumb(1, "for"));
    await click(thumb(2, "for"));
    const up = [["Fosley ec hoght.", score("+31.4"), "", false], ["Ec hoght fosley.", score("+22.6"), "for", false], ["Foshlit ec 8.", score("+17.1"), "for", false]];
    assert.deepEqual(judged(language), up);
    await click(thumb(0, "against"));
    assert.deepEqual(judged(language)[0], ["Fosley ec hoght.", score("+21.7"), "against", false]);
    assert.deepEqual(judged(language).slice(1), up.slice(1), "below another one now, it stays where it was");
    await arrived();
    assert.deepEqual(judged(language).map((x) => x[0]), up.map((x) => x[0]));
    await click(thumb(1, "for"));
    await click(thumb(0, "against"));
    assert.deepEqual([...votes.values()].map((v) => v.text), ["Foshlit ec 8."], "taken back");
    assert.ok(!/choosing\.|translating\./.test(main()), "a key is shown instead of its text");
    // Opened again: the best first, those below 0 last.
    people["inv.14"] = [...MARKET, { text: "Gyn vree.", score: -3 }];
    await open("/translate/gv/judge?n=inv.14", language);
    assert.deepEqual(judged(language).map((x) => x.slice(0, 3)), [["Fosley ec hoght.", score("+31.4"), ""], ["Foshlit ec 8.", score("+17.1"), "for"], ["Ec hoght fosley.", score("+12.9"), ""], ["Gyn vree.", score("−3.0"), ""]]);
  });

  test(`${language}: after Send, one's own is among the others with one's vote for it; Yours says what became of it`, async () => {
    people["inv.14"] = MARKET;
    await open("/translate/gv/judge?corpus=inv", language);
    await follow(say(language, "translating.better"));
    assert.equal(field().value, "", "nobody else's version is in the field");
    assert.ok(!main().includes("Fosley"));
    lagging = true;
    await type("Fosley ec hoght er y chlag.");
    await follow(say(language, "translating.send"));
    const mine = ["Fosley ec hoght er y chlag.", score("+9.7"), "for", true];
    const all = [["Fosley ec hoght.", score("+31.4"), "", false], ["Ec hoght fosley.", score("+12.9"), "", false], mine, ["Foshlit ec 8.", score("+7.4"), "", false]];
    assert.deepEqual(judged(language), all, "before the API has it");
    assert.deepEqual(firsts(), [say(language, "translating.writeAnother")]);
    await settled();
    await click(thumb(2, "for"));
    assert.ok(main().includes(say(language, "choosing.own")), "there is nothing to take back, and it says why");
    assert.equal(votes.size, 0);
    await follow(say(language, "translating.yours"));
    assert.ok($("main ul a")!.textContent!.includes(say(language, "translating.sent")), main());
    lagging = false;
    await wait(4_000);
    const row = $("main ul a")!;
    assert.equal(doc().querySelectorAll("main ul a").length, 1);
    assert.equal(row.textContent, `${language === "fr" ? "Phrase" : "Sentence"} 14.Fosley ec hoght er y chlag.${say(language, "translating.anotherShown")}${say(language, "choosing.score")} ${score("+9.7")}`);
    await click(row);
    assert.match(at(), /^\/translate\/gv\/judge\?corpus=inv&n=inv\.14$/);
    assert.deepEqual(judged(language), all);
    // An author may change their mind.
    await settled();
    await click(thumb(2, "against"));
    assert.deepEqual(judged(language)[2], [mine[0], score("−9.7"), "against", true]);
    // Below 0 and alone: still the one shown.
    people["inv.14"] = [];
    await follow(say(language, "translating.yours"));
    assert.ok($("main ul a")!.textContent!.includes(say(language, "translating.theOneShown")), main());
  });

  test(`${language}: several versions by one person are all to judge; one is taken out, after a question`, async () => {
    people["inv.14"] = MARKET;
    await open("/translate/gv/judge?corpus=inv", language);
    for (const text of ["Unnane.", "Jees."]) {
      await follow(say(language, "translating.better"));
      await type(text);
      await follow(say(language, "translating.send"));
      assert.ok(judged(language).some((v) => v[0] === text), "before the API has it");
    }
    await arrived();
    const mine = () => judged(language).filter((v) => v[3]).map((v) => v[0]);
    assert.deepEqual([judged(language).length, mine()], [5, ["Unnane.", "Jees."]]);
    const remove = say(language, "choosing.remove");
    await follow(remove);
    assert.ok(main().includes(say(language, "choosing.removeAsk")) && doc().activeElement!.textContent === say(language, "choosing.keep"), main());
    await follow(say(language, "choosing.keep"));
    assert.equal(written.length, 2);
    await follow(remove);
    await click([...doc().querySelectorAll("main button")].find((b) => b.className.includes("border-danger"))!);
    assert.deepEqual([written.map((w) => w.record.text), judged(language).length, mine()], [["Jees."], 4, ["Jees."]]);
    await arrived();
    assert.deepEqual(mine(), ["Jees."]);
  });

  test(`${language}: with every sentence written, Write gives those to say better, without showing the text before it is asked for`, async () => {
    for (const p of Object.keys(texts)) if (p.startsWith("inv.")) texts[p]!.gv ??= `Raa ${p}.`;
    await open("/translate?l=gv", language);
    assert.match([...doc().querySelectorAll("main section[aria-label]")][1]!.textContent!, /100\s?% (written|écrit)/);
    await open("/translate/gv/write?corpus=inv", language);
    assert.ok(field() && main().includes(say(language, "translating.writtenAlready")) && !main().includes("Raa inv."), main());
    await follow(say(language, "translating.seeIt"));
    assert.ok(main().includes("Raa inv.1."), main());
    await type("Ny share.");
    await follow(say(language, "translating.send"));
    assert.deepEqual([written[0]!.record.text, written[0]!.record.replaces, votes.size], ["Ny share.", "Raa inv.1.", 0], "another option, not a vote against the first");
    await follow(say(language, "translating.writeAnother"));
    assert.equal(new URLSearchParams(at().split("?")[1]).get("n"), "inv.2");
  });

  test(`${language}: a vote without a network is kept, said, and sent once later; logged out, it waits for a login`, async () => {
    people["inv.14"] = MARKET;
    await open("/translate/gv/judge?corpus=inv", language);
    await settled();
    await online(false);
    await click(thumb(1, "for"));
    assert.deepEqual(judged(language)[1], ["Ec hoght fosley.", score("+22.6"), "for", false]);
    assert.ok(main().includes(say(language, "choosing.offline")), main());
    await online(true);
    assert.deepEqual([...votes.values()].map((v) => [v.text, v.vote]), [["Ec hoght fosley.", "for"]]);
    assert.ok(!main().includes(say(language, "choosing.offline")));

    votes.clear();
    knownVotes.clear();
    dom.window.localStorage.setItem("leksis.translations.v1", "{}");
    session(NOBODY);
    await open("/translate/gv/judge?corpus=inv", language);
    await settled();
    await click(thumb(0, "for"));
    if (language === "en") {
      assert.ok($("[role=dialog]")!.textContent!.includes(say(language, "choosing.loginReason")));
      await key(doc().activeElement!, "Escape");
    }
    assert.ok(!$("[role=dialog]"), "asked once a visit");
    assert.deepEqual(judged(language)[0], ["Fosley ec hoght.", score("+32.4"), "for", false], "a newcomer's weighs 1");
    assert.ok(main().includes(say(language, "choosing.loggedOut")));
    assert.equal(votes.size, 0);
  });

  test(`${language}: a vote that is refused says so and no longer counts; a closed corpus has no vote`, async () => {
    people["inv.14"] = MARKET;
    refusesVotes = true;
    await open("/translate/gv/judge?corpus=inv", language);
    await settled();
    await click(thumb(0, "against"));
    await arrived();
    assert.ok(main().includes(say(language, "choosing.refused.unknown-version")), main());
    assert.deepEqual(judged(language)[0], ["Fosley ec hoght.", score("+31.4"), "", false]);
    closed = true;
    await open("/translate/gv/judge?corpus=inv", language);
    assert.ok(thumb(0, "for").disabled && thumb(0, "against").disabled);
    assert.ok(main().includes(say(language, "translating.refused.closed")));
  });

  test(`${language}: no sentence left to judge, and one that left its corpus`, async () => {
    delete texts["inv.14"];
    await open("/translate/gv/judge?corpus=inv", language);
    assert.ok(main().includes(say(language, "translating.nothingToJudge")), main());
    assert.deepEqual(firsts(), [say(language, "translating.writeAnother")]);
    await open("/translate/gv/judge?n=inv.14", language);
    assert.ok(main().includes(say(language, "translating.refused.unknown-sentence")), main());
  });
}

test("one vote arrives while another is on its way: neither thumb blinks", async () => {
  people["inv.14"] = MARKET;
  await open("/translate/gv/judge?corpus=inv", "en");
  await settled();
  await click(thumb(0, "for"));
  await wait(1_000);
  await online(false);
  await click(thumb(1, "for"));
  down = false; // The API answers again; the vote is still waiting.
  await wait(1_000);
  assert.deepEqual(judged().map((x) => x.slice(1, 3)), [["+41.1", "for"], ["+22.6", "for"], ["+7.4", ""]]);
  await online(true);
  await arrived();
  assert.deepEqual(judged().map((x) => x.slice(1, 3)), [["+41.1", "for"], ["+22.6", "for"], ["+7.4", ""]]);
});

test("Yours, logged out, asks to log in", async () => {
  session(NOBODY);
  await open("/translate/gv/yours", "en");
  assert.ok(main().includes("Log in to see what you wrote."));
});

// ---- from an exercise, and back ----------------------------------------------------------------

async function play(language: Language) {
  await open("/?study=br", language);
  await solve(language);
}
async function solve(language: Language) {
  const input = $<HTMLInputElement>("main form input")!;
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(input, "oant");
    input.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await page.act(async () => void $("main form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
  await wait();
  assert.ok(main().includes(say(language, "learn.correct")));
}
async function report(language: Language, reason: "sentence" | "translation") {
  await follow(say(language, "learn.report.open"));
  await follow(say(language, `learn.report.reasons.${reason}.name`), "[role=dialog]");
}
const exercise = () => $("main form p[lang=br]")!.textContent;
const nexts = () => asked.filter((a) => a.path.startsWith("/learn/next")).length;

for (const language of LANGUAGES) {
  for (const reason of ["sentence", "translation"] as const) {
    test(`${language}: "the ${reason} is wrong" opens it in Write, and the exercise is found again as it was`, async () => {
      await play(language);
      const [path, was, verdict] = [at(), exercise(), $("main form")!.textContent!];
      dom.window.scrollTo(0, 120);
      await report(language, reason);
      const [target, text, beside] = reason === "sentence" ? ["br", SENTENCE, "fr"] : ["fr", FRENCH, "br"];
      assert.equal(at(), `/translate/${target}/write?corpus=br-fluens&n=br-fluens.1&fix=1`);
      assert.deepEqual([field().lang, field().value], [target, text]);
      assert.equal(quotes()[0]![0], beside, "what was read beside it there comes first");
      assert.ok((named(say(language, "translating.send"), "main") as HTMLButtonElement).disabled, "nothing changed yet");
      const back = `← ${say(language, "translating.back", { language: language === "fr" ? "breton" : "Breton" })}`;
      assert.ok(named(back, "main"));

      // Back without a word: nothing moved.
      const count = nexts();
      await follow(back);
      assert.equal(at(), path);
      assert.equal(exercise(), was);
      assert.ok(main().includes(say(language, "learn.correct")) && main().includes("+9"), verdict);
      assert.equal(dom.window.scrollY, 120);
      assert.equal(nexts(), count, "no other exercise was asked for");

      // Again, and corrected this time.
      await follow(say(language, reason === "sentence" ? "learn.report.correctSentence" : "learn.report.correctTranslation"));
      assert.equal(field().value, text);
      await type(`${text} Ya.`);
      assert.ok(doc().querySelector("main mark"), "what changed is marked");
      assert.equal($("main input[type=checkbox]"), null, "nothing to say of its meaning");
      await follow(say(language, "translating.send"));
      assert.deepEqual(written.map((w) => [w.record.language, w.record.text, w.record.replaces]), [[target, `${text} Ya.`, text]]);
      assert.deepEqual([...votes.values()].map((v) => [v.text, v.vote]), [[text, "against"]], "correcting it says that it was wrong");
      assert.deepEqual([written[0]!.record.renders.language, written[0]!.record.renders.text], ["br", SENTENCE], "the original, corrected or not");
      assert.match(at(), new RegExp(`^/translate/${target}/judge`));
      assert.ok(named(back, "main"), "in Judge too");
      await follow(say(language, "nav.play"), "header");
      assert.equal(at(), path);
      assert.equal(exercise(), was);
      assert.ok(main().includes(say(language, "learn.report.saved")));
      assert.equal(asked.filter((a) => a.path.endsWith("/contest")).length > 0, true);

      // Going on forgets it.
      await click($("main form p[lang=br] button")!);
      assert.equal(nexts(), count + 1);
      assert.ok(!main().includes(say(language, "learn.report.saved")));
    });
  }
}

test("one's own correction that is no longer the one shown: Write holds the text the exercise showed, and names it", async () => {
  // Corrected once, and indexed as the one shown.
  await play("en");
  await report("en", "sentence");
  await type("Ma c'hentañ.");
  await follow("Send");
  await online(true);
  await arrived();
  assert.equal(written.length, 1);
  // Since then another one has come first, and it is the one played.
  texts["br-fluens.1"]!.br = SENTENCE;
  for (const connected of [true, false]) {
    // Without loading the page again, which would forget what became of one's own text.
    page.forgetExercise();
    await follow(say("en", "nav.play"), "header");
    await solve("en");
    await online(connected);
    await report("en", "sentence");
    assert.equal(field().value, SENTENCE, `connected: ${connected}`);
  }
  await type(`${SENTENCE} Ya.`);
  await follow("Send");
  await online(true);
  assert.deepEqual([written.at(-1)!.record.text, written.at(-1)!.record.replaces], [`${SENTENCE} Ya.`, SENTENCE]);
});

test("correcting one's own text says nothing against it: Judge offers to remove the former one, or both stay", async () => {
  for (const answer of ["keep", "remove"] as const) {
    page.forgetExercise();
    await play("en");
    await report("en", "sentence");
    await type(`Ma c'hentañ ${answer}.`);
    await follow("Send");
    await online(true);
    await arrived();
    page.forgetExercise();
    await follow(say("en", "nav.play"), "header");
    await solve("en");
    const [before, texts] = [votes.size, written.length];
    await report("en", "sentence");
    assert.equal(field().value, `Ma c'hentañ ${answer}.`);
    await type(`Ma eil ${answer}.`);
    await follow("Send");
    await online(true);
    assert.equal(votes.size, before, "no vote");
    assert.equal(written.length, texts + 1);
    assert.ok(main().includes("This is your text from before the correction"), main());
    await follow(say("en", `choosing.${answer}`), `[role=group][aria-label=${say("en", "choosing.remove")}]`);
    await online(true);
    assert.ok(!main().includes("This is your text from before the correction"));
    assert.equal(main().includes(`Ma c'hentañ ${answer}.`), answer === "keep");
  }
});

test("from an exercise without a network: the text is there, kept once corrected, and the way back works", async () => {
  await play("en");
  await online(false);
  await report("en", "translation");
  assert.deepEqual([field().value, quotes()], [FRENCH, [["br", SENTENCE]]]);
  await type("Maintenant, je veux apprendre.");
  await follow("Send");
  assert.ok(main().includes("Maintenant, je veux apprendre.") && main().includes("kept here, not sent yet"));
  await follow("← Breton exercise");
  assert.ok(main().includes("Right!"));
  assert.ok(main().includes("1 text is kept here"), main());
  await online(true);
  assert.deepEqual(written.map((w) => w.record.text), ["Maintenant, je veux apprendre."]);
});

test("the answer to a reason comes while one writes, and is there on the way back", async () => {
  slowContest = true;
  await play("en");
  await report("en", "sentence");
  assert.ok(field(), "one does not wait for it");
  await page.act(async () => answersContest!());
  await wait();
  await follow("← Breton exercise");
  assert.ok(main().includes("This gap will not be played again."));
});

test("the exercise survives a page loaded again; the Translate home ends the way back, not the exercise", async () => {
  await play("en");
  const path = at();
  await report("en", "sentence");
  assert.ok(dom.window.sessionStorage.getItem("leksis.playReturn"));
  await follow("Translate", "header");
  await follow("Write");
  assert.ok(!main().includes("← Breton exercise"));
  await follow("Play", "header");
  assert.equal(at(), path);
  assert.ok(main().includes("Right!"));
});

test("a login that cannot be checked keeps the exercise; another account does not see it", async () => {
  await play("en");
  await report("en", "sentence");
  session(NOBODY);
  await mount();
  assert.ok(named("← Breton exercise", "main"));
  session({ ...CONNECTED, did: "did:plc:bob" });
  await page.act(async () => root?.unmount());
  await mount();
  assert.equal(dom.window.sessionStorage.getItem("leksis.playReturn"), null);
});

test("a page loaded again on one sentence still has the next ones once the network is gone", async () => {
  await open("/translate/gv/write?corpus=inv&n=inv.3", "en");
  await online(false);
  await type("Raa 3.");
  await follow("Send");
  await follow("Write another");
  assert.ok(field());
});

test("a text that was not accepted goes back to the field, even on the same page", async () => {
  await open("/translate/gv/write?corpus=inv", "en");
  const [, n] = at().split("n=inv.");
  const record = { text: "Raa vrisht.", language: "gv", renders: { corpus: "inv", address: Number(n), language: "en", text: "x" }, createdAt: "2026-12-24T00:00:00Z" };
  const stored = { outbox: [{ id: "a", did: ANA, record, first: true, state: "refused", reason: "placeholders" }] };
  dom.window.localStorage.setItem("leksis.translations.v1", JSON.stringify(stored));
  await page.act(async () => void dom.window.dispatchEvent(new dom.window.StorageEvent("storage", { key: "leksis.translations.v1" })));
  await follow("Correct");
  assert.equal(field().value, "Raa vrisht.");
});

test("a sentence that left the corpus, with a text begun: said so, and Skip goes on", async () => {
  dom.window.localStorage.setItem("leksis.translations.v1", JSON.stringify({ drafts: { "inv/gv/99": "Half" } }));
  await open("/translate/gv/write?corpus=inv", "en");
  assert.ok(main().includes("no longer in the corpus"));
  await follow("Skip");
  assert.ok(field());
  await open("/translate/gv/write?corpus=inv", "en");
  assert.ok(field(), "not asked again");
});

test("logging out forgets the exercise and the settings", async () => {
  await play("en");
  await report("en", "sentence");
  session({ ...NOBODY, loggedOut: true });
  await mount();
  assert.equal(dom.window.sessionStorage.getItem("leksis.playReturn"), null);
});
