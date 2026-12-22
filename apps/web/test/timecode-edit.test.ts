import assert from "node:assert/strict";
import { test } from "node:test";
import { roundSecond, setTimecode } from "../src/lib/timecode-edit";

/** `«` and `»` mark the selection (`¦` a caret). */
function edit(marked: string, second = 12.3): string {
  const caret = marked.indexOf("¦");
  const start = caret >= 0 ? caret : marked.indexOf("«");
  const end = caret >= 0 ? caret : marked.indexOf("»") - 1;
  const text = marked.replace(/[«»¦]/g, "");
  const e = setTimecode(text, start, end, second);
  return typeof e === "string" ? e : text.slice(0, e.from) + e.insert + text.slice(e.to);
}

test("a selected phrase gets the moment, without the spaces around it", () => {
  assert.equal(edit("Say « demat »to all"), "Say  [demat](#12.3) to all");
  assert.equal(edit("«**Demat!**» x"), "[**Demat!**](#12.3) x");
  assert.equal(edit("| «demat» | hello |"), "| [demat](#12.3) | hello |");
});

test("a phrase that has one gets the new one", () => {
  for (const s of ["a [de¦mat](#4) b", "a [«demat»](#4) b", "a «[demat](#4)» b", "a [demat](#4¦) b"]) assert.equal(edit(s), "a [demat](#12.3) b");
  assert.equal(edit("[a](#1) [b¦b](#2.5) [c](#3)"), "[a](#1) [bb](#12.3) [c](#3)");
});

test("nothing is written where it would break the text", () => {
  assert.equal(edit("de¦mat"), "noSelection");
  assert.equal(edit("a« »b"), "noSelection");
  assert.equal(edit("[a](#1)¦ b"), "noSelection");
  assert.equal(edit("«one\ntwo»"), "severalLines");
  assert.equal(edit("| «a | b» |"), "severalLines");
  assert.equal(edit("[the bri¦dge](lesson:2)"), "otherLink");
  assert.equal(edit("«see [a](#1)»"), "otherLink");
  assert.equal(edit("«[a](#1) [b](#2)»"), "otherLink");
  assert.equal(edit("![«map»](https://e.org/a.png)"), "otherLink");
  assert.equal(edit("«a [b»"), "otherLink");
});

test("a moment is rounded to a tenth, never after the end", () => {
  assert.deepEqual([roundSecond(59.26, 100), roundSecond(2.39, 2.39), roundSecond(-1, 5), roundSecond(4, 5)], [59.3, 2.3, 0, 4]);
});
