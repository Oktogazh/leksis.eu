// `/courses/*` read routes (ADR-0023): the published course of a plugin and its lessons.

import { Hono } from "hono";
import type { Database } from "arangojs";
import { ACCOUNT_METHODS, COURSE_ID_RE, LESSON_ID_RE } from "@leksis/types";
import { AccountError, type AccountVerifier } from "../account/verify";
import { clientIp, Limiter } from "../learning/routes";
import { LearnError } from "../learning/service";
import { getCourse, getLesson } from "./read";
import { logError } from "../log";

export function courseRoutes(db: Database, accounts: AccountVerifier): Hono {
  const app = new Hono();
  const tokens = new Limiter(600);

  app.onError((err, c) => {
    if (err instanceof AccountError || err instanceof LearnError) return c.json({ error: err.message }, err.status);
    logError(`${c.req.method} ${c.req.path} failed`, err);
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
    const found = await getLesson(db, plugin, lesson, async () => {
      const sent = c.req.header("authorization");
      if (!sent) return null;
      tokens.check(clientIp(c));
      c.header("Cache-Control", "no-store");
      return accounts.verify(sent, ACCOUNT_METHODS.getLesson);
    });
    if (found === "private") return c.json({ error: "the lessons of this plugin are private" }, 403);
    if (found && "why" in found) return c.json(found, 403);
    // The text is Markdown as written: only `@leksis/course` may turn it into HTML.
    return found ? c.json(found) : c.json({ error: "lesson not found" }, 404);
  });

  return app;
}
