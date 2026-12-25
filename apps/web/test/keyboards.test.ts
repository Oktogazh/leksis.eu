// The on-screen keyboards of a language, in the whole app rendered by jsdom, in English and in French: edited on the
// language's page, published, shown in Play, and kept on the device for playing offline. Layout needs a browser.
import { readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { isValidKeyboards, learnerTarget } from "@leksis/types";
import en from "../src/i18n/locales/en.json";
import { keyboardDrafts, keyboardOf, keyboardProblems, newKeyboard, type KeyboardDraft } from "../src/lib/keyboard-draft";

// ---- the text of a keyboard ----------------------------------------------------------------------

const draft = (text: string, name = ""): KeyboardDraft => ({ ...newKeyboard(), text, name });
const problems = (text: string, name = "") => keyboardProblems(draft(text, name));

test("a text becomes rows: any spaces between two keys, empty lines left out", () => {
  assert.deepEqual(keyboardOf(draft("  a  b\tc'h \n\n\u3000ñ\u3000zh\n", " Brezhoneg ")), { name: "Brezhoneg", rows: ["a b c'h", "ñ zh"] });
  assert.deepEqual(keyboardOf(draft("அ ா ்")), { rows: ["அ ா ்"] }, "a sign alone is a key");
  assert.deepEqual(keyboardOf(draft("𞤀 𞤁\nض ص")), { rows: ["𞤀 𞤁", "ض ص"] }, "nothing is reordered nor cut");
  for (const text of ["a b", "அ ா ்", "𞤀 𞤁", "e\u0301 é"]) assert.ok(isValidKeyboards([keyboardOf(draft(text))]), text);
});

test("a record's keyboards come back as they were, with what the form does not know of them", () => {
  const kept = [{ name: " x ", rows: ["a \u00a0 b", "c"], colour: "red" }, { rows: ["d"] }, { name: "", rows: ["e"] }];
  assert.deepEqual(keyboardDrafts(kept).map(keyboardOf), kept);
  const [first] = keyboardDrafts(kept);
  assert.deepEqual(keyboardOf({ ...first!, text: `${first!.text}  d` }), { name: " x ", rows: ["a \u00a0 b", "c d"], colour: "red" });
  assert.deepEqual(keyboardOf({ ...first!, name: "" }), { rows: ["a \u00a0 b", "c"], colour: "red" }, "a name can be taken off");
  assert.deepEqual(keyboardDrafts([null, { rows: ["a  b", 3] }, 4]).map(keyboardOf), [{ rows: ["a b"] }], "a malformed one is mended");
  assert.deepEqual(keyboardDrafts(undefined), []);
});

test("each limit of the lexicon has its problem, and nothing else has one", () => {
  const keys = (n: number) => Array.from({ length: n }, (_, i) => String.fromCodePoint(0x1e900 + i)).join(" ");
  assert.deepEqual(problems(Array(8).fill(keys(16)).join("\n"), "x".repeat(64)), []);
  assert.deepEqual(problems(" \n"), [{ problem: "noKey" }]);
  assert.deepEqual(problems("a\n\n".repeat(9)), [{ problem: "tooManyRows", n: 9, max: 8 }]);
  assert.deepEqual(problems(`a\n${keys(17)}`), [{ problem: "tooManyKeys", row: 2, n: 17, max: 16 }]);
  assert.deepEqual(problems("a b\n\nc'h c'h"), [{ problem: "keyTwice", row: 2, key: "c'h" }]);
  assert.deepEqual(problems("a".repeat(129)), [{ problem: "rowTooLong", row: 1 }]);
  assert.deepEqual(problems("𞤀\u0301\u0301".repeat(100)), [{ problem: "rowTooLong", row: 1 }], "bytes count too");
  assert.deepEqual(problems("a", "x".repeat(65)), [{ problem: "nameTooLong", max: 64 }]);
});

// ---- the network ---------------------------------------------------------------------------------

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.keyboards-test`;
const lines = (file: string) =>
  readFileSync(new URL(`../../api/corpora/leksis-interface/${file}`, import.meta.url), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(lines("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const [ANA, BOT] = ["a", "b"].map((c) => `did:plc:${c.repeat(24)}`) as [string, string];
type Language = "en" | "fr";
/** A language of its own for each run: what was read is kept for the visit. */
let tag = "qtl";
const uri = (did: string) => `at://${did}/eu.leksis.language/${tag}`;
const RECORD = () => ({
  $type: "eu.leksis.language", tag,
  translations: [{ languageID: tag, translation: "leksis test", note: "kept" }, { languageID: "en", translation: "Test language" }],
  keyboards: [{ name: "Aozadur", rows: ["ab cd", "e"], colour: "red" }] as unknown,
  alphabet: "a b c", createdAt: "2026-01-01T00:00:00Z",
});
let records: Record<string, Record<string, unknown>>;
let current: string;
let puts: { repo: string; collection: string; rkey: string; record: Record<string, unknown>; swapRecord: string | null }[];
let refuse: boolean;
/** The AppView hears of a new version at once. */
let indexed: boolean;
/** When the AppView received the current version; null: an API that does not say, as in v0.40.0. */
let indexedAt: string | null;
/** How far the server's clock is ahead of this device's. */
let ahead: number;
/** Something another device does just before the next write arrives. */
let between: (() => void) | null;
const cidOf = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
let offline: boolean;
let drawn: number;

const rating = (r: number) => ({ r, rd: 90, vol: 0.06 });
const mask = { id: "word-part:4-6", kind: "word-part", start: 4, end: 6, answers: ["cd"], rating: rating(learnerTarget(300)), plays: 3, correct: 2, draws: 0, relevance: 1, state: "proven", createdAt: "2026-12-01T00:00:00Z" };
function answer(path: string): unknown {
  if (path === `/languages/${tag}/currentRecord`) return { tag, recordURI: current, cid: "c", authorDID: current.split("/")[2], ...(indexedAt && { indexedAt }) };
  if (path === `/languages/${tag}/dashboard`)
    return {
      language: { tag, recordURI: current }, entriesCount: 0, todoCount: 0, todoEntries: [], feed: [], activity: [], relationCounts: { live: 0, stale: 0, unresolved: 0, oversize: 0 },
      untranslatedSenses: 0, parkedRelations: [], missingFormsCount: 0, missingFormEntries: [],
    };
  if (path.startsWith("/languages")) return { languages: [{ tag, endonym: "leksis test" }], labels: [], paradigms: [], sources: [] };
  if (path === "/corpora/languages") return { languages: [{ language: tag, segments: 60 }] };
  if (path === "/learn/sessions") return { learner: "l1", secret: "s1" };
  if (path.startsWith("/learn/next")) {
    const text = `abo cde x${++drawn}.`;
    return { item: { kind: "segment", key: `k${drawn}`, language: tag, text, origin: { corpus: "lxc", address: drawn }, difficulty: null }, exercise: { text, masks: [{ ...mask }] }, hint: null, learner: { rating: rating(300), plays: 0 }, lately: [] };
  }
  if (path === "/learn/attempts")
    return { attempt: "a1", exercise: "s:k1", maskId: mask.id, stored: true, verdict: "correct", score: 1, solution: "cd", learner: { before: rating(300), after: rating(309), weight: 1 }, mask: { before: rating(100), after: rating(95), state: "proven" } };
  if (path.startsWith("/learn/me")) return { learner: "l1", did: null, known: [], hidden: [], languages: {}, courses: {} };
  return undefined;
}

// ---- the page ------------------------------------------------------------------------------------

type Page = {
  App: unknown; ThemeProvider: unknown;
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;
const agent = { com: { atproto: {
  server: { getServiceAuth: async () => Promise.reject(new Error("not in this test")) },
  repo: {
    getRecord: async ({ repo, collection, rkey }: { repo: string; collection: string; rkey: string }) => {
      const value = records[`at://${repo}/${collection}/${rkey}`];
      if (!value) throw Object.assign(new Error("none"), { error: "RecordNotFound" });
      return { data: { uri: `at://${repo}/${collection}/${rkey}`, cid: cidOf(value), value } };
    },
    listRecords: async () => ({ data: { records: [] } }),
    putRecord: async (x: (typeof puts)[number]) => {
      // The settings that follow the account: another record (test/account-settings.test.ts).
      if ((x as { collection?: string }).collection === "eu.leksis.profile") return { data: { uri: "", cid: "p" } };
      if (refuse) throw new Error("refused");
      between?.();
      between = null;
      const there = records[uri(x.repo)];
      if (x.swapRecord !== (there ? cidOf(there) : null)) throw Object.assign(new Error("swap"), { error: "InvalidSwap" });
      puts.push(x);
      records[uri(x.repo)] = JSON.parse(JSON.stringify(x.record)) as Record<string, unknown>;
      if (indexed) current = uri(x.repo);
      if (indexed && indexedAt) indexedAt = new Date(Date.now() + ahead).toISOString();
      return { data: { uri: current, cid: "c2" } };
    },
  },
} } };
const session = (s: unknown) => Object.defineProperty(globalThis, "testSession", { value: s, configurable: true });
const CONNECTED = { status: "connected", did: ANA, handle: "ana.test", agent, profile: { interfaceLanguage: "en", languages: ["br"] } };
const NOBODY = { status: "disconnected", did: null, handle: null, agent: null, profile: null, loggedOut: false };

let visits = 0;
/** The app as after a reload: what the page had in memory is gone, what is on the device stays. */
async function visit() {
  await page?.act(async () => root?.unmount());
  root = undefined;
  page = (await import(`${pathToFileURL(`${outDir}/app.mjs`).href}?visit=${++visits}`)) as Page;
  for (const [key, text] of Object.entries(french)) page.i18n.addResource("fr", "translation", key, text);
}

before(async () => {
  console.warn = console.error = () => undefined;
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = (() => undefined) as typeof w.scrollTo;
  w.HTMLElement.prototype.scrollTo = (() => undefined) as typeof w.HTMLElement.prototype.scrollTo;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  Object.defineProperty(w.navigator, "onLine", { get: () => !offline, configurable: true });
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (address: string) => {
    if (offline) throw new TypeError("Failed to fetch");
    const url = new URL(address, "https://leksis.test");
    const json = (x: unknown) => new Response(JSON.stringify(x ?? { error: "not in this test" }), { status: x ? 200 : 404, headers: { date: new Date(Date.now() + ahead).toUTCString() } });
    if (url.hostname === "plc.directory") return json({ id: url.pathname.slice(1), service: [{ id: "#atproto_pds", type: "AtprotoPersonalDataServer", serviceEndpoint: "https://pds.test" }] });
    if (url.hostname === "pds.test") {
      const value = records[`at://${url.searchParams.get("repo")}/${url.searchParams.get("collection")}/${url.searchParams.get("rkey")}`];
      return json(value && { uri: "", cid: "c", value });
    }
    return json(answer(url.pathname.replace(/^\/api/, "") + url.search));
  }) as typeof fetch;
  const ENTRY = "virtual:keyboards";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    session: `export const useSession = () => globalThis.testSession;`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "keyboards-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  process.env.NODE_ENV = "test";
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});
let runs = 0;
beforeEach(async () => {
  if (!dom) return;
  tag = `q${"ts"[Math.floor(runs / 26)]}${String.fromCharCode(97 + (runs++ % 26))}`;
  [records, current, puts, refuse, offline, drawn, indexed, between, indexedAt, ahead] = [{ [uri(BOT)]: RECORD() }, uri(BOT), [], false, false, 0, true, null, null, 0];
  dom.window.localStorage.clear();
  session(CONNECTED);
  await visit();
});

const doc = () => dom.window.document;
const wait = (ms = 100) => page.act(() => new Promise((r) => setTimeout(r, ms)));
const say = (language: Language, key: string, values: Record<string, unknown> = {}): string =>
  Object.entries(values).reduce((s, [k, v]) => s.replace(`{{${k}}}`, String(v)), language === "fr" ? french[key]! : (key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], en) as string));
