// The colours of Daylight (src/theme): whatever hue is chosen, what is readable in Sky stays readable.
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { logoColours, luminanceOf, MAIN_HUES, turnHue } from "@leksis/types";
import { BOTH, LIGHT, MAIN, MIXES } from "../src/theme/colours";

const css = readFileSync(new URL("../src/theme/daylight.css", import.meta.url), "utf-8");
/** The variables of daylight.css, light then dark. */
const [light, dark] = [...css.matchAll(/\{([^{}]*--page:[^{}]*--word-ink:[^{}]*)\}/g)].map((m) => Object.fromEntries([...m[1]!.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1]!, x[2]!])));
const hexes = (value: string) => value.match(/#[0-9a-f]{6}/gi) ?? [];
const contrast = (a: string, b: string) => {
  const [x, y] = [luminanceOf(a), luminanceOf(b)].sort((m, n) => n - m) as [number, number];
  return (x + 0.05) / (y + 0.05);
};

test("every colour of a mix is one of daylight.css, painted once", () => {
  assert.equal(new Set([...LIGHT, ...BOTH, ...MAIN]).size, LIGHT.length + BOTH.length + MAIN.length);
  for (const n of [...LIGHT, ...BOTH, ...MAIN]) assert.ok(light![n], n);
  for (const { main } of MIXES) assert.ok(main >= MAIN_HUES[0] && main <= MAIN_HUES[1]);
});

test("a colour keeps its luminance in every hue", () => {
  const all = new Set([light!, dark!].flatMap((v) => Object.values(v).flatMap(hexes)));
  assert.ok(all.size > 40);
  for (const hex of [...all, ...logoColours()]) for (let hue = 0; hue <= 360; hue += 15) {
    const off = contrast(hex, turnHue(hex, hue));
    assert.ok(off < 1.012, `${hex} at ${hue}: ${off}`);
  }
});

test("a shadow never takes the place of the ring of the keyboard focus", () => {
  // Both are a `box-shadow`, and the rules of the look win over Tailwind's.
  const rules = [...css.matchAll(/([^{};]+)\{([^{}]*box-shadow:[^{}]*)\}/g)].filter(([, selector]) => /button|, a\)|aria-pressed|aria-current\]\)/.test(selector!) && !/::|\.mini/.test(selector!));
  assert.equal(rules.length, 4, rules.map((r) => r[1]!.trim()).join("\n"));
  for (const [, selector, body] of rules) assert.match(body!, /box-shadow: var\(--tw-ring-offset-shadow, [^)]+\), var\(--tw-ring-shadow, [^)]+\), /, selector);
});

test("texts are readable on their grounds", () => {
  for (const [name, v] of [["light", light!], ["dark", { ...light!, ...dark! }]] as const) {
    for (const [ink, ground] of [["--go-ink", "--go"], ["--thumb-ink", "--go"], ["--row-ink", "--row"], ["--on-ink", "--on"], ["--word-ink", "--word"], ["--blue-text", "--card"]] as const) {
      for (const g of hexes(v[ground]!)) assert.ok(contrast(hexes(v[ink]!)[0]!, g) >= (ink === "--go-ink" || ink === "--thumb-ink" ? 3.7 : 4.5), `${name}: ${ink} on ${g} of ${ground}: ${contrast(hexes(v[ink]!)[0]!, g).toFixed(2)}`);
    }
  }
});
