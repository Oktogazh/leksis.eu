// The light on the logo. Its two parts, the shape and the letters, are blown up like cushions, and lit from the top left.
// What comes out has no colour yet: how much of each of the logo's colours there is at a point, the same whatever they are.

import { LOGO_CORNERS, LOGO_LETTERS } from "@leksis/types";

/** Those of `logoColours`, in its order, then white. */
export const COLOURS = 6;
const [TOP, BOTTOM, LIT, DARK, SHADE, WHITE] = [0, 1, 2, 3, 4, 5] as const;

// Asked millions of times for one icon: nothing is made on the way.
const [ROUND, SHARP] = LOGO_CORNERS;
export function inLogo(x: number, y: number): boolean {
  if (x < 0 || y < 0 || x > 100 || y > 100) return false;
  // Top left and bottom right are round, the two others nearly sharp: how far the point is from the centre of its corner's circle.
  const r = x < 50 === y < 50 ? ROUND : SHARP;
  const dx = x < 50 ? r - x : x - (100 - r);
  const dy = y < 50 ? r - y : y - (100 - r);
  return dx <= 0 || dy <= 0 || dx * dx + dy * dy <= r * r;
}
export function inLetters(x: number, y: number): boolean {
  for (const part of LOGO_LETTERS) if (x >= part[0] && x < part[0] + part[2] && y >= part[1] && y < part[1] + part[3]) return true;
  return false;
}

/** The light is worked out on a square of this many places a side, whatever the size of the icon. */
const N = 256;
type Inside = (x: number, y: number) => boolean;
const clamp = (n: number, max = 1): number => Math.min(max, Math.max(0, n));

/** A skin held at the edge of the shape and blown up (laplacian = -1). A coarse one first: the fine one then settles in few passes. */
function skin(inside: Inside, n: number): Float64Array {
  const u = new Float64Array(n * n);
  const cells: number[] = [];
  const coarse = n > 32 ? skin(inside, n / 2) : null;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (!inside(((x + 0.5) * 100) / n, ((y + 0.5) * 100) / n)) continue;
      cells.push(y * n + x);
      if (coarse) u[y * n + x] = coarse[(y >> 1) * (n / 2) + (x >> 1)]!;
    }
  }
  const push = (100 / n) ** 2;
  for (let pass = 0; pass < (coarse ? 24 : 200); pass++) {
    for (const i of cells) {
      const x = i % n;
      const around = (x > 0 ? u[i - 1]! : 0) + (x < n - 1 ? u[i + 1]! : 0) + (i >= n ? u[i - n]! : 0) + (i < n * (n - 1) ? u[i + n]! : 0);
      u[i] = u[i]! + 1.6 * ((around + push) / 4 - u[i]!);
    }
  }
  return u;
}

