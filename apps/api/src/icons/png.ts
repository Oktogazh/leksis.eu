// Draws the logo as a PNG. Few shapes and one gradient: no image library is needed.

import { deflateSync } from "node:zlib";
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

/** `ground`: on white, the logo that share of the width. Without it, nothing is behind the logo. */
export function logoPng(size: number, main?: number, ground?: number): Buffer {
  const [top, bottom] = logoColours(main).map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))) as [number[], number[]];
  const scale = 100 / (size * (ground ?? 1));
  const edge = (size * (1 - (ground ?? 1))) / 2;
  const line = 1 + size * 4;
  const pixels = Buffer.alloc(line * size);
  for (let py = 0; py < size; py++) {
    const row = py * line;
    // Each line is written as its difference with the one above: far smaller once compressed.
    pixels[row] = 2;
    for (let px = 0; px < size; px++) {
      let [seen, white] = [0, 0];
      const look = (i: number): number => {
        const x = (px + ((i % FINE) + 0.5) / FINE - edge) * scale;
        const y = (py + (Math.floor(i / FINE) + 0.5) / FINE - edge) * scale;
        return !inLogo(x, y) ? 0 : inLetters(x, y) ? 2 : 1;
      };
      // Its four corners say the same nearly everywhere: only an edge needs all the places.
      const first = look(0);
      const plain = look(FINE - 1) === first && look(FINE * (FINE - 1)) === first && look(FINE * FINE - 1) === first;
      for (let i = 0; i < FINE * FINE; i++) {
        const what = plain ? first : look(i);
        if (what) seen++;
        if (what === 2) white++;
      }
      const down = Math.min(1, Math.max(0, ((py + 0.5 - edge) * scale) / 100));
      const cover = seen / (FINE * FINE);
      const letters = seen ? white / seen : 0;
      for (let k = 0; k < 3; k++) {
        const logo = (top[k]! + (bottom[k]! - top[k]!) * down) * (1 - letters) + 255 * letters;
        pixels[row + 1 + px * 4 + k] = Math.round(ground ? logo * cover + 255 * (1 - cover) : seen ? logo : 0);
      }
      pixels[row + 1 + px * 4 + 3] = ground ? 255 : Math.round(255 * cover);
    }
  }
  for (let py = size - 1; py > 0; py--) for (let i = 1; i < line; i++) pixels[py * line + i] = (pixels[py * line + i]! - pixels[(py - 1) * line + i]!) & 255;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(pixels, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
