// The interface in several languages (src/i18n): the French corpus through i18next, plural forms,
// and what a visit shows with the API up, down, or never seen before.
import { readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { interfaceTextProblem, neededIn, pluralForms, usableTexts, type InterfaceLanguage, type InterfaceResponse } from "@leksis/types";

const dir = new URL("../../api/corpora/leksis-interface/", import.meta.url);
interface Line { address: number; text: string; label?: string; tags?: string[] }
const lines = (file: string): Line[] => readFileSync(new URL(file, dir), "utf-8").trim().split("\n").map((l) => JSON.parse(l) as Line);
const english = lines("en.jsonl");
const labels = new Map(english.map((l) => [l.address, l.label!]));
const french = Object.fromEntries(lines("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));

const stored = new Map<string, string>();
let languages: string[] = [];
let api: Record<string, Record<string, string>> | null = null;
let corrected: Record<string, string> | undefined;
let offered: InterfaceLanguage[] = [];
const asked: string[] = [];
Object.defineProperty(globalThis, "localStorage", { value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) } });
Object.defineProperty(globalThis, "navigator", { value: { get languages() { return languages; } }, configurable: true });
Object.defineProperty(globalThis, "document", { value: { documentElement: { lang: "en" } } });
globalThis.fetch = (async (url: string) => {
  const tag = url.split("/").pop()!;
  asked.push(tag);
  if (!api) throw new TypeError("offline");
  const body: InterfaceResponse = { languages: offered, texts: api[tag] ?? {}, ...(corrected && { english: corrected }) };
  return new Response(JSON.stringify(body));
}) as typeof fetch;

const settle = () => new Promise((r) => setTimeout(r, 20));
let visits = 0;
/** The app opened anew, with what the browser kept. */
async function visit() {
  const { default: shared } = await import("i18next");
  if (visits) {
    await shared.changeLanguage("en");
    for (const tag of ["fr", "br", "cy"]) shared.removeResourceBundle(tag, "translation");
  }
  document.documentElement.lang = "en";
  asked.length = 0;
  const app = (await import(`../src/i18n/index.ts?visit=${++visits}`)) as typeof import("../src/i18n");
  app.startInterface();
  return app;
}
const EN = { tag: "en", completion: 100 };

beforeEach(() => {
  stored.clear();
  languages = ["fr-FR", "fr", "en"];
  api = { fr: french };
  corrected = undefined;
  offered = [EN, { tag: "fr", completion: 100 }];
});

test("a first visit in French waits for its texts, and shows them", async () => {
  const app = await visit();
  assert.equal(app.interfaceReady(), false);
  await settle();
  assert.equal(app.interfaceReady(), true);
  assert.equal(app.default.t("learn.next"), "Suivant");
  assert.equal(document.documentElement.lang, "fr");
  assert.deepEqual(asked, ["fr"]);
  assert.equal(stored.has("leksis.lang"), false, "the browser's language is not a choice");
});

test("the next visit is in French at once, offline too", async () => {
  await visit();
  await settle();
  api = null;
  const app = await visit();
  assert.equal(app.interfaceReady(), true);
  assert.equal(app.default.t("learn.next"), "Suivant");
});

test("a first visit with the API down shows English", async () => {
  api = null;
  const app = await visit();
  await settle();
  assert.equal(app.interfaceReady(), true);
  assert.equal(app.default.t("learn.next"), "Next");
});

test("an English browser waits for nothing, and learns what else there is", async () => {
  languages = ["en-GB", "fr"];
  const app = await visit();
  assert.equal(app.interfaceReady(), true);
  await settle();
  assert.equal(app.default.language, "en");
  assert.equal(app.knownInterfaceLanguages().length, 2);
});

test("a language without translation: the browser's next one, or English, which then waits no more", async () => {
  languages = ["br", "fr-CA", "en"];
  let app = await visit();
  await settle();
  assert.equal(app.default.language, "fr");
  stored.clear();
  languages = ["de"];
  app = await visit();
  await settle();
  assert.equal(app.default.language, "en");
  app = await visit();
  assert.equal(app.interfaceReady(), true);
});

test("a language barely begun is not chosen by itself, but can be chosen", async () => {
  api = { cy: { "learn.next": "Nesaf" } };
  offered = [EN, { tag: "cy", completion: 2 }];
  languages = ["cy"];
  const app = await visit();
  await settle();
  assert.equal(app.default.language, "en");
  assert.equal(await app.chooseInterfaceLanguage("cy"), true);
  assert.equal(app.default.t("learn.next"), "Nesaf");
  assert.equal(app.default.t("learn.check"), "Check");
});

test("the choice wins over the browser, and survives", async () => {
  let app = await visit();
  await settle();
  await app.chooseInterfaceLanguage("en");
  app = await visit();
  await settle();
  assert.equal(app.default.language, "en");
  api = null;
  assert.equal(await app.chooseInterfaceLanguage("fr"), true, "its texts were kept");
  assert.equal(await app.chooseInterfaceLanguage("de"), false);
  assert.equal(app.default.language, "fr");
});

test("the profile's language wins, unless the interface does not have it", async () => {
  const app = await visit();
  await settle();
  app.applyInterfaceLanguage("en");
  await settle();
  assert.equal(app.default.language, "en");
  app.applyInterfaceLanguage("br");
  await settle();
  assert.equal(app.default.language, "en");
  app.applyInterfaceLanguage("");
  assert.equal(stored.get("leksis.lang"), "en");
});

test("a corrected text shows during the visit after which it arrived", async () => {
  await visit();
  await settle();
  api = { fr: { ...french, "learn.next": "Continuer" } };
  const app = await visit();
  assert.equal(app.default.t("learn.next"), "Suivant");
  await settle();
  assert.equal(app.default.t("learn.next"), "Continuer");
});

test("French counts: 0 and 1 singular, 2 plural, a million with its own form", async () => {
  const app = await visit();
  await settle();
  const t = (count: number) => app.default.t("course.sentences", { count });
  assert.equal(t(0), "0 phrase");
  assert.equal(t(1), "1 phrase");
  assert.equal(t(2), "2 phrases");
  assert.equal(t(1250), "1\u202f250 phrases");
  assert.equal(t(1_000_000), "1\u202f000\u202f000 de phrases");
  await app.chooseInterfaceLanguage("en");
  assert.equal(t(0), "0 sentences");
  assert.equal(t(1), "1 sentence");
  assert.equal(t(1250), "1,250 sentences");
  assert.equal(app.default.t("grammar.l2SubcategoryCount", { count: 0 }), "nothing below");
});

test("a language with more forms than English has an address for each, and uses them", async () => {
  assert.deepEqual(pluralForms("br"), ["one", "two", "few", "many", "other"]);
  const minutes = english.filter((l) => l.label!.startsWith("course.sentences_"));
  assert.deepEqual(minutes.filter((l) => neededIn("br", l.tags)).map((l) => l.label!.split("_")[1]).sort(), ["few", "many", "one", "other", "two"]);
  assert.deepEqual(minutes.filter((l) => neededIn("en", l.tags)).map((l) => l.label!.split("_")[1]).sort(), ["one", "other"]);
  const forms = { one: "{{count}} frazenn", two: "div frazenn", few: "{{count}} frazenn (few)", other: "{{count}} frazenn (other)" };
  api = { br: Object.fromEntries(Object.entries(forms).map(([f, text]) => [`course.sentences_${f}`, text])) };
  offered = [EN, { tag: "br", completion: 100 }];
  languages = ["br"];
  const app = await visit();
  await settle();
  const t = (count: number) => app.default.t("course.sentences", { count });
  assert.equal(t(1), "1 frazenn");
  assert.equal(t(3), "3 frazenn (few)");
  assert.equal(t(5), "5 frazenn (other)");
  assert.match(t(1_000_000), /\(other\)$/, "a form not translated yet takes the general one, not English");
});

test("a text that lost or gained a placeholder is left out", () => {
  const source = { "a.x": "Hello {{name}}", "a.n_one": "1 day", "a.n_other": "{{count}} days" };
  assert.deepEqual(interfaceTextProblem(source, "a.x", "Bonjour", "fr"), { missing: ["{{name}}"], unknown: [] });
  assert.deepEqual(interfaceTextProblem(source, "a.x", "Bonjour {{nom}} {{name}}", "fr"), { missing: [], unknown: ["{{nom}}"] });
  assert.deepEqual(interfaceTextProblem(source, "a.n_one", "un jour", "fr"), { missing: ["{{count}}"], unknown: [] }, "French uses it for 0 too");
  assert.equal(interfaceTextProblem(source, "a.n_one", "un día", "es"), null);
  assert.deepEqual(usableTexts(source, { "a.x": "Bonjour", gone: "Perdu", "a.n_other": "{{count}} jours" }, "fr"), {
    "a.n_other": "{{count}} jours", "a.n_one": "{{count}} jours", "a.n_many": "{{count}} jours",
  });
});

test("the English people corrected shows, is kept, held to the code's marks, and goes when it is withdrawn", async () => {
  languages = ["en"];
  const source = Object.fromEntries(english.map((l) => [l.label!, l.text]));
  const counted = Object.keys(source).find((k) => k.endsWith("_other") && source[k]!.includes("{{count}}"))!;
  corrected = { "learn.next": "Onwards", [counted]: "no mark", "no.such.key": "x" };
  let app = await visit();
  await settle();
  assert.equal(app.default.t("learn.next"), "Onwards");
  assert.notEqual(app.default.getResource("en", "translation", counted), "no mark");
  assert.equal(app.english["learn.next"], source["learn.next"], "what translations are checked against is the code's");
  api = null;
  app = await visit();
  assert.equal(app.default.t("learn.next"), "Onwards", "offline");
  api = { fr: french };
  corrected = {};
  app = await visit();
  await settle();
  assert.equal(app.default.t("learn.next"), source["learn.next"]);
});