/** `soft`: in hundredths of the logo, like all that is measured here. */
function blur(from: Float64Array, soft: number): Float64Array {
  const sigma = (soft * N) / 100;
  const reach = Math.ceil(sigma * 3);
  const weights = Array.from({ length: 2 * reach + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
  const sum = weights.reduce((a, b) => a + b);
  const across = (source: Float64Array, step: number, line: number): Float64Array => {
    const out = new Float64Array(N * N);
    const row = new Float64Array(N + 2 * reach);
    for (let a = 0; a < N; a++) {
      for (let b = 0; b < row.length; b++) row[b] = source[a * line + clamp(b - reach, N - 1) * step]!;
      for (let b = 0; b < N; b++) {
        let total = 0;
        for (let i = 0; i < weights.length; i++) total += row[b + i]! * weights[i]!;
        out[a * line + b * step] = total / sum;
      }
    }
    return out;
  };
  return across(across(from, 1, N), N, 1);
}

const unit = (v: readonly [number, number, number]): [number, number, number] => {
  const length = Math.hypot(...v);
  return [v[0] / length, v[1] / length, v[2] / length];
};
/** Where the light comes from. `LIGHT[2]` is what a flat place gets of it. */
const LIGHT = unit([-0.45, -0.8, 1.1]);
const GLINT = unit([LIGHT[0], LIGHT[1], LIGHT[2] + 1]);

/** How a cushion faces the light at each place: `light`, `glint`, and how much its lower edge turns away. */
function lit(inside: Inside, soft: number, steep: number): { light: Float64Array; glint: Float64Array; under: Float64Array } {
  const height = blur(skin(inside, N).map(Math.sqrt), soft);
  const [light, glint, under] = [new Float64Array(N * N), new Float64Array(N * N), new Float64Array(N * N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const slope = (a: number, b: number, places: number): number => ((height[b]! - height[a]!) / places) * (N / 100) * steep;
      const [x0, x1, y0, y1] = [Math.max(0, x - 1), Math.min(N - 1, x + 1), Math.max(0, y - 1), Math.min(N - 1, y + 1)];
      const [nx, ny, nz] = unit([-slope(y * N + x0, y * N + x1, x1 - x0), -slope(y0 * N + x, y1 * N + x, y1 - y0), 1]);
      const i = y * N + x;
      light[i] = clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]);
      glint[i] = clamp(nx * GLINT[0] + ny * GLINT[1] + nz * GLINT[2]) ** 70;
      under[i] = clamp(ny) ** 2 * (1 - nz);
    }
  }
  return { light, glint, under };
}

/** How much, at each place, is lit, dark, glinting and lit from below on the shape, in the shadow of the letters, and shaded on them. */
type Maps = Record<"lit" | "dark" | "glint" | "under" | "shadow" | "shade", Float64Array>;
let worked: Maps | null = null;
function maps(): Maps {
  if (worked) return worked;
  const shape = lit(inLogo, 0.4, 0.55);
  const letters = lit(inLetters, 0.3, 0.95);
  const cast = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) if (inLetters((((i % N) + 0.5) * 100) / N - 1.2, ((Math.floor(i / N) + 0.5) * 100) / N - 2.4)) cast[i] = 1;
  worked = {
    lit: shape.light.map((l) => clamp((l - LIGHT[2]) * 1.5)),
    dark: shape.light.map((l) => clamp((LIGHT[2] - l) * 1.25)),
    glint: shape.glint.map((g) => g * 0.34),
    under: shape.under.map((r) => clamp(r * 1.1, 0.55)),
    shadow: blur(cast, 1.6).map((s) => s * 0.6),
    shade: letters.light.map((l) => clamp((LIGHT[2] - 0.04 - l) * 1.15, 0.85)),
  };
  return worked;
}

/** Adds to `into` how much of each colour there is at a point of the logo. The parts of one point make 1. */
export function recipeAt(x: number, y: number, letter: boolean, into: Float64Array): void {
  const all = maps();
  const fx = clamp((x * N) / 100 - 0.5, N - 1);
  const fy = clamp((y * N) / 100 - 0.5, N - 1);
  const x0 = Math.min(N - 2, Math.floor(fx));
  const y0 = Math.min(N - 2, Math.floor(fy));
  const dx = fx - x0;
  const dy = fy - y0;
  const i = y0 * N + x0;
  const read = (map: Float64Array): number => (map[i]! * (1 - dx) + map[i + 1]! * dx) * (1 - dy) + (map[i + N]! * (1 - dx) + map[i + N + 1]! * dx) * dy;
  if (letter) {
    const shade = read(all.shade);
    into[WHITE]! += 1 - shade;
    into[SHADE]! += shade * 0.55;
    into[LIT]! += shade * 0.45;
    return;
  }
  // One coat over the other, the last one first: each leaves to those under it what it does not cover.
  let left = 1;
  const coat = (colour: number, much: number): void => {
    into[colour]! += left * much;
    left *= 1 - much;
  };
  coat(DARK, read(all.shadow));
  coat(TOP, read(all.under));
  coat(WHITE, read(all.glint));
  coat(DARK, read(all.dark));
  coat(LIT, read(all.lit));
  coat(BOTTOM, clamp(y / 100));
  coat(TOP, 1);
}
