// `GET /activity` (ADR-0035): the totals of last night, for everybody.

import { Hono } from "hono";
import type { Database } from "arangojs";
import { logError } from "../log";
import { readActivity } from "./job";

export function activityRoutes(db: Database): Hono {
  const app = new Hono();
  app.get("/", async (c) => {
    try {
      const counted = await readActivity(db);
      if (!counted) return c.json({ error: "not counted yet" }, 404);
      c.header("Cache-Control", "public, max-age=600");
      return c.json(counted);
    } catch (err) {
      logError("GET /activity failed", err);
      return c.json({ error: "database unavailable" }, 503);
    }
  });
  return app;
}
