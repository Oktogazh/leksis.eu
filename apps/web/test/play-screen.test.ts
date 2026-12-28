// The play screen (PlayPage) rendered in jsdom, in English and in French: its one button, what
// comes in which order, and what is gone. Layout (what fits above a keyboard) needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import en from "../src/i18n/locales/en.json";
import { learnerTarget } from "@leksis/types";
import { foreignLetters } from "../src/lib/alphabet";
import { phoneSystem } from "../src/lib/device";
import { gapPlaces, joinAt, joinsLetters } from "../src/lib/gap-text";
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
  assert.match(sentenceSize("Bremañ em eus c'hoant deskiñ.", 21), /^text-lg /, "a long gap holds on one line");
});

test("letters typed and places left always add up to the places of the gap", () => {
  assert.deepEqual(gapPlaces("", 4), { letters: [], left: 4 });
  assert.deepEqual(gapPlaces("oa", 4), { letters: ["o", "a"], left: 2 });
  assert.deepEqual(gapPlaces("e\u0301", 2), { letters: ["e\u0301"], left: 1 });
  assert.deepEqual(gapPlaces("при", 3), { letters: ["п", "р", "и"], left: 0 });
  assert.deepEqual(gapPlaces("kan", 1).left, 0, "a text being composed may be longer than the gap");
});

test("Arabic letters join across the edges of the gap where the word joins them", () => {
  assert.ok(joinAt("ك", "ت"));
  assert.ok(joinAt("بَ", "ت"), "a vowel mark changes nothing");
  assert.ok(joinAt("ك", "ا"));
  assert.ok(!joinAt("ا", "ب"), "alef joins nothing after it");
  assert.ok(!joinAt("د", "ر"));
  assert.ok(!joinAt("ي", "ء"), "hamza joins nothing");
  assert.ok(!joinAt("", "ب"));
  assert.ok(!joinAt("a", "b"));
  assert.ok(joinsLetters("كت") && !joinsLetters("при") && !joinsLetters("日"));
});

test("letters of another alphabet than the hidden ones", () => {
  assert.deepEqual(foreignLetters("privит", "привіт"), ["p", "r", "i", "v"]);
  assert.deepEqual(foreignLetters("привіт", "oant"), [..."привіт"]);
  assert.deepEqual(foreignLetters("éñ'-1 ", "oant"), [], "accents, signs and figures belong to any");
  assert.deepEqual(foreignLetters("漢ア", "ひら"), [], "it never says which Japanese script is hidden");
  assert.deepEqual(foreignLetters("p", "привіт", true), ["p"], "Android composes every word");
  assert.deepEqual(foreignLetters("k", "か", true), [], "on the way to か");
  assert.deepEqual(foreignLetters("ka", "か"), ["k", "a"]);
});

const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15";

test("the phone's system, for the way to change its keyboard", () => {
  assert.equal(phoneSystem({ userAgent: ANDROID, maxTouchPoints: 5 }), "android");
  assert.equal(phoneSystem({ userAgent: IPHONE, maxTouchPoints: 5 }), "ios");
  assert.equal(phoneSystem({ userAgent: MAC, maxTouchPoints: 5 }), "ios", "an iPad");
  assert.equal(phoneSystem({ userAgent: MAC, maxTouchPoints: 0 }), null);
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
  id: "word-part:17-21", kind: "word-part", start: 17, end: 21, answers: ["oant"], rating: rating(learnerTarget(300)), stored: true
};
// Not by code, and one no browser has a name for.
const PLAYABLE = ["uk", "bs", "fr", "bo", "br", "qtq", "bn"];
let played: Record<string, unknown> = {};
const BRETON = { language: "br", text: SENTENCE, mask };
const KEYBOARDS = "did:plc:keyboards";
const UKRAINIAN = { language: "uk", text: "Я люблю тебе.", mask: { ...mask, id: "word-part:4-7", start: 4, end: 7, answers: ["юбл"] } };
const ARABIC = { language: "ar", text: "هذا كتاب جديد.", mask: { ...mask, id: "word-part:5-7", start: 5, end: 7, answers: ["تا"] } };
const JAPANESE = { language: "ja", text: "本を読む。", mask: { ...mask, id: "letter:2-3", kind: "letter", start: 2, end: 3, answers: ["読"] } };
let drawn: typeof BRETON = BRETON;
let sent: { answer: string; try: number; hintShown: boolean; retry?: boolean; skipped?: boolean }[] = [];
/** The sentence has no translation. */
let untranslated = false;
let said: { reason: string; keep?: boolean }[] = [];
let read: URLSearchParams[] = [];
let refuse = false;
/** Somebody else rejected the gap on the screen: the API refuses every answer on it. */
let gone = false;
/** Too many people answer the same exercise at once: the API asks for the answer again. */
let crowded = false;
/** The gap is a new one, which the API refuses when `gone`. */
let bare = false;
/** What was asked of the draw. */
let nexts: string[] = [];
/** The plugin has no sentence left to give. */
let nothing = false;
const answers = (path: string, body: string | undefined): unknown => {
  if (path === "/corpora/languages") return { languages: PLAYABLE.map((language) => ({ language, segments: 60 })) };
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path === "/learn/me") return { learner: "l1", did: null, known: [], hidden: [], languages: played, courses: {} };
  if (path === "/corpora/plugins/ti") return { key: "ti", title: "Ti ar brezhoneg", visibility: "public", corpora: [{ key: "ti", languages: ["br", "fr"], sourceLanguage: "br" }] };
  if (path === "/corpora/plugins") return { plugins: [{ key: "ti", title: "Ti ar brezhoneg", visibility: "public", corpora: [], course: { teaches: "br", lessons: 7 } }, { key: "own", visibility: "private", corpora: [], course: { teaches: "fr", lessons: 1 } }] };
  if (path.startsWith("/learn/welcome?")) {
    const language = new URLSearchParams(path.split("?")[1]).get("language")!;
    const first = { br: ["Demat, penaos emañ kont ganit?", 3, 5, "at"], uk: ["Привіт, як справи?", 4, 6, "іт"] }[language] as [string, number, number, string] | undefined;
    return first && {
      item: { kind: "segment", key: `w-${language}`, language, text: first[0], origin: { corpus: "starter-pack", address: 1 }, difficulty: 20 },
      gap: { ...mask, id: `word-part:${first[1]}-${first[2]}`, start: first[1], end: first[2], answers: [first[3]], stored: false },
      hint: { language: "fr", text: "Bonjour, comment vas-tu ?" }, learner: { rating: rating(300), plays: 0 },
    };
  }
  if (path.startsWith("/learn/next")) {
    nexts.push(path);
    return nothing ? undefined : {
      item: { kind: "segment", key: "k1", language: drawn.language, text: drawn.text, origin: { corpus: "br-fluens", address: 1 }, difficulty: null },
      gap: { ...drawn.mask, stored: !bare }, hint: untranslated ? null : { language: "fr", text: "Maintenant j’ai envie d’apprendre." },
      learner: { rating: rating(300), plays: 0 },
    };
  }
  if (path === "/learn/attempts") {
    const attempt = JSON.parse(body!) as (typeof sent)[number];
    sent.push(attempt);
    // As apps/api/src/learning/masks.ts scores it.
    const right = attempt.answer === "oant";
    const again = !right && attempt.retry;
    const score = again || (right && attempt.skipped) ? null : right ? (attempt.hintShown ? 0.5 : 1) : 0;
    return {
      attempt: "a1", exercise: "s:k1", maskId: mask.id, stored: true, verdict: right ? "correct" : again ? "retry" : "wrong", score, solution: again ? null : "oant",
      learner: { before: rating(300), after: rating(score === null ? 300 : score === 1 ? 309 : right ? 305 : 273), weight: 1 }, mask: { before: rating(100), after: rating(95) },
    };
  }
  if (path === "/learn/attempts/a1/contest") {
    const { reason, keep } = JSON.parse(body!) as { reason: string; keep?: boolean };
    said.push({ reason, ...(keep && { keep }) });
    const takenBack = sent.at(-1)!.answer !== "oant" && !keep && reason !== "translation";
    return refuse ? undefined : { scope: reason === "translation" ? "none" : "mask", learner: rating(takenBack ? 300 : 273), takenBack };
  }
  const sentence = /^\/corpora\/br-fluens\/sentences\/1\?(.*)$/.exec(path);
  if (sentence) {
    const q = new URLSearchParams(sentence[1]);
    read.push(q);
    const language = q.get("language")!;
    const texts: Record<string, string> = { br: SENTENCE, fr: "Maintenant j’ai envie d’apprendre.", cy: "Nawr dw i eisiau dysgu." };
    const source = q.get("from") ?? "br";
    return {
      corpus: "br-fluens", language, address: 1, source: { language: source, text: texts[source] }, text: texts[language], state: "translated", outdated: false, disputed: false,
      neighbours: [], versions: [], history: [], others: Object.keys(texts).map((l) => ({ language: l, text: texts[l], state: "translated" })),
      sourceLanguage: "br", licence: null, owner: null, closed: false, votes: [], weight: 1,
    };
  }
  return undefined;
};

