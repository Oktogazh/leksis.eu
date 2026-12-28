// The colours of Daylight (ADR-0051): a main colour, and the colour of its light. Both are hues, in degrees of OKLCH;
// the rest is worked out. Each colour of daylight.css keeps its luminance while its hue turns, so every contrast stays
// what it was.

import { chromaOf, SKY, turnHue, type LookColours } from "@leksis/types";

/** Sky is daylight.css itself. */
export const MIXES = [
  { name: "sky", ...SKY },
  { name: "lagoon", main: 195, light: 165 },
  { name: "meadow", main: 148, light: 105 },
  { name: "dawn", main: 285, light: 60 },
  { name: "heather", main: 325, light: 280 },
] as const;
export const EVERY_HUE = [0, 360] as const;
export const sameColours = (a: LookColours, b: LookColours): boolean => a.main === b.main && a.light === b.light;

/** Painted by the light alone. */
export const LIGHT = ["--page", "--bar", "--side", "--line", "--card", "--card-edge", "--track", "--track-edge", "--pill", "--pill-edge", "--plain", "--plain-edge"];
/** These go from the light to the main colour. */
export const BOTH = ["--row", "--on", "--word"];
export const MAIN = ["--main", "--main-hover", "--blue-text", "--card-shadow", "--go", "--go-edge", "--go-shadow", "--row-ink", "--on-edge", "--on-shadow", "--plain-shadow", "--word-ring", "--word-shadow", "--word-ink"];
const HEX = /#[0-9a-f]{6}([0-9a-f]{2})?/gi;

/** What Daylight is painted with in this mix, from `base`, its colours in daylight.css. */
export function mixed(base: (name: string) => string, { main, light }: LookColours): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of LIGHT) out[n] = base(n).replace(HEX, (x) => turnHue(x, light));
  for (const n of MAIN) out[n] = base(n).replace(HEX, (x) => turnHue(x, main));
  for (const n of BOTH) {
    const all = base(n).match(HEX) ?? [];
    // On white the light is the paler end; on black it is the darker one.
    const quiet = [...all].sort((a, b) => chromaOf(a) - chromaOf(b))[0];
    out[n] = base(n).replace(HEX, (x) => turnHue(x, x === quiet ? light : main));
  }
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(" ");
  out["--color-primary"] = out["--color-ring"] = channels(out["--main"]!.trim());
  out["--color-primary-hover"] = channels(out["--main-hover"]!.trim());
  return out;
}

/** The hues of a slider, drawn on it. */
export const hues = (hex: string, [from, to]: readonly [number, number]) =>
  `linear-gradient(90deg, ${Array.from({ length: 19 }, (_, i) => turnHue(hex, from + ((to - from) * i) / 18)).join(", ")})`;
