// Draws the logo as a PNG. Few shapes and one light: no image library is needed. The light is in light.ts.

import { promisify } from "node:util";
import { deflate } from "node:zlib";
import { logoColours } from "@leksis/types";
import { COLOURS, inLetters, inLogo, recipeAt } from "./light";

/** Each pixel is looked at in this many places across and down. */
const FINE = 4;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  let crc = ~0;
  for (const byte of body) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  length.writeUInt32BE(data.length);
  check.writeUInt32BE(~crc >>> 0);
  return Buffer.concat([length, body, check]);
}

/** For each pixel, how much of it is the logo, then how much of each colour there is in that. */
const PARTS = COLOURS + 1;
function look(size: number, share: number): Float32Array {
  const scale = 100 / (size * share);
  const edge = (size * (1 - share)) / 2;
  const parts = new Float32Array(size * size * PARTS);
  const recipe = new Float64Array(COLOURS);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const x = (i: number): number => (px + ((i % FINE) + 0.5) / FINE - edge) * scale;
      const y = (i: number): number => (py + (Math.floor(i / FINE) + 0.5) / FINE - edge) * scale;
      const what = (i: number): number => (!inLogo(x(i), y(i)) ? 0 : inLetters(x(i), y(i)) ? 2 : 1);
      // Its four corners say the same nearly everywhere: only an edge, or a small icon, needs all the places.
      const first = what(0);
      const plain = what(FINE - 1) === first && what(FINE * (FINE - 1)) === first && what(FINE * FINE - 1) === first;
      if (plain && !first) continue;
      recipe.fill(0);
      let seen = 0;
      if (plain && scale < 0.6) {
        recipeAt((px + 0.5 - edge) * scale, (py + 0.5 - edge) * scale, first === 2, recipe);
        seen = 1;
      } else {
        for (let i = 0; i < FINE * FINE; i++) {
          const here = plain ? first : what(i);
          if (!here) continue;
          recipeAt(x(i), y(i), here === 2, recipe);
          seen++;
        }
      }
      const at = (py * size + px) * PARTS;
      parts[at] = plain ? 1 : seen / (FINE * FINE);
      if (seen) for (let k = 0; k < COLOURS; k++) parts[at + 1 + k] = recipe[k]! / seen;
    }
  }
  return parts;
}
/** Nearly all the work, and the same whatever the colours: done once for each file. */
const looked = new Map<string, Float32Array>();
function shapeOf(size: number, share: number): Float32Array {
  const key = `${size}/${share}`;
  const shape = looked.get(key) ?? look(size, share);
  looked.set(key, shape);
  return shape;
}

const compress = promisify(deflate);

/** `ground`: on white, the logo that share of the width. Without it, nothing is behind the logo. */
export async function logoPng(size: number, main?: number, ground?: number): Promise<Buffer> {
  // Red, green and blue of each colour, one after the other.
  const colours = Float64Array.from([...logoColours(main), "#ffffff"].flatMap((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))));
  const share = ground ?? 1;
  const shape = shapeOf(size, share);
  const line = 1 + size * 4;
  const pixels = Buffer.alloc(line * size);
  for (let py = 0; py < size; py++) {
    const row = py * line;
    // Each line is written as its difference with the one above: far smaller once compressed.
    pixels[row] = 2;
    for (let px = 0; px < size; px++) {
      const from = (py * size + px) * PARTS;
      const cover = shape[from]!;
      const at = row + 1 + px * 4;
      if (!cover) {
        if (ground) pixels.fill(255, at, at + 4);
        continue;
      }
      for (let k = 0; k < 3; k++) {
        let logo = 0;
        for (let i = 0; i < COLOURS; i++) logo += shape[from + 1 + i]! * colours[i * 3 + k]!;
        pixels[at + k] = Math.round(ground ? logo * cover + 255 * (1 - cover) : logo);
      }
      pixels[at + 3] = ground ? 255 : Math.round(255 * cover);
    }
  }
  for (let py = size - 1; py > 0; py--) for (let i = 1; i < line; i++) pixels[py * line + i] = (pixels[py * line + i]! - pixels[(py - 1) * line + i]!) & 255;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  // Away from the thread that answers everybody.
  const data = await compress(pixels, { level: 6 });
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", data), chunk("IEND", Buffer.alloc(0))]);
}
