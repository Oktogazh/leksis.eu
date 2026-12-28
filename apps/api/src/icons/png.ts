// Draws the logo as a PNG. Few shapes and one gradient: no image library is needed.

import { promisify } from "node:util";
import { deflate } from "node:zlib";
import { LOGO_CORNERS, LOGO_LETTERS, logoColours } from "@leksis/types";

/** Each pixel is looked at in this many places across and down. */
const FINE = 4;

const inLogo = (x: number, y: number): boolean => {
  if (x < 0 || y < 0 || x > 100 || y > 100) return false;
  const [round, sharp] = LOGO_CORNERS;
  // The corner the point is in, if any: how far it is from the centre of that corner's circle.
  for (const [r, dx, dy] of [[round, round - x, round - y], [sharp, x - (100 - sharp), sharp - y], [round, x - (100 - round), y - (100 - round)], [sharp, sharp - x, y - (100 - sharp)]] as const) {
    if (dx > 0 && dy > 0) return dx * dx + dy * dy <= r * r;
  }
  return true;
};
const inLetters = (x: number, y: number): boolean => LOGO_LETTERS.some(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h);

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

/** For each pixel, how many of the places looked at are in the logo, then how many in its letters. */
function look(size: number, share: number): Uint8Array {
  const scale = 100 / (size * share);
  const edge = (size * (1 - share)) / 2;
  const counts = new Uint8Array(size * size * 2);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const at = (i: number): number => {
        const x = (px + ((i % FINE) + 0.5) / FINE - edge) * scale;
        const y = (py + (Math.floor(i / FINE) + 0.5) / FINE - edge) * scale;
        return !inLogo(x, y) ? 0 : inLetters(x, y) ? 2 : 1;
      };
      // Its four corners say the same nearly everywhere: only an edge needs all the places.
      const first = at(0);
      const plain = at(FINE - 1) === first && at(FINE * (FINE - 1)) === first && at(FINE * FINE - 1) === first;
      let [seen, white] = [0, 0];
      for (let i = 0; i < FINE * FINE; i++) {
        const what = plain ? first : at(i);
        if (what) seen++;
        if (what === 2) white++;
      }
      counts.set([seen, white], (py * size + px) * 2);
    }
  }
  return counts;
}
/** Nearly all the work, and the same whatever the colours: done once for each file. */
const looked = new Map<string, Uint8Array>();
function shapeOf(size: number, share: number): Uint8Array {
  const key = `${size}/${share}`;
  const shape = looked.get(key) ?? look(size, share);
  looked.set(key, shape);
  return shape;
}

const compress = promisify(deflate);

/** `ground`: on white, the logo that share of the width. Without it, nothing is behind the logo. */
export async function logoPng(size: number, main?: number, ground?: number): Promise<Buffer> {
  const [top, bottom] = logoColours(main).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))) as [number[], number[]];
  const share = ground ?? 1;
  const shape = shapeOf(size, share);
  const line = 1 + size * 4;
  const pixels = Buffer.alloc(line * size);
  for (let py = 0; py < size; py++) {
    const row = py * line;
    // Each line is written as its difference with the one above: far smaller once compressed.
    pixels[row] = 2;
    const down = Math.min(1, Math.max(0, (py + 0.5 - (size * (1 - share)) / 2) / (size * share)));
    const colour = [0, 1, 2].map((k) => top[k]! + (bottom[k]! - top[k]!) * down);
    for (let px = 0; px < size; px++) {
      const [seen, white] = [shape[(py * size + px) * 2]!, shape[(py * size + px) * 2 + 1]!];
      const cover = seen / (FINE * FINE);
      const letters = seen ? white / seen : 0;
      const at = row + 1 + px * 4;
      for (let k = 0; k < 3; k++) {
        const logo = colour[k]! * (1 - letters) + 255 * letters;
        pixels[at + k] = Math.round(ground ? logo * cover + 255 * (1 - cover) : seen ? logo : 0);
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
  const data = await compress(pixels, { level: 9 });
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", data), chunk("IEND", Buffer.alloc(0))]);
}
