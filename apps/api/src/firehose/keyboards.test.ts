// The keyboards of a language's record (`isValidKeyboards`, packages/types), checked before it is indexed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isValidKeyboards, KEYBOARD_LIMITS as L } from "@leksis/types";

test("well-formed keyboards pass, others refuse the record", () => {
  assert.ok(isValidKeyboards([{ name: "தமிழ்", rows: ["அ ஆ", "ா ்"] }, { rows: ["c'h ch"] }]));
  for (const bad of [{}, [null], [{}], [{ rows: [] }], [{ rows: ["a  b"] }], [{ rows: [" a"] }], [{ rows: ["a a"] }], [{ rows: [["a"]] }], [{ name: 1, rows: ["a"] }], Array(L.keyboards + 1).fill({ rows: ["a"] })])
    assert.ok(!isValidKeyboards(bad), JSON.stringify(bad));
});

test("the lexicon says the same limits", () => {
  const { defs } = JSON.parse(readFileSync(new URL("../../../../lexicons/eu.leksis.language.json", import.meta.url), "utf-8"));
  assert.deepEqual([defs.main.record.properties.keyboards.maxLength, defs.keyboard.properties.rows.maxLength], [L.keyboards, L.rows]);
  const { name, rows } = defs.keyboard.properties;
  assert.deepEqual([name.maxGraphemes, name.maxLength, rows.items.maxGraphemes, rows.items.maxLength], [L.nameCharacters, L.bytes, L.rowCharacters, L.bytes]);
});