type Page = {
  PlayPage: unknown;
  WelcomePage: unknown;
  LearnPage: unknown;
  LoginPromptProvider: unknown;
  forgetExercise: () => void;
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
  const globals = { window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent, requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    // The keyboards of two languages, on their records.
    const record = /\/languages\/(be|uk)\/currentRecord/.exec(String(url));
    const said = (x: unknown) => new Response(JSON.stringify(x), { status: 200, headers: { "content-type": "application/json" } });
    if (record) return said({ tag: record[1], recordURI: `at://${KEYBOARDS}/eu.leksis.language/${record[1]}`, cid: "c", authorDID: KEYBOARDS });
    if (String(url).startsWith("https://plc.directory/")) return said({ id: KEYBOARDS, service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.test" }] });
    if (String(url).startsWith("https://pds.test/")) {
      const tag = new URL(String(url)).searchParams.get("rkey")!;
      const rows = tag === "be" ? ["а б дз", "в г"] : ["й ц у к е н г ш щ з х ї", "ф і в а п р о л д ж є", "ґ я ч с м и т ь б ю ' -"];
      return said({ uri: "", cid: "c", value: { $type: "eu.leksis.language", tag, translations: [{ languageID: tag, translation: "x" }], keyboards: [{ rows }], createdAt: "" } });
    }
    const path = url.replace(/^\/api/, "");
    if (crowded && path === "/learn/attempts") return new Response(JSON.stringify({ error: "exercise is busy, try again" }), { status: 503 });
    if (gone && path === "/learn/attempts") return new Response(JSON.stringify({ error: "mask has failed and is no longer played" }), { status: 409 });
    const body = answers(path, init?.body as string | undefined);
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  // Vite compiles the page, as for the app; the account is nobody's.
  const ENTRY = "virtual:play";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { PlayPage } from "/src/pages/PlayPage.tsx"; export { WelcomePage } from "/src/pages/WelcomePage.tsx"; export { LearnPage } from "/src/pages/LearnPage.tsx"; export { LoginPromptProvider } from "/src/auth/LoginPrompt.tsx"; export { default as i18n } from "/src/i18n/index.ts"; export { forgetExercise } from "/src/lib/play-return.ts";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => ({ status: "disconnected", did: null, agent: null, profile: null, createAccount: async () => void (globalThis.accountsAsked = (globalThis.accountsAsked ?? 0) + 1) });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "play-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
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
  said = [];
  read = [];
  refuse = false;
  gone = crowded = false;
  bare = untranslated = nothing = false;
  nexts = [];
  played = {};
  drawn = BRETON;
  device(null);
});

function device(userAgent: string | null) {
  if (userAgent) Object.defineProperty(dom.window.navigator, "userAgent", { value: userAgent, configurable: true });
  else Reflect.deleteProperty(dom.window.navigator, "userAgent");
}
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
async function open(language: "en" | "fr", linked: string | null = null, afresh = true, plugin: string | null = null) {
  if (root && afresh) await page.act(async () => root!.unmount());
  // One left to correct it would be found again (test/translate.test.ts).
  page.forgetExercise();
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
  if (!root || afresh) root = page.createRoot($("#root")!);
  await page.act(async () => root!.render(page.createElement(page.LoginPromptProvider, { children: page.createElement(page.PlayPage, { course: null, plugin, linked }) })));
  await wait();
}
/** A wrong answer twice, or a skip twice: the second time with the translation. */
async function missTwice(value = "") {
  for (let i = 0; i < 2; i++) {
    if (value) await type(value);
    await click(buttons()[0]!);
  }
}

const SAID = {
  en: { skip: "Skip", check: "Check", next: "Next", second: "Here is the translation", noPoints: "brings no points", halfPoints: "half the points.", plus: "Practise another language", right: "Right!", wrong: "Not quite.", report: "Something wrong with this exercise?", gone: ["Fill the gap", "Items come at random", "See the courses", "Studying"] },
  fr: { skip: "Passer", check: french["learn.check"]!, next: "Suivant", second: french["learn.second"]!, noPoints: french["learn.draw"]!, halfPoints: french["learn.half"]!, plus: "Pratiquer une autre langue", right: french["learn.correct"]!, wrong: french["learn.wrong"]!, report: french["learn.report.open"]!, gone: ["Complétez le mot", "Les phrases sont tirées", "Voir les cours", "Langue étudiée"] },
};

for (const language of ["en", "fr"] as const) {
  const said = SAID[language];

  test(`${language}: the chips, the sentence, its button, and nothing else: no translation, no report`, async () => {
    await open(language);
    for (const gone of said.gone) assert.ok(!text().includes(gone), gone);
    const main = $("main")!;
    assert.deepEqual([...main.children].slice(0, 2).map((e) => e.tagName), ["H1", "NAV"]);
    assert.equal(main.children[0]!.className, "sr-only");
    const bar = main.children[1]!;
    const plus = bar.firstElementChild!;
    assert.deepEqual([plus.tagName, !!plus.querySelector("svg:not(.rotate-45)"), plus.getAttribute("aria-label")], ["BUTTON", true, said.plus], "the plus is on the left");
    // Never played yet, and there with its level all the same.
    assert.match(bar.querySelector("li")!.textContent!, /300$/);
    const sentence = $("form")!.firstElementChild!;
    assert.deepEqual(buttons().map((b) => b.textContent), [said.skip]);
    assert.equal(sentence.lastElementChild, buttons()[0], "the button ends the sentence");
    assert.equal(buttons()[0]!.lang, language);
    assert.ok(!hintIn(), "nothing says that there is a translation");
    for (const later of ["Maintenant", said.second, said.report]) assert.ok(!text().includes(later), later);
    assert.ok(!$("aside"), "no box beside the exercise");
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
    assert.ok(text().includes(said.report));
  });

  test(`${language}: the level counts to its new value, and the points leave it: up when won, down when lost`, async () => {
    const level = () => $("nav li[class] [aria-pressed=true] .font-mono")!.textContent;
    const moved = () => ($("[data-moved]") ? [$("[data-moved]")!.dataset.moved, $("[data-moved]")!.textContent, $("[data-moved]")!.getAttribute("aria-hidden")] : null);
    await open(language);
    assert.deepEqual([level(), moved()], ["300", null], "a level that is only read does not move");
    await type("oant");
    await click(buttons()[0]!);
    assert.deepEqual(moved(), ["won", "+9", "true"]);
    await wait(1300);
    assert.deepEqual([level(), moved()], ["309", null]);
    await open(language);
    await missTwice("eeee");
    assert.deepEqual(moved()!.slice(0, 2), ["lost", "−27"]);
    await wait(1300);
    assert.deepEqual([level(), moved()], ["273", null]);

    const matchMedia = dom.window.matchMedia;
    dom.window.matchMedia = ((q: string) => ({ matches: q.includes("reduced-motion"), addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
    try {
      await open(language);
      await type("oant");
      await click(buttons()[0]!);
      assert.equal(level(), "309", "at once for those who ask for less movement");
    } finally {
      dom.window.matchMedia = matchMedia;
    }
  });

  test(`${language}: a miss gives a second try with the translation; right then brings half the points`, async () => {
    await open(language);
    await type("abcd");
    await click(buttons()[0]!);
    assert.ok(text().includes("Maintenant") && text().includes(said.second) && text().includes("abcd"));
    assert.ok(!text().includes(said.report), "only once the answer is there");
    assert.equal(field().value, "", "ready to type again");
    assert.ok(focused() === field());
    assert.deepEqual(buttons().map((b) => b.textContent), [said.skip]);
    await type("oant");
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => [a.answer, a.try, a.hintShown, a.retry, a.skipped]), [["abcd", 1, false, true, undefined], ["oant", 2, true, undefined, false]]);
    assert.ok(text().includes(`${said.halfPoints} +5`));
    assert.ok(text().includes(said.report));
  });

  test(`${language}: skipped, then right with the translation, it brings nothing`, async () => {
    await open(language);
    await click(buttons()[0]!);
    await type("oant");
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => [a.answer, a.skipped]), [["?", undefined], ["oant", true]]);
    assert.ok(text().includes(language === "en" ? "Found with the translation: no points." : said.noPoints) && !text().includes("+"));
  });

  test(`${language}: without a translation, a miss gives the answer at once`, async () => {
    untranslated = true;
    await open(language);
    await type("oanx");
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => [a.try, a.hintShown, a.retry]), [[1, false, false]]);
    assert.deepEqual(buttons().map((b) => b.textContent), [said.next]);
    assert.ok(text().includes(said.wrong) && text().includes(said.report));
  });

  test(`${language}: Skip gives the translation, then the answer, and reporting a problem stays reachable`, async () => {
    await open(language);
    await type("oa");
    await click(buttons()[0]!);
    assert.ok(text().includes(said.second) && !text().includes(said.wrong), "nothing was wrong yet");
    await click(buttons()[0]!);
    assert.deepEqual(sent.map((a) => a.answer), ["?", "?"]);
    assert.ok(text().includes(said.wrong));
    assert.deepEqual(buttons().map((b) => b.textContent), [said.next]);
    assert.ok(text().includes(said.report));
  });
}

