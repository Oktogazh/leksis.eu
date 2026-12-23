// The shared course renderer on a server-side DOM (the browser passes its own `window`).
//
// jsdom is loaded at its first use: it needs a recent Node (22.22.2 or later), and an older one on the
// server must break the checking of courses only, not the whole API.

import { createRequire } from "node:module";
import { createCourseRenderer, type CourseRenderer } from "@leksis/course";

let renderer: CourseRenderer | null = null;

export function courseRenderer(): CourseRenderer {
  if (!renderer) {
    const { JSDOM } = createRequire(import.meta.url)("jsdom") as typeof import("jsdom");
    renderer = createCourseRenderer(new JSDOM("").window as unknown as Parameters<typeof createCourseRenderer>[0]);
  }
  return renderer;
}
