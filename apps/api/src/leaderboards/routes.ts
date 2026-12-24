// `/leaderboards` (ADR-0030). The lists are public and hold only the accounts that asked to appear. One's own places
// are told to oneself alone, by one's session (`X-Learner-Session`), one's account (ADR-0025), or both.

import { Hono, type Context } from "hono";
import type { Database } from "arangojs";
import { ACCOUNT_METHODS, LEADERBOARD_PERIODS, LEADERBOARDS, LEARNER_SESSION_HEADER } from "@leksis/types";
import { AccountError, type AccountVerifier } from "../account/verify";
import { clientIp, languageParam, Limiter } from "../learning/routes";
import { LearnError, LearningService } from "../learning/service";
import { logError } from "../log";
import { Boards } from "./boards";
import { attachSession, joinBoards, leaveBoards } from "./members";

export function leaderboardRoutes(db: Database, accounts: AccountVerifier, now?: () => Date): Hono {
  const app = new Hono();
  const boards = new Boards(db, now);
  const learning = new LearningService(db);
  // By address. Generous, since a class may share one.
  const readers = new Limiter(3_000);
  const own = new Limiter(3_000);
  const changes = new Limiter(400);

  app.onError((err, c) => {
    if (err instanceof LearnError || err instanceof AccountError) return c.json({ error: err.message }, err.status);
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });
  // Leaving takes effect at once: no copy may outlive it.
  app.use("*", async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  });

  const one = <T extends string>(c: Context, name: string, values: readonly T[]): T => {
    const value = values.find((v) => v === c.req.query(name));
    if (!value) throw new LearnError(400, `invalid ${name}`);
    return value;
  };
  const language = (c: Context): string | null => (c.req.query("language") === undefined ? null : languageParam(c.req.query("language"), "language"));
  /** The session the call comes from, when it has one. */
  const session = async (c: Context): Promise<string | null> => {
    const secret = c.req.header(LEARNER_SESSION_HEADER);
    return secret ? (await learning.learnerFromSecret(secret))._key : null;
  };

  app.get("/", async (c) => {
    readers.check(clientIp(c));
    return c.json(await boards.list(one(c, "list", LEADERBOARDS), one(c, "period", LEADERBOARD_PERIODS), language(c)));
  });

  app.get("/me", async (c) => {
    own.check(clientIp(c));
    const [period, tag] = [one(c, "period", LEADERBOARD_PERIODS), language(c)];
    const learner = await session(c);
    const authorization = c.req.header("authorization");
    if (!authorization && !learner) throw new LearnError(401, "log in or play to have a place");
    const did = authorization ? await accounts.verify(authorization, ACCOUNT_METHODS.getOwnPlaces) : null;
    return c.json(await boards.own(did, learner, did !== null && (await attached(did, learner)), period, tag));
  });

  /** The exercises of a session not seen yet are added to the account's, if it asked to appear. */
  async function attached(did: string, learner: string | null): Promise<boolean> {
    const { listed, added } = await attachSession(db, did, learner);
    if (added) await boards.forget(did);
    return listed;
  }

  app.put("/me", async (c) => {
    changes.check(clientIp(c));
    const learner = await session(c);
    const did = await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.joinLeaderboards);
    await joinBoards(db, did);
    await attached(did, learner);
    return c.json({});
  });
  // The account's word is enough, from any browser.
  app.delete("/me", async (c) => {
    changes.check(clientIp(c));
    const did = await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.leaveLeaderboards);
    await leaveBoards(db, did);
    await boards.forget(did);
    return c.json({});
  });

  return app;
}
