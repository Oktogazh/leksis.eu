// `/learn/*` routes (ADR-0022): the learning API that replaces apps/elo-api's. Mounted on the
// AppView's root, so production serves them at leksis.eu/api/learn/*.
//
// Identity: an anonymous learner session, `X-Learner-Session: <secret>` (returned once by
// POST /learn/sessions). Once its learner has agreed to save their progress on their account, where it
// is public, `/me/account` attaches it to that account, whose votes then weigh by its levels
// (ADR-0027), and `/me/name` lets the owners of the courses followed here see its name (ADR-0031). The browser still carries the progress to and from the account's record (`/me/progress`).

import { Hono, type Context } from "hono";
import type { Database } from "arangojs";
import {
  ACCOUNT_METHODS,
  isValidLanguageTag,
  LEARNER_SESSION_HEADER,
  normalizeLanguageTag,
  type AttemptRequest,
  type ContestRequest,
  type ExerciseCreateRequest,
  type LearnerCourseRequest,
  type LessonProgressRequest,
  type MasksAddRequest,
  type ProgressRequest,
} from "@leksis/types";
import { AccountError, type AccountVerifier } from "../account/verify";
import { saveLearnerCourse, saveLessonProgress } from "../courses/progress";
import { logError } from "../log";
import { hideName, stopWeighing } from "./linked";
import { LearnError, LearningService } from "./service";

/** In-memory per-key limiter: at most `perHour` hits an hour and one per `minIntervalMs`. */
export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(
    private perHour: number,
    private minIntervalMs = 0,
  ) {
    setInterval(() => {
      const cutoff = Date.now() - 3_600_000;
      for (const [k, v] of this.hits) if ((v[v.length - 1] ?? 0) < cutoff) this.hits.delete(k);
    }, 600_000).unref();
  }
  check(key: string): void {
    const t = Date.now();
    const list = (this.hits.get(key) ?? []).filter((x) => x > t - 3_600_000);
    const last = list[list.length - 1];
    if (list.length >= this.perHour || (last !== undefined && t - last < this.minIntervalMs)) {
      throw new LearnError(429, "too many requests, slow down");
    }
    list.push(t);
    this.hits.set(key, list);
  }
}

export function clientIp(c: Context): string {
  const xff = c.req.header("x-forwarded-for");
  return xff ? (xff.split(",").pop() ?? "").trim() : "local";
}

async function body<T>(c: Context): Promise<T> {
  try {
    return ((await c.req.json()) ?? {}) as T;
  } catch {
    throw new LearnError(400, "invalid JSON body");
  }
}

export function languageParam(v: string | undefined, name: string): string {
  const tag = normalizeLanguageTag(v ?? "");
  if (!isValidLanguageTag(tag)) throw new LearnError(400, `invalid ${name}`);
  return tag;
}

