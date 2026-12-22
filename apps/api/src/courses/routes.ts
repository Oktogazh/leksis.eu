// `/courses/*` read routes (ADR-0023): the published course of a plugin and its lessons.

import { Hono } from "hono";
import type { Database } from "arangojs";
import { COURSE_ID_RE, LESSON_ID_RE } from "@leksis/types";
import { getCourse, getLesson } from "./read";

export function courseRoutes(db: Database): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path} failed:`, err);
    return c.json({ error: "database unavailable" }, 503);
  });

  app.get("/:plugin", async (c) => {
    const plugin = c.req.param("plugin");
    if (!COURSE_ID_RE.test(plugin)) return c.json({ error: "invalid plugin key" }, 400);
    const course = await getCourse(db, plugin);
    return course ? c.json(course) : c.json({ error: "course not found" }, 404);
  });

  app.get("/:plugin/lessons/:lesson", async (c) => {
    const { plugin, lesson } = c.req.param();
    if (!COURSE_ID_RE.test(plugin) || !LESSON_ID_RE.test(lesson)) return c.json({ error: "invalid lesson" }, 400);
    const found = await getLesson(db, plugin, lesson);
    if (found === "private") return c.json({ error: "the lessons of this plugin are private" }, 403);
    // The text is Markdown as written: only `@leksis/course` may turn it into HTML.
    return found ? c.json(found) : c.json({ error: "lesson not found" }, 404);
  });

  return app;
}
