import { test } from "node:test";
import assert from "node:assert/strict";
import { hintLanguages, type HintSources } from "../src/lib/hint-language";

const from = (over: Partial<HintSources>) => hintLanguages({ study: "br", chosen: null, shown: "fr", known: ["cy"], browser: ["en-US", "pt-BR"], ...over });

test("the interface's language, then those the person knows, then the browser's", () => {
  assert.deepEqual(from({}), ["fr", "cy", "en-us", "en", "pt-br", "pt"]);
});

test("a choice made by hand comes first, also in a course; no hint stays no hint", () => {
  assert.equal(from({ chosen: "uk" })[0], "uk");
  assert.deepEqual(from({ chosen: "uk", lessons: "en" }).slice(0, 3), ["uk", "en", "fr"]);
  assert.deepEqual(from({ chosen: "", lessons: "en" }), []);
});

test("in a course, the language of its lessons comes first", () => {
  assert.deepEqual(from({ lessons: "en" }).slice(0, 2), ["en", "fr"]);
});

test("never the language studied, nor a tag that is not one", () => {
  assert.deepEqual(from({ study: "fr", chosen: "fr", known: ["", "not a tag"] }), ["en-us", "en", "pt-br", "pt"]);
});