async function open(address: string, language: Language) {
  await page.act(async () => root?.unmount());
  dom.window.history.replaceState(null, "", address);
  await page.i18n.changeLanguage(language);
  root = page.createRoot(doc().querySelector("#root")!);
  await page.act(async () => root!.render(page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) })));
  await wait();
}
const box = () => doc().querySelector<HTMLElement>("[role=dialog]");
const button = (text: string, within: ParentNode = box() ?? doc()) =>
  [...within.querySelectorAll<HTMLButtonElement>("button")].find((x) => (x.getAttribute("aria-label") ?? x.textContent!).trim() === text || x.firstElementChild?.textContent === text);
async function press(text: string) {
  const el = button(text);
  assert.ok(el, `no "${text}": ${(box() ?? doc().body).textContent}`);
  await page.act(async () => el.click());
  await wait(40);
}
async function write(el: HTMLInputElement | HTMLTextAreaElement, value: string) {
  await page.act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value")!.set!.call(el, value);
    el.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
}
const groups = () => [...box()!.querySelectorAll<HTMLElement>("ol > li")];
const nameOf = (i: number) => groups()[i]!.querySelector("input")!;
const keysOf = (i: number) => groups()[i]!.querySelector("textarea")!;
const drawnIn = (el: ParentNode | null | undefined) => [...(el?.querySelectorAll("div") ?? [])].map((row) => [...row.children].filter((x) => x.tagName === "BUTTON").map((b) => b.textContent)).filter((r) => r.length).slice(0, -1);
const preview = (i: number) => drawnIn(groups()[i]!.querySelector("[aria-hidden=true] [role=group]"));
const inPlay = () => drawnIn(doc().querySelector("form [role=group]"));
const escape = () => page.act(async () => void doc().activeElement!.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
const stored = () => (JSON.parse(dom.window.localStorage.getItem("leksis.keyboards.v1") ?? "{}") as Record<string, string[]>)[tag];
const edit = async (language: Language) => {
  await open(`/dictionary/language/${tag}`, language);
  await press(say(language, "keyboards.card"));
  await wait();
};
const play = (language: Language) => open(`/?study=${tag}`, language);

for (const language of ["en", "fr"] as const) {
  const s = (key: string, values?: Record<string, unknown>) => say(language, key, values);

  test(`${language}: added, named, ordered, removed, published: only the keyboards change in the record`, async () => {
    await edit(language);
    assert.ok(box()!.textContent!.includes(s("keyboards.title", { language: "leksis test" })));
    assert.deepEqual([nameOf(0).value, keysOf(0).value], ["Aozadur", "ab cd\ne"]);
    assert.deepEqual(preview(0), [["ab", "cd"], ["e"]]);
    assert.ok(button(s("grammar.publish"))!.disabled, "nothing to publish yet");

    await press(s("keyboards.add"));
    assert.equal(doc().activeElement, nameOf(1));
    await write(nameOf(1), "العربية");
    await write(keysOf(1), "ض  ص\nா 𞤀 ");
    assert.deepEqual(preview(1), [["ض", "ص"], ["ா", "𞤀"]]);
    assert.deepEqual([keysOf(1).dir, keysOf(1).lang], ["auto", tag]);
    await press(s("keyboards.up", { n: 2 }));
    assert.equal(keysOf(0).value, "ض  ص\nா 𞤀 ");
    assert.ok(box()!.textContent!.includes(s("keyboards.first")));
    await press(s("grammar.publish"));
    await wait();

    assert.equal(box(), null);
    const { createdAt, ...record } = puts[0]!.record;
    assert.notEqual(createdAt, RECORD().createdAt);
    const { createdAt: _, ...before } = RECORD();
    assert.deepEqual(record, { ...before, keyboards: [{ name: "العربية", rows: ["ض ص", "ா 𞤀"] }, { name: "Aozadur", rows: ["ab cd", "e"], colour: "red" }] });
    assert.deepEqual([puts.length, puts[0]!.repo, puts[0]!.collection, puts[0]!.rkey], [1, ANA, "eu.leksis.language", tag]);

    await play(language);
    assert.deepEqual(inPlay(), [["ض", "ص"], ["ா", "𞤀"]], "Play shows the first, drawn like the preview");
  });

  test(`${language}: what the lexicon refuses is said, and not published`, async () => {
    await edit(language);
    await write(keysOf(0), "a a\n" + Array.from({ length: 17 }, (_, i) => `k${i}`).join(" "));
    assert.ok(groups()[0]!.textContent!.includes(s("keyboards.problem.keyTwice", { row: 1, key: "a" })));
    assert.ok(groups()[0]!.textContent!.includes(s("keyboards.problem.tooManyKeys", { row: 2, n: 17, max: 16 })));
    assert.equal(keysOf(0).getAttribute("aria-invalid"), "true");
    await press(s("grammar.publish"));
    await wait();
    assert.equal(doc().activeElement, keysOf(0));
    await write(keysOf(0), "a");
    await press(s("keyboards.add"));
    assert.ok(!groups()[1]!.textContent!.includes(s("keyboards.problem.noKey")), "not before one tries");
    await press(s("grammar.publish"));
    assert.ok(groups()[1]!.textContent!.includes(s("keyboards.problem.noKey")));
    assert.equal(puts.length, 0);
    for (let i = 0; i < 2; i++) await press(s("keyboards.add"));
    assert.equal(button(s("keyboards.add")), undefined);
    assert.ok(box()!.textContent!.includes(s("keyboards.most", { max: 4 })));
  });

  test(`${language}: changes are not lost by closing, by a refusal, nor written over somebody else's`, async () => {
    await edit(language);
    await escape();
    await wait(40);
    assert.equal(box(), null, "nothing changed, nothing asked");
    await press(s("keyboards.card"));
    await wait();
    await write(keysOf(0), "x y");
    await escape();
    assert.ok(box()!.textContent!.includes(s("keyboards.leave")));
    assert.equal(doc().activeElement, button(s("keyboards.stay")));
    await escape();
    await wait(40);
    assert.ok(!box()!.textContent!.includes(s("keyboards.leave")));
    assert.equal(doc().activeElement, button(s("languageRecord.cancel")));
    const leave = new dom.window.Event("beforeunload", { cancelable: true });
    dom.window.dispatchEvent(leave);
    assert.ok(leave.defaultPrevented);

    refuse = true;
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("grammar.errors.writeFailed")));
    assert.equal(keysOf(0).value, "x y");
    refuse = false;

    // Gone by the browser's "back", and there again.
    await edit(language);
    assert.equal(keysOf(0).value, "x y");

    records[current]!.keyboards = [{ rows: ["theirs"] }];
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("keyboards.stale")));
    assert.equal(puts.length, 0);
    await press(s("languageRecord.cancel"));
    await press(s("keyboards.leaveConfirm"));
    assert.equal(box(), null);
    await press(s("keyboards.card"));
    await wait();
    assert.equal(keysOf(0).value, "theirs");

    // A name published meanwhile stays.
    await write(keysOf(0), "mine");
    records[current]!.translations = [{ languageID: tag, translation: "new name" }];
    await press(s("grammar.publish"));
    await wait();
    assert.deepEqual([puts[0]!.record.translations, puts[0]!.record.keyboards], [[{ languageID: tag, translation: "new name" }], [{ rows: ["mine"] }]]);
  });

  test(`${language}: what a letter is: each mistake said, published alone, never over somebody else's`, async () => {
    records[current]!.spelling = { letters: ["dz"], later: 1 };
    await open(`/dictionary/language/${tag}`, language);
    await press(s("spelling.card"));
    await wait();
    const letters = () => box()!.querySelector<HTMLInputElement>("input:not([type=checkbox])")!;
    const capitals = () => box()!.querySelector<HTMLInputElement>("input[type=checkbox]")!;
    assert.deepEqual([letters().value, capitals().checked, button(s("grammar.publish"))!.disabled], ["dz", false, true]);
    await write(letters(), "c dz DZ c-h");
    for (const [problem, letter] of [["single", "c"], ["twice", "DZ"], ["sign", "c-h"]] as const) assert.ok(box()!.textContent!.includes(s(`spelling.problem.${problem}`, { letter })), problem);
    await press(s("grammar.publish"));
    assert.deepEqual([puts.length, doc().activeElement], [0, letters()]);
    await escape();
    assert.ok(box()!.textContent!.includes(s("keyboards.leave")));
    await press(s("keyboards.stay"));

    await write(letters(), " Dz  c’h ");
    await page.act(async () => capitals().click());
    records[current]!.spelling = { letters: ["theirs"] };
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("spelling.stale")));
    assert.equal(puts.length, 0);
    records[current]!.spelling = { letters: ["dz"], later: 1 };
    await press(s("grammar.publish"));
    await wait();
    assert.equal(box(), null);
    const { createdAt: _, ...record } = puts[0]!.record;
    const { createdAt: __, ...before } = RECORD();
    assert.deepEqual(record, { ...before, spelling: { later: 1, letters: ["dz", "c’h"], capitalNouns: true } });

    // The names, edited afterwards, keep it.
    await names();
    await write(nameIn(tag), "better");
    await save();
    assert.deepEqual(puts[1]!.record.spelling, record.spelling);
  });

  /** The dialog of the names, and the field of one of them. */
  const names = async () => {
    await press(s("languagePage.editRecord"));
    await wait();
  };
  const nameIn = (l: string) => [...box()!.querySelectorAll<HTMLInputElement>("input[id^=language-record-name]")].find((x) => x.parentElement!.textContent!.includes(l))!;
  const save = async () => {
    await press(s("languageRecord.save"));
    await wait();
  };

  test(`${language}: editing a name keeps what was published since the page was opened`, async () => {
    await open(`/dictionary/language/${tag}`, language);
    await names();
    const now = records[current]!;
    now.keyboards = [{ rows: ["new"] }];
    now.grammar = { pos: [{ value: "NOUN", label: { long: "noun" } }] };
    now.translations = [...RECORD().translations, { languageID: "de", translation: "Testsprache" }];
    await write(nameIn(tag), "better");
    await save();
    assert.equal(box(), null);
    const { createdAt: _, ...record } = puts[0]!.record;
    const { createdAt: __, ...before } = RECORD();
    assert.deepEqual(record, { ...before, keyboards: now.keyboards, grammar: now.grammar, translations: [{ languageID: tag, translation: "better", note: "kept" }, { languageID: "en", translation: "Test language" }, { languageID: "de", translation: "Testsprache" }] });
  });

  test(`${language}: a name somebody else changed meanwhile is not written over`, async () => {
    await open(`/dictionary/language/${tag}`, language);
    await names();
    await write(nameIn(tag), "mine");
    records[current]!.translations = [{ languageID: tag, translation: "theirs" }];
    await save();
    assert.ok(box()!.textContent!.includes(s("languageRecord.stale")));
    assert.equal(puts.length, 0);
    await press(s("languageRecord.cancel"));
    await names();
    assert.equal(nameIn(tag).value, "theirs", "opened again, it starts from theirs");
  });

  test(`${language}: one's own version, published just before and not indexed yet, is the one to start from`, async () => {
    // This device's clock is behind the one that wrote the record.
    records[current]!.createdAt = new Date(Date.now() + 3_600_000).toISOString();
    indexed = false;
    await edit(language);
    await write(keysOf(0), "first");
    await press(s("grammar.publish"));
    await wait();
    assert.equal(current, uri(BOT));
    await open(`/dictionary/language/${tag}`, language);
    await names();
    await write(nameIn(tag), "second");
    await save();
    await edit(language);
    assert.equal(keysOf(0).value, "first");
    await write(keysOf(0), "third");
    await press(s("grammar.publish"));
    await wait();
    const { translations, keyboards } = puts.at(-1)!.record as { translations: { translation: string }[]; keyboards: unknown };
    assert.deepEqual([puts.length, translations[0]!.translation, keyboards], [3, "second", [{ name: "Aozadur", rows: ["third"], colour: "red" }]]);
    assert.equal(puts[0]!.swapRecord, null);
  });

  test(`${language}: the grammar: names and keyboards published meanwhile stay, somebody else's grammar is not written over`, async () => {
    const abbreviations = ["a", "b", "c"].map((value) => ({ value, short: `${value}.`, long: `long ${value}` }));
    records[current]!.grammar = { abbreviations };
    const removeFirst = async () => {
      await open(`/dictionary/language/${tag}`, language);
      await press(s("grammar.title"));
      await wait();
      await press(s("grammar.abbreviationsLevel"));
      await press(s("grammar.removeAbbreviation"));
    };
    await removeFirst();
    records[current]!.keyboards = [{ rows: ["new"] }];
    records[current]!.translations = [{ languageID: tag, translation: "new name" }];
    indexed = false;
    await press(s("grammar.publish"));
    await wait();
    const { createdAt: _, ...record } = puts[0]!.record;
    const { createdAt: __, ...now } = records[uri(BOT)]!;
    assert.deepEqual(record, { ...now, grammar: { abbreviations: abbreviations.slice(1) } });

    // Again, before that one is indexed: it starts from it.
    await removeFirst();
    await press(s("grammar.publish"));
    await wait();
    assert.deepEqual([puts.length, puts[1]!.record.grammar], [2, { abbreviations: abbreviations.slice(2) }]);

    records[current]!.createdAt = new Date(Date.now() + 60_000).toISOString();
    await removeFirst();
    records[current]!.grammar = { abbreviations: [{ value: "z", short: "z.", long: "theirs" }] };
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("grammar.errors.stale")));
    assert.equal(puts.length, 2);
  });

  test(`${language}: one's own older version, long since replaced, is left aside`, async () => {
    records[uri(ANA)] = { ...RECORD(), keyboards: [{ rows: ["old"] }], createdAt: "2025-01-01T00:00:00Z" };
    await edit(language);
    assert.equal(keysOf(0).value, "ab cd\ne");
  });

  test(`${language}: a version received since, with an older date, is the one to start from`, async () => {
    // One's own is dated later than theirs, but the AppView had it before.
    records[uri(ANA)] = { ...RECORD(), translations: [{ languageID: tag, translation: "old" }], keyboards: [{ rows: ["old"] }], createdAt: "2026-06-01T00:00:00Z" };
    const received = (indexedAt = "2026-06-02T00:00:00.000Z");
    await edit(language);
    assert.equal(keysOf(0).value, "ab cd\ne");
    await write(keysOf(0), "new");
    await press(s("grammar.publish"));
    await wait();
    const { translations, createdAt } = puts[0]!.record as { translations: unknown; createdAt: string };
    assert.deepEqual(translations, RECORD().translations, "theirs stay");
    assert.ok(createdAt > received);
  });

  test(`${language}: one's own version not indexed yet is found, whichever clock is wrong`, async () => {
    for (const [i, hours] of [-3, 3].entries()) {
      if (i) {
        records = { [uri(BOT)]: RECORD() };
        puts = [];
        dom.window.localStorage.clear();
        await visit();
      }
      ahead = hours * 3_600_000;
      indexed = false;
      indexedAt = new Date(Date.now() + ahead - 5_000).toISOString();
      await edit(language);
      await write(keysOf(0), "first");
      await press(s("grammar.publish"));
      await wait();
      await edit(language);
      assert.equal(keysOf(0).value, "first", `the server ${hours} hours ahead`);
      // The bot's is received after it, with the date it had: theirs again.
      indexedAt = new Date(Date.now() + ahead + 2_000).toISOString();
      await edit(language);
      assert.equal(keysOf(0).value, "ab cd\ne", `the server ${hours} hours ahead`);
    }
    // Written by a device whose clock was a day ahead: that date proves nothing.
    ahead = 0;
    records[uri(ANA)] = { ...RECORD(), keyboards: [{ rows: ["old"] }], createdAt: new Date(Date.now() + 86_400_000).toISOString() };
    await edit(language);
    assert.equal(keysOf(0).value, "ab cd\ne");
  });

  test(`${language}: one's own version that the AppView refused is left aside`, async () => {
    const refused = [
      { translations: [{ languageID: tag, translation: " " }, { languageID: "en", translation: "Mine" }] },
      { keyboards: [{ rows: ["a  b"] }] },
      { grammar: { inherent: [{ category: { upos: { value: "NOUN" } }, feature: "Gender" }] } },
    ];
    for (const received of [null, "2026-01-01T00:00:01.000Z"])
      for (const bad of refused) {
        records[uri(ANA)] = { ...RECORD(), keyboards: [{ rows: ["mine"] }], ...bad, createdAt: new Date(Date.now() - 1_000).toISOString() };
        indexedAt = received;
        await edit(language);
        assert.equal(keysOf(0).value, "ab cd\ne", JSON.stringify(bad));
      }
    records[uri(ANA)] = { ...RECORD(), keyboards: [{ rows: ["mine"] }], createdAt: new Date(Date.now() - 1_000).toISOString() };
    await edit(language);
    assert.equal(keysOf(0).value, "mine", "a sound one is not");
  });

  test(`${language}: the name of a language in itself is never saved blank, and one published without is mended`, async () => {
    await open(`/dictionary/language/${tag}`, language);
    await names();
    await write(nameIn(tag), "  ");
    await save();
    assert.ok(box()!.textContent!.includes(s("addLanguage.errors.endonymRequired")));
    assert.equal(puts.length, 0);

    // The current one is one's own, rewritten since in a way that was refused.
    records[uri(ANA)] = { ...RECORD(), translations: [{ languageID: tag, translation: "" }, { languageID: "en", translation: "Test language" }] };
    current = uri(ANA);
    await edit(language);
    await write(keysOf(0), "x");
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("grammar.errors.writeFailed")), "not published unheard");
    assert.equal(puts.length, 0);
    await open(`/dictionary/language/${tag}`, language);
    await names();
    await write(nameIn(tag), "mended");
    await save();
    assert.deepEqual([puts.length, (puts[0]!.record.translations as unknown[]).length], [1, 2]);
  });

  test(`${language}: another tab writes at the same moment: its names stay, its keyboards are not written over`, async () => {
    records[uri(ANA)] = RECORD();
    current = uri(ANA);
    await edit(language);
    await write(keysOf(0), "mine");
    between = () => (records[current]!.translations = [{ languageID: tag, translation: "other tab" }]);
    await press(s("grammar.publish"));
    await wait();
    assert.deepEqual([puts.length, puts[0]!.record.translations, puts[0]!.record.keyboards], [1, [{ languageID: tag, translation: "other tab" }], [{ name: "Aozadur", rows: ["mine"], colour: "red" }]]);
    await edit(language);
    await write(keysOf(0), "again");
    between = () => (records[current]!.keyboards = [{ rows: ["other tab"] }]);
    await press(s("grammar.publish"));
    await wait();
    assert.ok(box()!.textContent!.includes(s("keyboards.stale")));
    assert.equal(puts.length, 1);
  });

  test(`${language}: Play offline has the last keyboard, which follows a change and a removal`, async () => {
    session(NOBODY);
    await play(language);
    assert.deepEqual(inPlay(), [["ab", "cd"], ["e"]]);
    assert.deepEqual(stored(), ["ab cd", "e"]);
    const field = () => doc().querySelector<HTMLInputElement>("form input")!;
    const keys = () => [...doc().querySelectorAll<HTMLButtonElement>("form [role=group] button")];
    const typeAndSend = async () => {
      await page.act(async () => keys().find((b) => b.textContent === "cd")!.click());
      assert.equal(field().value, "cd", "a key of two letters");
      await page.act(async () => void doc().querySelector("form")!.dispatchEvent(new dom.window.Event("submit", { bubbles: true, cancelable: true })));
      await wait(200);
      assert.ok(doc().querySelector("main")!.textContent!.includes(s("learn.correct")));
    };
    await typeAndSend();

    offline = true;
    await visit();
    await play(language);
    assert.ok(field(), "a round kept ahead");
    assert.deepEqual(inPlay(), [["ab", "cd"], ["e"]], "the keyboard kept");
    await typeAndSend();

    // It changed meanwhile: back online, without a reload.
    records[current]!.keyboards = [{ rows: ["new cd"] }];
    await play(language);
    offline = false;
    await page.act(async () => void dom.window.dispatchEvent(new dom.window.Event("online")));
    await wait();
    assert.deepEqual(inPlay(), [["new", "cd"]]);
    assert.deepEqual(stored(), ["new cd"]);

    // The record cannot be read: the one kept stays. The language has none any more: it goes.
    const record = records[current]!;
    delete records[current];
    await visit();
    await play(language);
    assert.deepEqual(inPlay(), [["new", "cd"]]);
    records[current] = record;
    delete record.keyboards;
    await visit();
    await play(language);
    assert.deepEqual([inPlay(), stored()], [[], undefined]);
  });
}

