// The shared course renderer on a server-side DOM (the browser passes its own `window`).

import { createCourseRenderer, type CourseRenderer } from "@leksis/course";
import { JSDOM } from "jsdom";

let renderer: CourseRenderer | null = null;

export function courseRenderer(): CourseRenderer {
  renderer ??= createCourseRenderer(new JSDOM("").window as unknown as Parameters<typeof createCourseRenderer>[0]);
  return renderer;
}
