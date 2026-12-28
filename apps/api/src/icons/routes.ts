// The icon of the app in the colours somebody chose (ADR-0051): a phone reads it, with the manifest that names it, when
// the app is put on its home screen. The blue ones are files of apps/web/public.

import { Hono } from "hono";
import { appManifest, isMainHue, LOGO_FILES } from "@leksis/types";
import { logoPng } from "./png";

const KEPT = 200;
const drawn = new Map<string, Uint8Array<ArrayBuffer>>();

export const iconRoutes = new Hono();
iconRoutes.get("/:main/:file", (c) => {
  const [main, file] = [Number(c.req.param("main")), c.req.param("file")];
  const wanted = Object.hasOwn(LOGO_FILES, file) ? LOGO_FILES[file] : undefined;
  if (!isMainHue(main) || (!wanted && file !== "manifest.json")) return c.json({ error: "not found" }, 404);
  c.header("Cache-Control", "public, max-age=604800");
  if (!wanted) return c.body(JSON.stringify(appManifest({ small: "192.png", large: "512.png", maskable: "maskable-512.png" })), 200, { "Content-Type": "application/manifest+json" });
  const key = `${main}/${file}`;
  let png = drawn.get(key);
  if (!png) {
    png = new Uint8Array(logoPng(wanted.size, main, wanted.ground));
    if (drawn.size >= KEPT) drawn.delete(drawn.keys().next().value!);
    drawn.set(key, png);
  }
  return c.body(png, 200, { "Content-Type": "image/png" });
});