export function learnRoutes(db: Database, opts: { unlimited?: boolean; accounts?: AccountVerifier } = {}): Hono {
  const app = new Hono();
  const S = new LearningService(db);
  const sessions = new Limiter(30);
  const attempts = new Limiter(1_500, 250);
  const writes = new Limiter(600);
  const lessons = new Limiter(1_200);
  const exchanges = new Limiter(400);
  const removals = new Limiter(400);
  const limit = (l: Limiter, key: string) => {
    if (!opts.unlimited) l.check(key);
  };
  const learner = (c: Context) => S.learnerFromSecret(c.req.header(LEARNER_SESSION_HEADER));

  app.onError((err, c) => {
    if (err instanceof LearnError || err instanceof AccountError) return c.json({ error: err.message }, err.status);
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });

  app.get("/settings", (c) => c.json(LearningService.settings()));

  app.post("/sessions", async (c) => {
    limit(sessions, "ip:" + clientIp(c));
    return c.json(await S.createLearner(), 201);
  });

  app.get("/me", async (c) => c.json(S.view(await learner(c))));
  app.put("/me", async (c) => {
    const l = await learner(c);
    const b = await body<{ known?: unknown; hidden?: unknown }>(c);
    return c.json(await S.updateLearner(l, b));
  });
  app.put("/me/progress", async (c) => {
    const l = await learner(c);
    limit(exchanges, l._key);
    return c.json(await S.exchangeProgress(l, await body<ProgressRequest>(c)));
  });
  const { accounts } = opts;
  if (accounts) {
    app.put("/me/account", async (c) => {
      const l = await learner(c);
      limit(exchanges, l._key);
      return c.json(await S.setAccount(l, await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.linkLearner)));
    });
    // The account's word is enough: the browser that asks may hold none of its sessions, or one not attached.
    app.delete("/me/account", async (c) => {
      limit(removals, "ip:" + clientIp(c));
      await S.removeAccount(await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.unlinkLearner));
      return c.json({});
    });
    // The agreement about votes alone, as `/me/name` and `/leaderboards/me` for theirs.
    app.delete("/me/weight", async (c) => {
      limit(removals, "ip:" + clientIp(c));
      await stopWeighing(db, await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.stopWeighing));
      return c.json({});
    });
    app.put("/me/name", async (c) => {
      const l = await learner(c);
      limit(exchanges, l._key);
      return c.json(await S.showName(l, await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.showLearnerName)));
    });
    app.delete("/me/name", async (c) => {
      limit(removals, "ip:" + clientIp(c));
      await hideName(db, await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.hideLearnerName));
      return c.json({});
    });
  }
  app.get("/me/history", async (c) => {
    const l = await learner(c);
    return c.json(await S.history(l, languageParam(c.req.query("language"), "language")));
  });

  app.put("/me/courses/:plugin", async (c) => {
    const l = await learner(c);
    limit(writes, l._key);
    return c.json(S.view(await saveLearnerCourse(db, l._key, c.req.param("plugin"), await body<LearnerCourseRequest>(c))));
  });

  app.put("/me/courses/:plugin/lessons/:lesson", async (c) => {
    const l = await learner(c);
    limit(lessons, l._key);
    return c.json(await saveLessonProgress(db, l._key, c.req.param("plugin"), c.req.param("lesson"), await body<LessonProgressRequest>(c)));
  });

  app.get("/next", async (c) => {
    const l = await learner(c);
    const language = languageParam(c.req.query("language"), "language");
    const hintRaw = c.req.query("hint");
    const hint = hintRaw ? languageParam(hintRaw, "hint") : undefined;
    const elseRaw = c.req.query("hintElse");
    const others = elseRaw === undefined ? undefined : elseRaw.split(",").filter(Boolean).slice(0, 20).map((t) => languageParam(t, "hintElse"));
    const next = await S.next(l, language, hint && others ? [hint, ...others] : hint, c.req.query("course") || undefined);
    if (!next) return c.json({ error: "no playable item in this language" }, 404);
    return c.json(next);
  });

  app.get("/exercises/:key", async (c) => c.json(await S.getExercise(c.req.param("key"))));

  app.post("/exercises", async (c) => {
    const l = await learner(c);
    limit(writes, l._key);
    const b = await body<ExerciseCreateRequest>(c);
    const { created, ...res } = await S.createExercise(b.item, b.masks);
    return c.json(res, created ? 201 : 200);
  });

  app.post("/exercises/:key/masks", async (c) => {
    const l = await learner(c);
    limit(writes, l._key);
    const b = await body<MasksAddRequest>(c);
    return c.json(await S.addMasks(c.req.param("key"), b.masks));
  });

  app.post("/attempts", async (c) => {
    const l = await learner(c);
    limit(attempts, l._key);
    return c.json(await S.attempt(l, await body<AttemptRequest>(c)), 201);
  });

  app.post("/attempts/:key/contest", async (c) => {
    const l = await learner(c);
    limit(writes, l._key);
    return c.json(await S.contest(l, c.req.param("key"), await body<ContestRequest>(c)));
  });

  return app;
}