// ---- saying what is wrong --------------------------------------------------------------------
// Elements are compared with ===: a failed assert.equal would print the whole page.

const dialog = () => $("[role=dialog]");
const report = () => [...dom.window.document.querySelectorAll<HTMLButtonElement>("form button")].find((b) => /Something wrong|Un problème/.test(b.textContent!));
const reasons = () => [...dialog()!.querySelectorAll<HTMLButtonElement>("li button")];
/** As the browser sends it: from what has the focus. */
const escape = async () => {
  await page.act(async () => void dom.window.document.activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
  await wait();
};
async function answered(value: string, language: "en" | "fr" = "en") {
  await open(language);
  if (value !== "oant") return missTwice(value);
  await type(value);
  await click(buttons()[0]!);
}

for (const language of ["en", "fr"] as const) {
  test(`${language}: after a wrong or a right answer, each reason with its explanation`, async () => {
    const say = (k: string) => (language === "fr" ? french[k]! : new Map(corpus("en.jsonl").map((l) => [l.label!, l.text])).get(k)!);
    const listed = (all: string[]) => all.map((r) => say(`learn.report.reasons.${r}.name`) + say(`learn.report.reasons.${r}.about`) + "›");
    await answered("abcd", language);
    await click(report()!);
    assert.deepEqual(reasons().map((b) => b.textContent), listed(["alternative", "sentence", "translation", "guess", "misplaced"]));
    await answered("", language);
    await click(report()!);
    assert.deepEqual(reasons().map((b) => b.textContent), listed(["sentence", "translation", "guess", "misplaced"]), "no letter typed");
    await answered("oant", language);
    await click(report()!);
    assert.deepEqual(reasons().map((b) => b.textContent), listed(["sentence", "translation", "guess", "misplaced"]));
    assert.deepEqual(said, []);
  });
}

test("in Safari, where a click gives the focus to no button, it still goes back to what opened the window", async () => {
  await answered("oant");
  (dom.window.document.activeElement as HTMLElement).blur();
  await click(report()!);
  assert.ok(dialog()!.contains(dom.window.document.activeElement));
  await escape();
  assert.ok(!dialog());
  assert.ok(dom.window.document.activeElement === report());
});

test("Escape closes the reasons, and leaves the round as it was", async () => {
  await answered("oant");
  report()!.focus();
  await click(report()!);
  assert.ok(dialog()!.contains(dom.window.document.activeElement));
  await escape();
  assert.ok(!dialog());
  assert.ok(dom.window.document.activeElement === report());
  assert.ok(text().includes("Right! +9"));
});

test("a lost round comes back once the right to it is earned, and the reason counts without it", async () => {
  dom.window.localStorage.clear();
  await answered("oant");
  const earned = async (n: number) => assert.equal(JSON.parse(dom.window.localStorage.getItem("leksis.learn.v1")!).contests, n);
  await answered("abcd");
  await click(report()!);
  const left = Number(/Contests available: (\d)/.exec(dialog()!.textContent!)![1]);
  assert.ok(left > 0);
  for (let n = left; n > 0; n--) {
    if (n < left) {
      await answered("abcd");
      await click(report()!);
    }
    await click(reasons()[0]!);
    assert.deepEqual(said.at(-1), { reason: "alternative" });
    assert.ok(text().includes("Your level is back to 300."));
    assert.ok(!report(), "once a round");
    assert.ok(dom.window.document.activeElement === buttons()[0], "on Next");
    await earned(n - 1);
  }
  await answered("abcd");
  await click(report()!);
  await click(reasons()[3]!);
  assert.deepEqual(said.at(-1), { reason: "guess", keep: true });
  assert.ok(text().includes("This gap will not be played again."));
  assert.ok(!text().includes("Your level is back"));
});

test("a wrong translation leaves the gap in play; a refused reason can be sent again", async () => {
  await answered("abcd");
  await click(report()!);
  await click(reasons()[2]!);
  assert.ok(text().includes("the gap stays in the exercises"));
  await answered("abcd");
  refuse = true;
  await click(report()!);
  await click(reasons()[4]!);
  assert.ok(text().includes("This could not be sent"));
  assert.ok(report());
});

test("a stored gap rejected by somebody else meanwhile: the verdict shows, no error, and Next goes on", async () => {
  for (const [value, verdict] of [["oant", "Right!"], ["abcd", "the answer was"]] as const) {
    gone = true;
    await answered(value);
    assert.ok(text().includes(verdict));
    assert.ok(!text().includes("no longer played"));
    assert.deepEqual(buttons().map((b) => b.textContent), ["Next"]);
    await click(buttons()[0]!);
    assert.deepEqual(buttons().map((b) => b.textContent), ["Skip"], "another exercise");
  }
});

test("offline with nothing left in reserve: it says so, and an exercise comes with the connection", async (t) => {
  await open("en");
  Object.defineProperty(dom.window.navigator, "onLine", { value: false, configurable: true });
  t.after(() => Reflect.deleteProperty(dom.window.navigator, "onLine"));
  // Those kept ahead, if any, are played first.
  for (let i = 0; i < 5 && buttons().length; i++) {
    await missTwice();
    await click(buttons()[0]!);
  }
  assert.ok(text().includes("You are offline"));
  Reflect.deleteProperty(dom.window.navigator, "onLine");
  await page.act(async () => void dom.window.dispatchEvent(new dom.window.Event("online")));
  await wait();
  assert.deepEqual(buttons().map((b) => b.textContent), ["Skip"]);
});

test("an exercise too busy to take the answer: the verdict shows, and the answer is sent with Next", async () => {
  crowded = true;
  await answered("oant");
  assert.ok(text().includes("Right!"));
  assert.equal(sent.length, 0);
  crowded = false;
  await click(buttons()[0]!);
  assert.deepEqual(sent.map((a) => a.answer), ["oant"], "once, not lost");
});

for (const language of ["en", "fr"] as const) {
  test(`${language}: a new gap the server refuses: its verdict, no message, nothing to report on the gap, and Next goes on`, async () => {
    bare = gone = true;
    await open(language);
    const said = SAID[language];
    await missTwice();
    assert.ok(text().includes(said.wrong));
    assert.ok(!text().includes("no longer played"));
    await click([...dom.window.document.querySelectorAll<HTMLButtonElement>("form button")].find((b) => b.textContent!.includes(said.report))!);
    assert.equal(reasons().length, 2, "the sentence and the translation can still be corrected");
    assert.ok(reasons().every((b) => !b.disabled));
    await escape();
    await click(buttons()[0]!);
    assert.deepEqual(buttons().map((b) => b.textContent), [said.skip]);
  });
}

// ---- choosing a language ---------------------------------------------------------------------

const plus = () => $("main nav > button")!;
const hintIn = () => $("form button[title]")!;
/** The second try, where the translation and its language are. */
const second = async () => {
  assert.ok(!hintIn());
  await click(buttons()[0]!);
};
const search = () => $<HTMLInputElement>("#language-search");
const rows = () => [...search()!.parentElement!.querySelectorAll<HTMLButtonElement>("li button")];
const codeOf = (b: Element) => b.lastElementChild!.textContent!;
const find = (value: string) =>
  page.act(async () => {
    Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(search()!, value);
    search()!.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
const focused = () => dom.window.document.activeElement;
const exercise = () => $("form")!.closest("section")!;

for (const language of ["en", "fr"] as const) {
  test(`${language}: every language by its code, Breton between bo and bs, and found by typing its name`, async () => {
    await open(language);
    await click(plus());
    assert.deepEqual(rows().map(codeOf), ["bn", "bo", "br", "bs", "fr", "qtq", "uk"]);
    assert.match(rows()[2]!.textContent!, language === "fr" ? /^Brezhoneg · breton/ : /^Brezhoneg · Breton/);
    assert.equal(rows()[4]!.textContent, language === "fr" ? "Françaisfr" : "Français · Frenchfr", "one name when both are the same");
    for (const [typed, found] of [["breton", ["br"]], ["BREZH", ["br"]], ["qtq", ["qtq"]], ["nosuch", null]] as const) {
      await find(typed);
      if (found) assert.deepEqual(rows().map(codeOf), found, typed);
      else assert.ok(text().includes(language === "fr" ? french["languageSearch.empty"]! : "No language matches."));
    }
  });

  test(`${language}: the hint's language, from the same list, without the language studied`, async () => {
    dom.window.localStorage.clear();
    await open(language);
    await second();
    await click(hintIn());
    assert.equal(hintIn().getAttribute("aria-expanded"), "true");
    assert.deepEqual(rows().map(codeOf).filter((c) => c !== "en"), ["bn", "bo", "bs", "fr", "qtq", "uk"]);
    assert.ok(!exercise().hidden, "the sentence stays in view");
    await find("ukrain");
    await click(rows()[0]!);
    assert.ok(!search());
    assert.ok(focused() === field(), "in the gap: Enter must not open the list again");
    assert.match(hintIn().textContent!, /^Українська/);
    await click(hintIn());
    const none = language === "fr" ? french["learn.noHintLanguage"]! : "No translation";
    await click(named(none)!);
    assert.ok(hintIn().textContent!.startsWith(none));
    assert.ok(!search());
  });
}

test("the plus becomes a cross; it and Escape close the list, back on it and on the same round", async () => {
  await open("en");
  await type("oa");
  for (const close of [escape, () => click(plus())]) {
    await click(plus());
    assert.deepEqual([!!plus().querySelector("svg.rotate-45"), plus().getAttribute("aria-expanded")], [true, "true"], "a cross");
    assert.ok(focused() === search(), "ready to type");
    assert.ok(exercise().hidden, "in place of the exercise");
    await close();
    assert.ok(!search());
    assert.ok(focused() === plus());
    assert.ok(plus().querySelector("svg:not(.rotate-45)"), "a plus again");
    assert.ok(!exercise().hidden);
    assert.equal(field().value, "oa");
  }
  await second();
  await click(hintIn());
  await escape();
  assert.ok(!search());
  assert.ok(focused() === hintIn());
  // One list at a time.
  await click(hintIn());
  await click(plus());
  assert.equal(dom.window.document.querySelectorAll("#language-search").length, 1);
  await escape();
  assert.ok(focused() === plus());
});

test("Enter in the hint's search sends no answer; on a phone the list opens without the keyboard", async () => {
  await open("en");
  await second();
  sent = [];
  await type("oant");
  await click(hintIn());
  const e = new dom.window.KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
  await page.act(async () => void search()!.dispatchEvent(e));
  assert.ok(e.defaultPrevented);
  assert.equal(sent.length, 0);
  await click(buttons()[0]!);
  assert.ok(!search(), "closed by the answer");
  await click(buttons()[0]!);
  assert.ok(!search(), "and at the next round");

  device(IPHONE);
  await open("en");
  await click(plus());
  assert.ok(focused() !== search());
  await escape();
  assert.ok(!search());
});

test("the languages practised are chips with their levels; the plus plays another one", async () => {
  played = {
    fr: { rating: rating(977), plays: 9, lastPlayedAt: "2026-12-20T00:00:00Z" },
    br: { rating: rating(300), plays: 2, lastPlayedAt: "2026-12-22T00:00:00Z" },
  };
  await open("en");
  const chips = () => [...$("main nav")!.querySelectorAll("li")].map((li) => li.textContent!.replace(/^.*?(\d*)$/, "$1"));
  assert.deepEqual(chips(), ["300", "977"]);
  await click(plus());
  await click(rows().find((b) => codeOf(b) === "uk")!);
  assert.equal($("main nav [aria-pressed=true]")!.querySelector("bdi")!.lang, "uk");
  assert.equal(chips().length, 3);
  assert.ok(focused() === field(), "in the gap of the new language");
  await click(plus());
  await click(rows().find((b) => codeOf(b) === "uk")!);
  assert.ok(focused() === field(), "and back in it when the same one is chosen");
});

test("within a plugin: every draw names it, the page says so first, and only its languages are offered", async () => {
  dom.window.history.replaceState(null, "", "/?study=br&plugin=ti");
  try {
    played = { uk: { rating: rating(400), plays: 3, lastPlayedAt: "2026-12-20T00:00:00Z" } };
    await open("en", null, true, "ti");
    assert.ok(nexts.length > 0 && nexts.every((p) => new URLSearchParams(p.split("?")[1]).get("plugin") === "ti"), nexts.join());
    assert.match(text(), /Only the sentences of Ti ar brezhoneg/);
    const links = [...$("main")!.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    assert.ok(links.includes("/plugins/ti") && links.includes("/"), links.join());
    assert.equal($("main nav")!.querySelectorAll("li").length, 1, "Ukrainian, which it does not have, is not offered");
    await click(plus());
    assert.deepEqual(rows().map((b) => codeOf(b)).sort(), ["br", "fr"]);
    await click(rows().find((b) => codeOf(b) === "fr")!);
    assert.equal(dom.window.location.search, "?study=fr&plugin=ti");
    const last = new URLSearchParams(nexts.at(-1)!.split("?")[1]);
    assert.deepEqual([last.get("language"), last.get("plugin")], ["fr", "ti"]);
    // Nothing to play there: said, and never another plugin's sentence.
    nothing = true;
    await open("en", null, true, "ti");
    assert.ok(text().includes("This plugin has no sentence to play in this language"), text());
    assert.ok(nexts.every((p) => p.includes("plugin=ti")));
  } finally {
    dom.window.history.replaceState(null, "", "/");
  }
});

test("the focus follows the round even when the browser draws a frame before React does", async () => {
  await open("en");
  const { requestAnimationFrame } = globalThis;
  const frames = (value: typeof requestAnimationFrame) => Object.defineProperty(globalThis, "requestAnimationFrame", { value, configurable: true });
  frames((f) => (f(0), 0));
  try {
    for (let i = 0; i < 2; i++) {
      assert.ok(focused() === field());
      await type("oant");
      await enter();
      assert.ok(focused() === buttons()[0], "on Next");
      await enter();
    }
  } finally {
    frames(requestAnimationFrame);
  }
});

// ---- keyboards -----------------------------------------------------------------------------
// The events below are those of the real keyboards, in their order. What they cannot show: whether
// the phone's keyboard is open, which needs a phone.

const field = () => $<HTMLInputElement>("form input")!;
const setField = (value: string) => Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value")!.set!.call(field(), value);
const fire = (event: Event) => page.act(async () => void field().dispatchEvent(event));
const key = (type: string) => {
  const e = new dom.window.KeyboardEvent(type, { key: "Unidentified", keyCode: 229, bubbles: true, cancelable: true });
  return fire(e);
};
const composition = (type: string, data: string) => fire(new dom.window.CompositionEvent(type, { data, bubbles: true }));
async function input(value: string, inputType: string, data: string | null, isComposing: boolean) {
  await fire(new dom.window.InputEvent("beforeinput", { inputType, data, isComposing, bubbles: true, cancelable: !isComposing }));
  setField(value);
  await fire(new dom.window.InputEvent("input", { inputType, data, isComposing, bubbles: true }));
}
/** Android (Gboard): the whole word is one composition, every key is 229. */
async function android(steps: string[], end = true) {
  await key("keydown");
  await composition("compositionstart", "");
  for (const text of steps) {
    await composition("compositionupdate", text);
    await input(text, "insertCompositionText", text, true);
    assert.equal(field().value, text, "the page never writes in the field while a text is composed");
    await key("keyup");
    await key("keydown");
  }
  if (end) await composition("compositionend", steps.at(-1)!);
}
const ours = () => $("form [role=group]");
const named = (label: string) => [...dom.window.document.querySelectorAll("form button")].find((b) => b.textContent!.includes(label)) as HTMLButtonElement | undefined;

test("Android: a word composed letter by letter is neither cut nor doubled, and Check works before its end", async () => {
  device(ANDROID);
  await open("en");
  await android(["o", "oa", "oan", "oant"], false);
  assert.deepEqual(buttons().map((b) => b.textContent), ["Check"]);
  await enter();
  assert.deepEqual(sent.map((a) => a.answer), ["oant"]);

  await open("en");
  await android(["o", "oa", "oan", "oant", "oanta"], false);
  await enter();
  assert.deepEqual(sent.map((a) => a.answer), ["oant", "oant"], "what is sent has no more letters than places");

  await open("en");
  await android(["o", "oa", "oan", "oant", "oanta"]);
  assert.equal(field().value, "oant", "cut once composed");
  await android(["oan", "oa"]);
  assert.equal(field().value, "oa", "deleting is a composition too");
});

test("iOS: long-press accents, in one event or replacing the letter, in the last place too", async () => {
  device(IPHONE);
  await open("en");
  await input("é", "insertText", "é", false);
  assert.equal(field().value, "é");
  await input("éañe", "insertText", "e", false);
  await input("éañé", "insertReplacementText", "é", false);
  assert.equal(field().value, "éañé");
  await input("éañéu", "insertText", "u", false);
  assert.equal(field().value, "éañé", "no more letters than places");
});

test("a dead key gives one letter, and Safari's composition ending before its last input too", async () => {
  await open("en");
  await composition("compositionstart", "");
  await input("´", "insertCompositionText", "´", true);
  await input("é", "insertCompositionText", "é", true);
  await composition("compositionend", "é");
  await input("é", "insertFromComposition", "é", false);
  assert.equal(field().value, "é");
});

test("on a computer our keyboard shows, as chosen; on a touch screen it stays closed", async () => {
  drawn = UKRAINIAN;
  await open("en");
  assert.ok(ours());
  assert.equal(field().inputMode ?? field().getAttribute("inputmode"), "none");
  for (const phone of [ANDROID, IPHONE]) {
    device(phone);
    await open("en");
    assert.equal(ours(), null);
    assert.equal(field().getAttribute("inputmode"), "text");
    assert.equal(field().lang, "uk");
  }
});

test("the keyboard is the one the language's record declares, and there is none otherwise", async () => {
  // Leksis brought one of its own to Breton.
  await open("en");
  assert.equal(ours(), null);
  assert.ok(text().includes(new Map(corpus("en.jsonl").map((l) => [l.label!, l.text])).get("learn.keyboardNone")!));
  // A language of its own: what was read is kept for the visit.
  drawn = { ...UKRAINIAN, language: "be" };
  await open("en");
  for (let i = 0; i < 20 && ![...(ours()?.querySelectorAll("button") ?? [])].some((b) => b.textContent === "дз"); i++) await page.act(async () => void (await new Promise((r) => setTimeout(r, 10))));
  const keys = [...ours()!.querySelectorAll("button")].map((b) => b.textContent);
  assert.deepEqual(keys.slice(0, 5), ["а", "б", "дз", "в", "г"]);
});

for (const language of ["en", "fr"] as const) {
  const say = (k: string) => (language === "fr" ? french[k]! : new Map(corpus("en.jsonl").map((l) => [l.label!, l.text])).get(k)!);
  test(`${language}: the wrong alphabet shows how to change keyboard and offers ours, never beside the phone's`, async () => {
    drawn = UKRAINIAN;
    for (const [phone, system] of [[ANDROID, "android"], [IPHONE, "ios"]] as const) {
      device(phone);
      await open(language);
      assert.equal(field().lang, "uk");
      if (system === "android") await android(["u"], false);
      else await input("u", "insertText", "u", false);
      assert.ok(text().includes(say("learn.otherAlphabet")));
      assert.ok(text().includes(say(`learn.changeKeyboard.${system}`)));
      await click(named(say("learn.useOurKeyboard"))!);
      assert.ok(ours());
      assert.equal(field().getAttribute("inputmode"), "none", "the phone's keyboard stays closed");
      assert.equal(dom.window.document.activeElement, field());
      assert.equal(field().value, "", "the wrong letters leave their places");
      assert.ok(!text().includes(say("learn.otherAlphabet")));
      await click([...ours()!.querySelectorAll("button")].find((b) => b.textContent === "ю")!);
      assert.equal(field().value, "ю");

      // Kept for this language, on this device.
      await open(language);
      assert.ok(ours());
      await click($(`form [aria-label="${say("learn.keyboardHide")}"]`)!);
      assert.equal(ours(), null);
      assert.equal(field().getAttribute("inputmode"), "text");
      assert.equal(dom.window.document.activeElement, field());
      await input("ю", "insertText", "ю", false);
      assert.ok(!text().includes(say("learn.otherAlphabet")));
    }
  });
}

test("a tap on the sentence, or on Next, gives the focus within the tap", async () => {
  device(ANDROID);
  await open("en");
  field().blur();
  $("form p[lang=br]")!.click();
  assert.equal(dom.window.document.activeElement, field());
  await android(["oant"]);
  await click(buttons()[0]!);
  assert.deepEqual(buttons().map((b) => b.textContent), ["Next"]);
  const holder = $<HTMLInputElement>("main input[aria-hidden]")!;
  let held = false;
  await page.act(async () => {
    buttons()[0]!.click();
    held = dom.window.document.activeElement === holder;
  });
  assert.ok(held, "the phone's keyboard opens within the tap");
  await wait();
  assert.equal(dom.window.document.activeElement, field(), "then the gap has it");
});

// ---- the gap -------------------------------------------------------------------------------
// What it holds, not how it looks: fonts, joined shapes and line breaks need a browser.

const gap = () => ({
  letters: [...dom.window.document.querySelectorAll("[data-gap] [data-letters]")].map((e) => [e.textContent, e.getAttribute("data-letters")]),
  left: dom.window.document.querySelectorAll("[data-gap] [data-place]").length,
});

test("Latin, Cyrillic, Japanese: each letter typed takes one dash, one stays for each place left", async () => {
  await open("en");
  assert.deepEqual(gap(), { letters: [], left: 4 });
  await type("oa");
  assert.deepEqual(gap(), { letters: [["o", "1"], ["a", "1"]], left: 2 });
  assert.ok(!/font-(mono|semibold)/.test($("form p[lang=br]")!.innerHTML), "the sentence's own font and weight");
  assert.ok($("[data-gap]")!.closest("[aria-hidden]"), "a screen reader reads the field, not its drawing");

  drawn = UKRAINIAN;
  await open("en");
  await type("юб");
  assert.deepEqual(gap(), { letters: [["ю", "1"], ["б", "1"]], left: 1 });

  drawn = JAPANESE;
  await open("en");
  assert.deepEqual(gap(), { letters: [], left: 1 });
  await type("読");
  assert.deepEqual(gap(), { letters: [["読", "1"]], left: 0 });
});

test("Arabic: the letters typed stay one text, joined to the word, over as many dashes", async () => {
  drawn = ARABIC;
  await open("en");
  assert.equal(field().dir, "rtl");
  assert.deepEqual(gap(), { letters: [], left: 2 });
  await type("ت");
  assert.deepEqual(gap(), { letters: [["\u200Dت", "1"]], left: 1 });
  await type("تا");
  assert.deepEqual(gap(), { letters: [["\u200Dتا", "2"]], left: 0 });
  assert.equal(field().value, "تا", "what is sent holds no joiner");
  await enter();
  await type("تا");
  await enter();
  assert.deepEqual([...$("main")!.querySelectorAll<HTMLElement>("p:not([dir]) > :is(del, strong)")].map((e) => [e.textContent, e.dir]), [["تا", "rtl"], ["oant", "rtl"]], "apart from the points after them");
});

test("a link to a language opens it; one with nothing to play says so and offers the others", async () => {
  drawn = UKRAINIAN;
  await open("en", "uk");
  assert.equal($("nav [aria-pressed=true]")!.querySelector("bdi")!.lang, "uk");
  assert.ok($("form p[lang=uk]"));

  dom.window.history.replaceState(null, "", "/#xx");
  drawn = BRETON;
  await open("en", "xx");
  assert.ok(!$("form p[lang]"), "no other language instead");
  assert.match(text(), /nothing to play in this language yet: xx/);
  // Play in the menu: the link is gone, and what was played before is back.
  dom.window.history.replaceState(null, "", "/");
  await open("en", null, false);
  assert.ok($("form p[lang=br]") && !text().includes("nothing to play in this language yet"));

  dom.window.history.replaceState(null, "", "/#xx");
  await open("en", "xx");
  await click([...dom.window.document.querySelectorAll<HTMLButtonElement>("section button")].find((b) => b.textContent!.includes("Brezhoneg"))!);
  assert.ok($("form p[lang=br]"));
  assert.equal(dom.window.location.hash, "", "the address no longer names the other one");
  assert.equal(JSON.parse(dom.window.localStorage.getItem("leksis.learn.v1")!).study, "br");
  dom.window.history.replaceState(null, "", "/?study=br");
});

for (const language of ["en", "fr"] as const) {
  const w = (key: string) => (language === "fr" ? french[`welcome.${key}`]! : (en.welcome as Record<string, string>)[key]!).replace("{{level}}", "300");
  let ended: string[][] = [];
  const welcome = async () => {
    await open(language);
    ended = [];
    await page.act(async () => root!.render(page.createElement(page.LoginPromptProvider, { children: page.createElement(page.WelcomePage, { onEnd: (chosen: string[]) => ended.push(chosen) }) })));
    await wait();
  };
  const labelled = (name: string) => [...$("main")!.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent!.trim() === name || b.textContent!.trim().startsWith(`${name} `))!;
  const levels = () => [...$("main")!.querySelectorAll("ul li")].slice(0, 2).map((li) => li.textContent);
  const settled = () => wait(1500);

  test(`${language}: the welcome: languages, one word in each that has one, from 0 to 300, then Play`, async () => {
    await welcome();
    assert.ok(text().includes(w("which")));
    assert.ok(labelled(w("start")).disabled, "a language first");
    const chips = [...$("main")!.querySelectorAll("button[aria-pressed]")];
    assert.deepEqual(chips.map((b) => b.textContent), ["Brezhoneg"], "with a course, and a public one");
    await click(labelled("Brezhoneg"));
    for (const tag of ["uk", "fr"]) await click([...$("main")!.querySelectorAll<HTMLButtonElement>("ul button")].find((b) => b.textContent!.endsWith(tag))!);
    assert.equal($("main")!.querySelectorAll("button[aria-pressed=true]").length, 3);
    await click(labelled(w("start")));

    // French has no such sentence: Play is enough.
    assert.deepEqual(levels(), ["Brezhoneg0", "Українська0"]);
    assert.ok(text().includes("Demat, penaos emañ kont ganit?") && text().includes(w("complete")));
    await type("zz");
    await enter();
    assert.deepEqual(levels(), ["Brezhoneg0", "Українська0"], "missed: again");
    assert.ok(!text().includes(SAID[language].halfPoints));
    await type("at");
    await enter();
    await settled();
    assert.deepEqual(levels(), ["Brezhoneg300", "Українська0"]);
    assert.ok(text().includes(w("begins")) && text().includes(w("nextLanguage")));
    await click(buttons()[0]!);
    assert.ok(text().includes("Привіт, як справи?"));
    await type("іт");
    await enter();
    await settled();
    assert.deepEqual(levels(), ["Brezhoneg300", "Українська300"]);
    assert.ok(text().includes(w("ready")));
    assert.deepEqual(ended, []);
    await click($("form p[lang=uk] button")!);
    assert.deepEqual(ended, [["br", "uk", "fr"]]);
    assert.equal(sent.length, 0, "nothing was sent");
    assert.equal(nexts.length, 1, "nor drawn, but for the page opened before");
  });

  test(`${language}: without a first word in any of them, and for later, one goes to Play at once`, async () => {
    await welcome();
    await click([...$("main")!.querySelectorAll<HTMLButtonElement>("ul button")].find((b) => b.textContent!.endsWith("fr"))!);
    await click(labelled(w("start")));
    assert.deepEqual(ended, [["fr"]]);
    await welcome();
    await click(labelled(w("later")));
    assert.deepEqual(ended, [[]]);
  });

  test(`${language}: Learn shows the public courses of the languages one practises; the login window can lead to a new account`, async () => {
    const d = (key: string) => (language === "fr" ? french[key]! : (key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string));
    const show = async (view: unknown, props: object) => {
      await page.act(async () => root!.render(page.createElement(page.LoginPromptProvider, { children: page.createElement(view, props) })));
      await wait();
    };
    await open(language);
    await show(page.LearnPage, { course: null, language: null });
    assert.ok(text().includes(d("course.suggested")));
    assert.deepEqual([...$("main")!.querySelectorAll("li a")].map((a) => a.getAttribute("href")), ["/plugins/ti"], "neither a private one nor another language's");
    await show(page.LearnPage, { course: null, language: "uk" });
    assert.ok(!text().includes(d("course.suggested")), "none teaches it");

    await show(page.WelcomePage, { onEnd: () => undefined });
    await click(labelled(d("auth.logIn")));
    const create = [...dom.window.document.querySelectorAll<HTMLButtonElement>("[role=dialog] button")].find((b) => b.textContent === d("auth.create"))!;
    await click(create);
    assert.equal((globalThis as { accountsAsked?: number }).accountsAsked, language === "en" ? 1 : 2);
  });
}
