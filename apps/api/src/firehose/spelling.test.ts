// What a language's record says of its letters (ADR-0037): checked before it is indexed, then followed by the gaps.
// The database part: SPELLING_TEST_DB=leksis_spelling_test, a database that does not exist.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Database } from "arangojs";
import { checkGap, declareSpelling, isValidSpelling, letterProblem, SPELLING_LIMITS as L, spellingOf } from "@leksis/types";

test("a well-formed spelling passes, another refuses the record", () => {
  for (const good of [{}, { letters: [] }, { letters: ["ch", "c'h"], capitalNouns: false }, { letters: ["o‘", "'y", "க்ஷ்ச"] }, { letters: ["dz"], later: 1 }]) assert.ok(isValidSpelling(good), JSON.stringify(good));
  for (const bad of [null, [], "ch", { letters: "ch" }, { letters: [1] }, { letters: ["c"] }, { letters: ["é"] }, { letters: [""] }, { letters: ["c h"] }, { letters: ["c-h"] }, { letters: ["''"] }, { letters: ["c1"] }, { letters: ["c'h", "c’h"] }, { letters: ["ch", "Ch"] }, { letters: ["a".repeat(9)] }, { capitalNouns: "yes" }])
    assert.ok(!isValidSpelling(bad), JSON.stringify(bad));
  const many = Array.from({ length: L.letters + 1 }, (_, i) => `x${String.fromCharCode(0x4e00 + i)}`);
  assert.ok(isValidSpelling({ letters: many.slice(1) }) && !isValidSpelling({ letters: many }));
  assert.deepEqual(["c", "c.h", "abcdefghi", "c'h"].map(letterProblem), ["single", "sign", "long", null]);
});

test("the lexicon says the same limits", () => {
  const { defs } = JSON.parse(readFileSync(new URL("../../../../lexicons/eu.leksis.language.json", import.meta.url), "utf-8"));
  const { letters } = defs.spelling.properties;
  assert.deepEqual([letters.maxLength, letters.items.maxGraphemes, letters.items.maxLength], [L.letters, L.characters, L.bytes]);
});

test("a record's spelling comes before the list in the code, a variety's before its language's", () => {
  const cut = (language: string, start: number, end: number) => checkGap("ur c’hoar", language, start, end).ok;
  assert.ok(cut("br", 3, 6) && !cut("br", 3, 4));
  declareSpelling("br", {});
  assert.ok(!cut("br", 3, 6) && !cut("br-gw", 3, 6), "nothing said: the apostrophe cuts");
  declareSpelling("BR-GW", { letters: ["C’h"] });
  assert.ok(cut("br-gw", 3, 6) && !cut("br", 3, 6));
  declareSpelling("br-gw", null);
  declareSpelling("br", null);
  assert.ok(cut("br", 3, 6), "taken back, the list is followed again");
  assert.deepEqual(spellingOf("constructor"), {});
});

test("indexed, followed, replaced, taken back, and read again at start", { skip: !process.env.SPELLING_TEST_DB }, async (t) => {
  const name = process.env.SPELLING_TEST_DB!;
  assert.match(name, /test/);
  process.env.ARANGO_DB = name;
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  const { db } = await import("../db");
  t.after(() => system.dropDatabase(name).then(() => (system.close(), db.close())));
  const { ingestLanguage, ingestLanguageDelete } = await import("./ingest-language");
  const { loadSpellings } = await import("../languages-spelling");
  await loadSpellings(db);
  for (const c of ["languages", "localLanguages", "labels"]) await db.createCollection(c);

  const uri = (who: string) => `at://did:plc:${who}/eu.leksis.language/qtr`;
  const write = (who: string, cid: string, spelling?: unknown) =>
    ingestLanguage(`did:plc:${who}`, uri(who), cid, { tag: "qtr", translations: [{ languageID: "qtr", translation: "t" }], createdAt: "2026-12-25T00:00:00Z", ...(spelling !== undefined && { spelling }) });
  const letters = () => spellingOf("qtr").letters;

  assert.equal(await write("a", "1", { letters: ["ch"] }), "indexed");
  assert.deepEqual(letters(), ["ch"]);
  assert.equal(await write("b", "2", { letters: ["c"] }), "skipped-invalid");
  assert.deepEqual(letters(), ["ch"], "a refused record changes nothing");
  assert.equal(await write("b", "3", { letters: ["dz"] }), "indexed");
  assert.deepEqual(letters(), ["dz"]);

  declareSpelling("qtr", null);
  await loadSpellings(db);
  assert.deepEqual(letters(), ["dz"], "as after a restart: the current version's");

  await ingestLanguageDelete(uri("b"));
  assert.deepEqual(letters(), ["ch"], "the version before is back");
  assert.equal(await write("b", "4"), "indexed");
  assert.equal(letters(), undefined, "a version that says nothing");
  await ingestLanguageDelete(uri("b"));
  await ingestLanguageDelete(uri("a"));
  assert.equal(letters(), undefined);
});
