/*
 * Where the radar's language names go, so that none is ever cut off or covers another.
 *
 * The chart is drawn at its real size in pixels, so a name keeps its reading size on a phone. The
 * names decide the radius: it shrinks until each one fits beside its ray, on two lines and then
 * three. Below the smallest radius a word is broken rather than cut. Names that would overlap
 * move away from the middle, and the chart grows taller to hold them.
 */

export const LINE_HEIGHT = 15;
const PAD = 4;
const GAP = 14;
const MAX_RADIUS = 160;
const GOOD_RADIUS = 96;
const MIN_RADIUS = 56;

export interface RadarLabel {
  lines: string[];
  x: number;
  /** Middle of the first line. */
  y: number;
  anchor: "start" | "middle" | "end";
  /** Moved off its ray's end to avoid another name: worth a leader line. */
  moved: boolean;
}

export interface RadarLayout {
  radius: number;
  /** The centre is at (width / 2, 0); the drawing spans `top` to `top + height`. */
  top: number;
  height: number;
  labels: RadarLabel[];
}

type Measure = (text: string) => number;

function graphemes(text: string): string[] {
  return typeof Intl.Segmenter === "function"
    ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment)
    : [...text];
}

/** Lines no wider than `width`, cut at spaces. Null if a word is too wide and `breakWords` is off. */
function wrap(text: string, width: number, measure: Measure, breakWords: boolean): string[] | null {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) {
      line = joined;
      continue;
    }
    if (line) lines.push(line);
    line = word;
    if (measure(word) <= width) continue;
    if (!breakWords) return null;
    line = "";
    for (const g of graphemes(word)) {
      if (line && measure(line + g) > width) {
        lines.push(line);
        line = "";
      }
      line += g;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function radarAngle(i: number, count: number): number {
  return -Math.PI / 2 + (2 * Math.PI * i) / count;
}

export function layoutRadar(names: string[], width: number, measure: Measure): RadarLayout {
  const half = width / 2;
  const cos = names.map((_, i) => Math.cos(radarAngle(i, names.length)));
  const sin = names.map((_, i) => Math.sin(radarAngle(i, names.length)));
  const centred = (i: number) => Math.abs(cos[i]!) < 0.05;
  const room = (i: number, r: number) => (centred(i) ? width - 2 * PAD : half - PAD - (r + GAP) * Math.abs(cos[i]!));

  const attempt = (r: number, maxLines: number): string[][] | null => {
    const all: string[][] = [];
    for (let i = 0; i < names.length; i++) {
      const lines = wrap(names[i]!, room(i, r), measure, false);
      if (lines === null || lines.length > maxLines) return null;
      all.push(lines);
    }
    return all;
  };

  const widest = Math.max(MIN_RADIUS, Math.min(MAX_RADIUS, half - PAD - GAP));
  let radius = widest;
  let lines: string[][] | null = null;
  for (const [floor, maxLines] of [[GOOD_RADIUS, 2], [MIN_RADIUS, 3]] as const) {
    for (radius = widest; radius >= floor; radius -= 2) {
      lines = attempt(radius, maxLines);
      if (lines) break;
    }
    if (lines) break;
  }
  if (!lines) {
    radius = MIN_RADIUS;
    lines = names.map((n, i) => wrap(n, room(i, radius), measure, true) ?? [n]);
  }

  // From the middle outwards, so that a name only ever moves away from the chart.
  const placed: { left: number; right: number; top: number; bottom: number }[] = [];
  const labels: RadarLabel[] = new Array<RadarLabel>(names.length);
  const order = names.map((_, i) => i).sort((a, b) => Math.abs(sin[a]!) - Math.abs(sin[b]!) || a - b);
  for (const i of order) {
    const own = lines[i]!;
    const w = Math.max(0, ...own.map(measure));
    const h = own.length * LINE_HEIGHT;
    const x = centred(i) ? half : half + (radius + GAP) * cos[i]!;
    const left = centred(i) ? x - w / 2 : cos[i]! > 0 ? x : x - w;
    // Centred on the ray's end at the sides, wholly above or below it at the top and bottom.
    const natural = (radius + GAP) * sin[i]! + (h / 2) * (sin[i]! - 1);
    const up = sin[i]! < -1e-9;
    let top = natural;
    for (let clash = true; clash; ) {
      clash = false;
      for (const b of placed) {
        if (left < b.right + 4 && left + w > b.left - 4 && top < b.bottom - 0.01 && top + h > b.top + 0.01) {
          top = up ? b.top - h : b.bottom;
          clash = true;
        }
      }
    }
    placed.push({ left, right: left + w, top, bottom: top + h });
    labels[i] = {
      lines: own,
      x,
      y: top + LINE_HEIGHT / 2,
      anchor: centred(i) ? "middle" : cos[i]! > 0 ? "start" : "end",
      moved: Math.abs(top - natural) > LINE_HEIGHT / 2,
    };
  }

  const top = Math.min(-radius, ...placed.map((b) => b.top)) - PAD;
  const bottom = Math.max(radius, ...placed.map((b) => b.bottom)) + PAD;
  return { radius, top, height: bottom - top, labels };
}
