import { test } from "node:test";
import assert from "node:assert/strict";
import { pageTitle } from "../src/lib/page-title";

test("a page's title goes from its name to Leksis, without gaps or repeats", () => {
  assert.equal(pageTitle(["Kentel 1", "Brezhoneg"]), "Kentel 1 · Brezhoneg · Leksis");
  assert.equal(pageTitle([null, " ", "Docs"]), "Docs · Leksis");
  assert.equal(pageTitle(["Docs", "Docs"]), "Docs · Leksis");
  assert.equal(pageTitle([]), "Leksis");
});
