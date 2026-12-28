// The colours a person chooses for the app (ADR-0051): hues, whole degrees of OKLCH from 0 to 360.

/** The colours of Daylight: a main colour, and the colour of the light behind the page. */
export interface LookColours {
  main: number;
  light: number;
}
/** The blue of Leksis, before anybody chooses. */
export const SKY: LookColours = { main: 255, light: 255 };
/** Red, orange and yellow are not offered as a main colour: in an exercise they mean a mistake, or a second try. */
export const MAIN_HUES = [115, 335] as const;
/** What may come from an account or an older version: a main colour that is not offered becomes the nearest one. */
export const allowedColours = ({ main, light }: LookColours): LookColours => ({ main: Math.min(MAIN_HUES[1], Math.max(MAIN_HUES[0], main)), light });

type Rgb = [number, number, number];
const linear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const gamma = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);
const parse = (hex: string): Rgb => [1, 3, 5].map((i) => linear(parseInt(hex.slice(i, i + 2), 16) / 255)) as Rgb;
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const chroma = ([r, g, b]: Rgb) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return Math.hypot(1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s);
};
const rgb = (L: number, c: number, hue: number): Rgb => {
  const [a, b] = [c * Math.cos((hue * Math.PI) / 180), c * Math.sin((hue * Math.PI) / 180)];
  const [l, m, s] = [(L + 0.3963377774 * a + 0.2158037573 * b) ** 3, (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, (L - 0.0894841775 * a - 1.291485548 * b) ** 3];
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
};
const inside = (x: Rgb) => x.every((v) => v >= -0.0005 && v <= 1.0005);
/** The highest true, between 0 and `high`. */
const most = (high: number, ok: (x: number) => boolean) => {
  let low = 0;
  for (let i = 0; i < 22; i++) {
    const mid = (low + high) / 2;
    if (ok(mid)) low = mid;
    else high = mid;
  }
  return low;
};
/** The same luminance, and as much of the same strength as the screen can show, in another hue. */
export function turnHue(hex: string, hue: number): string {
  const from = parse(hex);
  const [y, c] = [luminance(from), chroma(from)];
  if (c < 0.002) return hex;
  const at = (k: number) => rgb(most(1, (L) => luminance(rgb(L, k, hue)) <= y), k, hue);
  const to = at(inside(at(c)) ? c : most(c, (k) => inside(at(k))));
  return "#" + to.map((v) => Math.round(255 * gamma(Math.min(1, Math.max(0, v)))).toString(16).padStart(2, "0")).join("") + hex.slice(7);
}
export const luminanceOf = (hex: string): number => luminance(parse(hex));
export const chromaOf = (hex: string): number => chroma(parse(hex));
