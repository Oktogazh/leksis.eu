// The names of languages the app shows (src/lib/language-names.ts): the same in every browser.
import { test } from "node:test";
import assert from "node:assert/strict";
import { namesAsInChrome } from "./chrome-names";
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem: () => undefined } });
Object.defineProperty(globalThis, "navigator", { value: { languages: ["fr"] }, configurable: true });
const { default: i18n } = await import("i18next");
await i18n.init({ lng: "en" });
const { languageName, loadLanguageNames, translatedName } = await import("../src/lib/language-names");
const { KNOWN_LANGUAGES } = await import("../src/lib/language-list");
const { FLORES_MAP } = await import("../../api/src/corpus/flores-codes").then((m) => ({ FLORES_MAP: Object.values(m).find((v) => typeof v === "object")! }));

const FLORES = [...new Set([...JSON.stringify(FLORES_MAP).matchAll(/"tag":"([^"]+)"/g)].map((m) => m[1]!))];

for (const locale of ["en", "fr", "br"]) {
  test(`${locale}: every language offered has a name, the same whatever the browser knows`, async () => {
    await i18n.changeLanguage(locale);
    await loadLanguageNames();
    assert.ok(FLORES.length > 200, String(FLORES.length));
    const tags = [...new Set([...KNOWN_LANGUAGES.keys(), ...FLORES])];
    const names = () => tags.map((tag) => [tag, languageName(tag), translatedName(tag)]);
    const here = names();
    assert.deepEqual(here.filter(([tag, itself, translated]) => !translated || itself === tag), []);
    const restore = namesAsInChrome();
    try {
      assert.equal(new Intl.DisplayNames(["fr"], { type: "language", fallback: "none" }).of("kw"), undefined, "Chrome's gaps");
      assert.deepEqual(names(), here);
    } finally {
      restore();
    }
  });
}

test("in itself where known, else in the interface's language, else in English, else its code", async () => {
  await i18n.changeLanguage("fr");
  await loadLanguageNames();
  assert.deepEqual(["br", "ace", "alt", "lld", "kbp", "zh-hant", "qtq"].map(languageName), ["Brezhoneg", "Aceh", "Altaï du Sud", "Ladin", "Kabiyè", "繁體中文", "qtq"]);
  assert.deepEqual(["br", "alt", "lld", "qtq"].map((t) => translatedName(t)), ["breton", "altaï du Sud", "Ladin", undefined]);
  assert.equal(translatedName("br", "fr-ca"), "breton");
  assert.equal(translatedName("br", "cy"), "Breton");
  // Tags no table names.
  assert.deepEqual(["br-latn", "PT-br", "ace-latn", "qtq-latn"].map(languageName), ["Brezhoneg (Latn)", "Português (BR)", "Aceh (Latn)", "qtq-latn"]);
});