test("a visitor is asked to connect; removing the last keyboard takes them off the record, and off the device", async () => {
  session(NOBODY);
  await play("en");
  assert.deepEqual(stored(), ["ab cd", "e"]);
  await open(`/dictionary/language/${tag}`, "en");
  await press(say("en", "keyboards.card"));
  assert.ok(doc().body.textContent!.includes(say("en", "auth.reasonKeyboards")));
  assert.equal(doc().querySelector("textarea"), null);

  session(CONNECTED);
  await edit("en");
  await press(say("en", "keyboards.removeLabel", { n: 1 }));
  assert.equal(doc().activeElement, button(say("en", "keyboards.add")));
  assert.ok(box()!.textContent!.includes(say("en", "keyboards.none")));
  await press(say("en", "grammar.publish"));
  await wait();
  assert.ok(!("keyboards" in puts[0]!.record));
  assert.equal(stored(), undefined);
});

test("the keyboards of ten languages are kept, and a storage in another shape does no harm", async () => {
  dom.window.localStorage.setItem("leksis.keyboards.v1", JSON.stringify({ ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`x${i}`, ["a"]])), [tag]: 3 }));
  await play("en");
  assert.deepEqual(inPlay(), [["ab", "cd"], ["e"]]);
  const kept = Object.keys(JSON.parse(dom.window.localStorage.getItem("leksis.keyboards.v1")!) as object);
  assert.deepEqual([kept.length, kept[0], kept.at(-1)], [10, "x1", tag]);
});
