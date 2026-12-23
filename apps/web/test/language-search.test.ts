// Finding a language by its name in any language, or its code (src/lib/language-search.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem: () => undefined } });
Object.defineProperty(globalThis, "navigator", { value: { languages: ["fr-FR", "en"] }, configurable: true });
const { default: i18n } = await import("i18next");
await i18n.init({ lng: "fr" });
const { findLanguages, textDirection } = await import("../src/lib/language-search");

const CORPUS = ["en", "fr", "ar", "ar-latn", "cy", "eu"];
const first = async (q: string) => (await findLanguages(q, CORPUS))[0]?.tag;

test("by its name in itself, in the reader's language, in another one, or by its code", async () => {
  for (const q of ["Brezhoneg", "breton", "BRETON", "bretón", "Bretonisch", "llydaweg", "br"]) assert.equal(await first(q), "br", q);
  assert.equal(await first("gallois"), "cy");
  assert.equal(await first("العربية"), "ar");
  assert.equal(await first("pays basque"), undefined);
});

test("the languages Chrome has no name for are found as well", async () => {
  const { DisplayNames } = Intl;
  // Node knows them all: made to know as little as a browser.
  Object.defineProperty(Intl, "DisplayNames", { configurable: true, value: class { static supportedLocalesOf = () => ["fr"]; of = () => undefined; } });
  try {
    for (const q of ["cornique", "Cornish", "Kernewek", "korniska", "kornisch"]) assert.equal(await first(q), q === "korniska" ? undefined : "kw", q);
  } finally {
    Object.defineProperty(Intl, "DisplayNames", { configurable: true, value: DisplayNames });
  }
});

test("a language only we name is found in French and in English", async () => {
  for (const q of ["arabe mésopotamien", "Mesopotamian"]) assert.equal((await findLanguages(q, [...CORPUS, "acm"]))[0]?.tag, "acm", q);
});

test("a code without a name can be added; a word that is no code finds nothing", async () => {
  assert.deepEqual(await findLanguages("zzg", CORPUS), [{ tag: "zzg", match: null }]);
  assert.deepEqual(await findLanguages("nosuchlanguage", CORPUS), []);
  assert.deepEqual(await findLanguages("  ", CORPUS), []);
});

test("the way a language is written", () => {
  assert.deepEqual(["br", "ar", "he", "ckb", "ar-latn", "ks", "zzz"].map(textDirection), ["ltr", "rtl", "rtl", "rtl", "ltr", "rtl", "ltr"]);
});
