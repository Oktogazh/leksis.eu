import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { LOGO_FILES, MAIN_HUES } from "@leksis/types";
import { logoPng } from "./png";
import { iconRoutes } from "./routes";

/** The pixel at x, y: red, green, blue, how solid. */
function pixels(png: Buffer): { size: number; at: (x: number, y: number) => number[] } {
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  const size = png.readUInt32BE(16);
  const raw = inflateSync(png.subarray(png.indexOf("IDAT") + 4, png.indexOf("IEND") - 8));
  const line = 1 + size * 4;
  assert.equal(raw.length, line * size);
  for (let y = 1; y < size; y++) for (let i = 1; i < line; i++) raw[y * line + i] = (raw[y * line + i]! + raw[(y - 1) * line + i]!) & 255;
  return { size, at: (x, y) => [...raw.subarray(y * line + 1 + x * 4, y * line + 5 + x * 4)] };
}

test("the logo is lit from the top left, with white letters, and nothing in its round corners", async () => {
  const { size, at } = pixels(await logoPng(200));
  assert.equal(size, 200);
  assert.equal(at(2, 2)[3], 0, "round, top left");
  assert.equal(at(197, 197)[3], 0, "round, bottom right");
  assert.equal(at(190, 10)[3], 255, "nearly sharp, top right");
  assert.deepEqual(at(50, 80), [255, 255, 255, 255], "the L, where it is flat");
  const sum = ([r, g, b]: number[]) => r! + g! + b!;
  assert.ok(sum(at(66, 80)) < 765 - 10, "its side away from the light");
  assert.ok(sum(at(50, 20)) > sum(at(150, 20)) + 40, "the light on the shape");
  assert.ok(sum(at(71, 100)) < sum(at(110, 100)) - 20, "the shadow of the L");
  const [top, bottom] = [at(120, 4), at(80, 196)];
  assert.ok(top[2]! > bottom[2]! + 40 && top[1]! > bottom[1]! + 40, `${top} then ${bottom}`);
});

test("on a home screen the logo stands on white", async () => {
  const { at } = pixels(await logoPng(180, 195, 0.61));
  assert.deepEqual(at(0, 0), [255, 255, 255, 255]);
  const [r, g, b] = at(110, 50);
  assert.ok(g! > r! + 60 && b! > r! + 40, `lagoon: ${[r, g, b]}`);
});

test("the files of apps/web/public are these, in blue", async () => {
  const files = { "192.png": "icon-192", "512.png": "icon-512", "maskable-512.png": "icon-maskable-512", "apple-180.png": "apple-touch-icon" };
  for (const [name, { size, ground }] of Object.entries(LOGO_FILES)) {
    const file = readFileSync(new URL(`../../../web/public/icons/${files[name as keyof typeof files]}.png`, import.meta.url));
    const [is, should] = [pixels(file), pixels(await logoPng(size, undefined, ground))];
    for (const [x, y] of [[0.5, 0.3], [0.35, 0.5], [0.02, 0.02], [0.6, 0.75]] as const) assert.deepEqual(is.at(Math.floor(size * x), Math.floor(size * y)), should.at(Math.floor(size * x), Math.floor(size * y)), name);
  }
});

test("only the colours and the files that exist are drawn", async () => {
  const get = (path: string) => iconRoutes.request(path);
  const icon = await get("/195/192.png");
  assert.equal(icon.status, 200);
  assert.equal(icon.headers.get("content-type"), "image/png");
  assert.equal(pixels(Buffer.from(await icon.arrayBuffer())).size, 192);
  const manifest = await get("/195/manifest.json");
  assert.equal(manifest.headers.get("content-type"), "application/manifest+json");
  const { icons, start_url } = (await manifest.json()) as { icons: { src: string }[]; start_url: string };
  assert.equal(start_url, "/");
  for (const { src } of icons) {
    assert.ok(Object.hasOwn(LOGO_FILES, src.split("?")[0]!), src);
    assert.equal((await get(`/195/${src}`)).status, 200, src);
  }
  for (const path of [`/${MAIN_HUES[0] - 1}/192.png`, `/${MAIN_HUES[1] + 1}/192.png`, "/195.5/192.png", "/x/192.png", "/195/toString", "/195/193.png"]) assert.equal((await get(path)).status, 404, path);
});

test("another colour takes little of the time of the thread that answers everybody", async () => {
  await logoPng(512, 200);
  const started = performance.now();
  const png = logoPng(512, 201);
  const held = performance.now() - started;
  await png;
  assert.ok(held < 100, `${held.toFixed(0)} ms`);
});
