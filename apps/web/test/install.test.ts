// What a phone reads to install Leksis, and the login client's description of itself.
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { appManifest, logoAddress, LOGO_VERSION } from "@leksis/types";
import embedded from "../src/auth/client-metadata.json";

/** `?v=…` is for the browser: the file is the same. */
const file = (path: string) => new URL(`../${path.split("?")[0]}`, import.meta.url);
const json = (path: string) => JSON.parse(readFileSync(file(path), "utf-8"));

/** Width and height, as a PNG says them. */
const size = (path: string) => {
  const bytes = readFileSync(file(path));
  assert.equal(bytes.toString("latin1", 1, 4), "PNG");
  return `${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`;
};

test("the app logs in with the description its address serves", () => {
  assert.deepEqual(embedded, json("public/client-metadata.json"));
});

test("the manifest names icons that exist, at the size it says", () => {
  const manifest = json("public/manifest.json");
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons) {
    if (icon.type === "image/png") assert.equal(size(`public${icon.src}`), icon.sizes);
    else assert.ok(existsSync(file(`public${icon.src}`)));
  }
  assert.ok(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable"));
});

test("the manifest is the one the API gives in another colour", () => {
  assert.deepEqual(json("public/manifest.json"), appManifest({ small: "/icons/icon-192.png", large: "/icons/icon-512.png", maskable: "/icons/icon-maskable-512.png" }));
});

test("the page points at files that exist", () => {
  const page = readFileSync(file("index.html"), "utf-8");
  const found = [...page.matchAll(/<link[^>]*href="(\/[^"]+)"/g)].map((m) => m[1]!);
  assert.deepEqual(found, ["/icons/icon-192.png", "/icons/apple-touch-icon.png", "/manifest.json"].map(logoAddress));
  assert.ok(readFileSync(file("public/sw.js"), "utf-8").includes(`icon-192.png?v=${LOGO_VERSION}"`), "the icon of a notification");
  for (const path of found) assert.ok(existsSync(file(`public${path}`)), path);
  assert.equal(size("public/icons/apple-touch-icon.png"), "180x180");
});
