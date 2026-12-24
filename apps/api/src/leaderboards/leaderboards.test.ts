// The leaderboards through their routes, on a scratch database: only when LEADERBOARDS_TEST_DB names one, which must
// not exist. CI has no ArangoDB. Above all: nobody is listed, counted or hinted at without having asked for it.
//
//   LEADERBOARDS_TEST_DB=leksis_leaderboards_test node --env-file=.env --import tsx --test src/leaderboards/leaderboards.test.ts

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import {
  ACCOUNT_METHODS, LEADERBOARD, LEADERBOARD_PERIODS, LEADERBOARDS, LEARNER_SESSION_HEADER, periodStart,
  type Leaderboard, type LeaderboardPeriod, type LeaderboardResponse, type OwnPlacesResponse,
} from "@leksis/types";
import { aql, Database } from "arangojs";
import { Hono } from "hono";
import { AccountError, type AccountVerifier } from "../account/verify";
import { ensureCorpusCollections } from "../corpus/schema";
import { learnRoutes } from "../learning/routes";
import { ensureLearningCollections } from "../learning/schema";
import { accountChanged, accountEvent } from "./members";
import { leaderboardRoutes } from "./routes";

test("a week begins on Monday and a month on its first day, in UTC", () => {
  const start = (period: LeaderboardPeriod, at: string) => periodStart(period, new Date(at))?.toISOString() ?? null;
  assert.equal(start("week", "2026-12-24T10:00:00Z"), "2026-12-21T00:00:00.000Z");
  assert.equal(start("week", "2026-12-21T00:00:00Z"), "2026-12-21T00:00:00.000Z");
  assert.equal(start("week", "2026-12-20T23:59:59Z"), "2026-12-14T00:00:00.000Z", "a Sunday");
  assert.equal(start("week", "2027-01-01T12:00:00Z"), "2026-12-28T00:00:00.000Z", "over the new year");
  assert.equal(start("month", "2026-12-24T10:00:00Z"), "2026-12-01T00:00:00.000Z");
  assert.equal(start("all", "2026-12-24T10:00:00Z"), null);
});

const did = (c: string) => `did:plc:${c.repeat(24)}`;
const [ANA, BOB, CAT, DAN] = ["a", "b", "c", "d"].map(did) as [string, string, string, string];
const NOW = new Date("2026-12-24T12:00:00Z");
const [THIS_WEEK, LAST_WEEK, LAST_MONTH] = ["2026-12-22T09:00:00.000Z", "2026-12-18T09:00:00.000Z", "2026-11-20T09:00:00.000Z"];

test("the leaderboards", { skip: !process.env.LEADERBOARDS_TEST_DB }, async (t) => {
  const name = process.env.LEADERBOARDS_TEST_DB!;
  assert.match(name, /test/);
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  // Twice, as when the API starts again after db:init.
  for (let i = 0; i < 2; i++) await ensureLearningCollections(db);
  await ensureCorpusCollections(db);

  const accounts = {
    verify: async (authorization: string | undefined, method: string) => {
      const [said, who] = (authorization ?? "").split(" ");
      if (said !== method || !who) throw new AccountError(401, "log in to do this");
      return who;
    },
  } as unknown as AccountVerifier;
  /** A new one each time it is called: nothing is kept from before. */
  const restart = () => {
    const app = new Hono();
    app.route("/learn", learnRoutes(db, { accounts, unlimited: true }));
    app.route("/leaderboards", leaderboardRoutes(db, accounts, () => NOW));
    return app;
  };
  let app = restart();
  type Who = { account?: string; session?: string };
  const call = (verb: string, path: string, method: string, { account, session }: Who = {}) =>
    app.request(path, { method: verb, headers: { ...(account && { authorization: `${method} ${account}` }), ...(session && { [LEARNER_SESSION_HEADER]: session }) } });
  const query = (period: LeaderboardPeriod, language: string | null) => `period=${period}${language ? `&language=${language}` : ""}`;
  const board = async (list: Leaderboard, period: LeaderboardPeriod = "week", language: string | null = "br") => {
    const r = await call("GET", `/leaderboards?list=${list}&${query(period, language)}`, "");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("cache-control"), "no-store");
    return (await r.json()) as LeaderboardResponse;
  };
  const shown = async (...args: Parameters<typeof board>) => (await board(...args)).rows.map((r) => [r.rank, r.did, r.value]);
  const own = async (who: Who, period: LeaderboardPeriod = "week", language: string | null = "br") => {
    const r = await call("GET", `/leaderboards/me?${query(period, language)}`, ACCOUNT_METHODS.getOwnPlaces, who);
    assert.equal(r.status, 200, await r.clone().text());
    return (await r.json()) as OwnPlacesResponse;
  };
  const join = async (who: Who) => assert.equal((await call("PUT", "/leaderboards/me", ACCOUNT_METHODS.joinLeaderboards, who)).status, 200);
  const leave = async (who: Who) => assert.equal((await call("DELETE", "/leaderboards/me", ACCOUNT_METHODS.leaveLeaderboards, who)).status, 200);
  /** Everything a stranger can read. */
  const everything = async () => {
    const all: string[] = [];
    for (const list of LEADERBOARDS) for (const period of LEADERBOARD_PERIODS) for (const language of ["br", "fr", null]) all.push(JSON.stringify(await board(list, period, language)));
    return all.join("\n");
  };

  // ---- what people did
  let n = 0;
  const plays = async (learner: string, language: string, at: string, count: number, from: number, to: number, more: object = {}) => {
    const step = (to - from) / count;
    await db.collection("attempts").saveAll(Array.from({ length: count }, (_, i) => ({
      _key: `t${n++}`, learner, language, exercise: "s:x", mask: "m", score: 1, receivedAt: at.replace("09:00:00.000", `09:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}.000`),
      learnerBefore: { r: from + i * step, rd: 90 }, learnerAfter: { r: from + (i + 1) * step, rd: 90 }, ...more,
    })));
  };
  const level = (r: number, more: object = {}) => ({ rating: { r, rd: 80, vol: 0.06 }, plays: 30, lastPlayedAt: THIS_WEEK, recent: [], ...more });
  const learner = (key: string, languages: object, more: object = {}) =>
    db.collection("learners").save({ _key: key, secretHash: createHash("sha256").update(key).digest("hex"), did: null, languages, known: [], createdAt: LAST_MONTH, ...more });

  // Bob saved his progress and agreed that his votes weigh by it: that is no agreement to appear.
  await learner("ana1", { br: level(700.4), fr: level(300) });
  await learner("bob1", { br: level(900) }, { did: BOB });
  await learner("cat1", { br: level(700.2) });
  await learner("dan1", { br: level(500) });
  await learner("nobody", { br: level(800) });
  for (const [key, count, from, to] of [["ana1", 30, 640, 700], ["bob1", 200, 500, 900], ["cat1", 19, 300, 700], ["dan1", 30, 510, 500], ["nobody", 25, 700, 800]] as const) await plays(key, "br", THIS_WEEK, count, from, to);
  await plays("ana1", "fr", LAST_WEEK, 5, 290, 300);
  await plays("ana1", "br", LAST_MONTH, 40, 300, 640);

  await db.collection("plugins").saveAll([{ _key: "open", visibility: "public" }, { _key: "shut", visibility: "private" }]);
  await db.collection("corpora").saveAll([{ _key: "open", plugin: "open" }, { _key: "shut", plugin: "shut" }]);
  const sentence = (corpus: string, address: number, versions: { text: string; authors: string[]; score: number }[], refused: object = {}) =>
    db.collection("sentenceVersions").save({ _key: `${corpus}.br.${address}`, corpus, language: "br", address, versions, refused });
  const record = (who: string, kind: "segment" | "vote", corpus: string, address: number, text: string, at = THIS_WEEK, _key = `c${n++}`) =>
    db.collection("contributions").save({ _key, uri: `at://${who}/${_key}`, did: who, at: Date.parse(at), sentence: `${corpus}.br.${address}`, language: "br", record: { $type: `eu.leksis.${kind}`, text, renders: { corpus, address } } });
  await sentence("open", 1, [{ text: "a", authors: [ANA], score: 1 }, { text: "b", authors: [BOB, CAT], score: 1 }]);
  await sentence("open", 2, [{ text: "low", authors: [ANA], score: -2 }]);
  await sentence("open", 3, [{ text: "a3", authors: [ANA], score: 0 }], { no: "unknown-version" });
  await sentence("shut", 1, [{ text: "s", authors: [ANA], score: 1 }]);
  await record(ANA, "segment", "open", 1, "a");
  await record(ANA, "segment", "open", 1, "a");
  await record(ANA, "segment", "open", 2, "low");
  await record(ANA, "segment", "open", 3, "a3", LAST_WEEK);
  await record(ANA, "segment", "shut", 1, "s");
  await record(BOB, "segment", "open", 1, "b");
  await record(CAT, "segment", "open", 1, "b");
  await record(ANA, "vote", "open", 1, "b");
  await record(ANA, "vote", "open", 1, "a");
  await record(ANA, "vote", "open", 3, "a3", THIS_WEEK, "no");
  await record(BOB, "vote", "open", 1, "a");
  await db.collection("contributions").save({ _key: "gone", uri: "x", did: ANA, at: Date.parse(THIS_WEEK), removed: true });

  await t.test("nobody is listed before asking for it, whatever else they agreed to", async () => {
    for (const list of LEADERBOARDS) for (const period of LEADERBOARD_PERIODS) for (const language of ["br", null]) assert.deepEqual((await board(list, period, language)).rows, []);
    // Reading one's own place, logged in, from the browser one plays in, lists nobody and leaves no mark.
    for (const who of [ANA, BOB]) assert.equal((await own({ account: who, session: who === ANA ? "ana1" : "bob1" })).listed, false);
    assert.doesNotMatch(await everything(), /did:/);
    assert.equal((await (await db.query(aql`FOR l IN learners FILTER l.board != null RETURN 1`)).all()).length, 0);
    assert.equal((await db.collection("leaderboardMembers").count()).count, 0);
  });

  await t.test("asking needs the account's own word, for that very thing", async () => {
    assert.equal((await call("PUT", "/leaderboards/me", "", { session: "bob1" })).status, 401, "a session alone");
    assert.equal((await call("PUT", "/leaderboards/me", ACCOUNT_METHODS.linkLearner, { account: BOB })).status, 401, "the word given for votes");
    assert.equal((await call("PUT", "/leaderboards/me", ACCOUNT_METHODS.getOwnPlaces, { account: BOB })).status, 401, "the word given to read one's place");
    assert.equal((await call("PUT", "/learn/me/account", ACCOUNT_METHODS.linkLearner, { account: DAN, session: "dan1" })).status, 200);
    assert.equal((await call("PUT", "/learn/me/account", ACCOUNT_METHODS.linkLearner, { account: BOB, session: "bob1" })).status, 200);
    assert.doesNotMatch(await everything(), /did:/, "votes that weigh by one's level are another agreement");
  });

  await t.test("whoever asked is listed, alone, and the others leave no trace", async () => {
    await join({ account: ANA, session: "ana1" });
    await join({ account: ANA, session: "ana1" });
    const { rows, from } = await board("rating");
    assert.deepEqual(rows, [{ did: ANA, rank: 1, value: 700, exercises: 30, language: "br" }]);
    assert.equal(from, "2026-12-21T00:00:00.000Z");
    const all = await everything();
    for (const other of [BOB, CAT, DAN, "900", "800", "cat1", "bob1", "nobody"]) assert.ok(!all.includes(other), other);
  });

  await t.test("the six lists", async () => {
    await join({ account: CAT, session: "cat1" });
    await join({ account: DAN, session: "dan1" });
    // 700.4 and 700.2 are both shown as 700: they share the first place, and the next one is third.
    assert.deepEqual(await shown("rating"), [[1, ANA, 700], [1, CAT, 700], [3, DAN, 500]]);
    assert.deepEqual(await shown("gap"), await shown("rating"));
    assert.deepEqual(await shown("exercises"), [[1, ANA, 30], [1, DAN, 30], [3, CAT, 19]]);
    // Cat gained 400 in 19 exercises: one short. Dan lost ten points.
    assert.deepEqual(await shown("progress"), [[1, ANA, 60]]);
    // One sentence, not two; not the one voted below 0, nor the private one, nor somebody else's text sent again.
    assert.deepEqual(await shown("translations"), [[1, ANA, 1]]);
    assert.deepEqual(await shown("translations", "month"), [[1, ANA, 2]]);
    // Not the vote for one's own text, nor the refused one.
    assert.deepEqual(await shown("votes"), [[1, ANA, 1]]);
    assert.deepEqual((await board("votes")).rows[0]!.exercises, null);
  });

  await t.test("periods, and every language together", async () => {
    assert.deepEqual(await shown("exercises", "month", "fr"), [[1, ANA, 5]]);
    assert.deepEqual(await shown("exercises", "week", "fr"), []);
    assert.deepEqual(await shown("exercises", "all", null), [[1, ANA, 75], [2, DAN, 30], [3, CAT, 19]]);
    assert.deepEqual(await shown("progress", "all"), [[1, ANA, 400]]);
    const { rows } = await board("rating", "month", null);
    assert.deepEqual(rows[0], { did: ANA, rank: 1, value: 700, exercises: 30, language: "br" }, "the best level, and its language");
  });

  await t.test("one's own place, to oneself alone", async () => {
    // Bob would be first. He alone is told.
    const bob = await own({ account: BOB, session: "bob1" });
    assert.equal(bob.listed, false);
    assert.deepEqual(bob.places.rating, { rank: 1, value: 900, exercises: 200, language: "br" });
    assert.deepEqual(bob.places.progress, { rank: 1, value: 400, exercises: 200, language: "br" });
    assert.deepEqual(bob.places.votes, { rank: 1, value: 1, exercises: null, language: "br" });
    // Without an account, from the browser.
    const anonymous = await own({ session: "nobody" });
    assert.equal(anonymous.listed, null);
    assert.deepEqual(Object.keys(anonymous.places), ["rating", "gap", "exercises", "progress"]);
    assert.deepEqual(anonymous.places.exercises, { rank: 3, value: 25, exercises: 25, language: "br" });
    const cat = await own({ account: CAT, session: "cat1" });
    assert.equal(cat.listed, true);
    assert.deepEqual(cat.places.rating, { rank: 1, value: 700, exercises: 19, language: "br" });
    assert.deepEqual(cat.places.progress, { rank: null, why: "few", exercises: 19 });
    assert.deepEqual((await own({ account: DAN, session: "dan1" })).places.progress, { rank: null, why: "no-gain", exercises: 30 });
    assert.deepEqual((await own({ account: DAN, session: "dan1" }, "week", "fr")).places.rating, { rank: null, why: "none", exercises: 0 });
    // Nothing of what they were told is anywhere else.
    assert.ok(!(await everything()).includes(BOB));
    assert.deepEqual(await shown("rating"), [[1, ANA, 700], [1, CAT, 700], [3, DAN, 500]], "no gap where Bob would be");
    // Nobody's place can be asked for by somebody else.
    assert.equal((await call("GET", "/leaderboards/me?period=week", "")).status, 401);
    assert.equal((await call("GET", `/leaderboards/me?period=week&did=${BOB}`, "", { session: "wrong" })).status, 401);
  });

  await t.test("a level that exercises have not settled is not shown", async () => {
    await db.collection("learners").update("dan1", { languages: { br: { unconfirmed: 5 } } });
    app = restart();
    assert.deepEqual(await shown("rating"), [[1, ANA, 700], [1, CAT, 700]]);
    assert.deepEqual((await own({ account: DAN, session: "dan1" })).places.rating, { rank: null, why: "unsettled", exercises: 30 });
    await db.collection("learners").update("dan1", { languages: { br: { unconfirmed: null } } }, { keepNull: false });
    app = restart();
  });

  await t.test("rounds taken back, and points that no exercise gave", async () => {
    await learner("eve1", { br: level(950) });
    // 20 rounds, +20 in all; then a level of 950 claimed from another device; then 2 rounds, one taken back.
    await plays("eve1", "br", THIS_WEEK, 20, 300, 320);
    await plays("eve1", "br", "2026-12-23T09:00:00.000Z", 1, 940, 950);
    await plays("eve1", "br", "2026-12-23T10:00:00.000Z", 1, 950, 999, { contested: { scope: "mask", at: THIS_WEEK } });
    await plays("eve1", "br", "2026-12-23T10:00:00.000Z", 1, 950, 950, { score: null });
    const { places } = await own({ session: "eve1" });
    assert.deepEqual(places.progress, { rank: 2, value: 30, exercises: 21, language: "br" });
  });

  await t.test("a hidden language is in no list, at once", async () => {
    await db.collection("learners").update("ana1", { hidden: ["br"] });
    for (const list of LEADERBOARDS) assert.ok(!(await shown(list)).some(([, who]) => who === ANA), list);
    assert.deepEqual((await board("rating", "month", null)).rows.find((r) => r.did === ANA), { did: ANA, rank: 3, value: 300, exercises: 5, language: "fr" });
    assert.deepEqual((await own({ account: ANA, session: "ana1" })).places.rating, { rank: 1, value: 700, exercises: 30, language: "br", hidden: true });
    await db.collection("learners").update("ana1", { hidden: [] });
    assert.equal((await shown("rating"))[0]![1], ANA);
  });

  await t.test("hidden on a device linked in any way, a language is in no list, even once that link is taken back", async () => {
    const ana = async () => [(await shown("rating")).some(([, who]) => who === ANA), (await own({ account: ANA, session: "ana1" })).places.rating?.rank];
    for (const link of ["did", "named", "leftAccount"]) {
      // It never opened the leaderboards, and its exercises do not count.
      await learner("phone", { br: level(990) }, { [link]: ANA, hidden: ["br"] });
      assert.equal((await ana())[0], false, link);
      assert.deepEqual((await own({ account: ANA, session: "ana1" })).places.rating, { rank: 1, value: 700, exercises: 30, language: "br", hidden: true }, link);
      await db.collection("learners").remove("phone");
      assert.equal((await ana())[0], true, link);
    }
    await learner("phone", { br: level(990) }, { hidden: ["br"] });
    assert.equal((await ana())[0], true, "a device linked in no way is unknown");
    const say = async (verb: string, path: string, method: string) => assert.equal((await call(verb, path, method, { account: ANA, session: "phone" })).status, 200);
    await say("PUT", "/learn/me/account", ACCOUNT_METHODS.linkLearner);
    assert.equal((await ana())[0], false);
    await say("DELETE", "/learn/me/weight", ACCOUNT_METHODS.stopWeighing);
    assert.equal((await ana())[0], false, "votes that weigh 1 show nothing that was hidden");
    await say("PUT", "/learn/me/name", ACCOUNT_METHODS.showLearnerName);
    await say("DELETE", "/learn/me/name", ACCOUNT_METHODS.hideLearnerName);
    assert.equal((await ana())[0], false);
    // Shown again there.
    await db.collection("learners").update("phone", { hidden: [] });
    assert.equal((await ana())[0], true);
    // Somebody not listed is not told of a place in a language they hid either.
    await db.collection("learners").update("phone", { did: BOB, hidden: ["br"] });
    assert.deepEqual((await own({ account: BOB, session: "bob1" }, "week", null)).places.exercises, { rank: null, why: "none", exercises: 0 });
    await db.collection("learners").remove("phone");
  });

  await t.test("another browser of the account counts once the page is opened there, and for one account", async () => {
    await learner("ana2", { br: level(650, { lastPlayedAt: "2026-12-23T09:00:00.000Z" }) });
    await plays("ana2", "br", THIS_WEEK, 10, 600, 650);
    assert.deepEqual((await shown("exercises"))[0], [1, ANA, 30]);
    assert.deepEqual((await own({ account: ANA, session: "ana2" })).places.exercises, { rank: 1, value: 40, exercises: 40, language: "br" });
    assert.deepEqual((await shown("exercises"))[0], [1, ANA, 40]);
    // The level is the one of the browser last played on.
    assert.deepEqual((await shown("rating"))[0], [1, CAT, 700]);
    // Lent to Dan, it is no longer Ana's.
    await own({ account: DAN, session: "ana2" });
    app = restart();
    assert.deepEqual(await shown("exercises"), [[1, DAN, 40], [2, ANA, 30], [3, CAT, 19]]);
    await db.collection("learners").remove("ana2");
    app = restart();
  });

  await t.test("leaving takes effect at once, on every device, and nothing brings one back", async () => {
    assert.ok((await everything()).includes(CAT));
    await leave({ account: CAT });
    assert.ok(!(await everything()).includes(CAT));
    assert.deepEqual(await shown("rating"), [[1, ANA, 700], [2, DAN, 500]]);
    assert.equal((await (await db.query(aql`FOR l IN learners FILTER l.board == ${CAT} RETURN 1`)).all()).length, 0);
    // A page left open, then the API started again.
    assert.equal((await own({ account: CAT, session: "cat1" })).listed, false);
    app = restart();
    assert.ok(!(await everything()).includes(CAT));
    await leave({ account: CAT });
  });

  await t.test("\"Remove from my account\" leaves too", async () => {
    await join({ account: CAT, session: "cat1" });
    assert.ok((await everything()).includes(CAT));
    assert.equal((await call("DELETE", "/learn/me/account", ACCOUNT_METHODS.unlinkLearner, { account: CAT })).status, 200);
    assert.ok(!(await everything()).includes(CAT));
    assert.equal((await own({ account: CAT, session: "cat1" })).listed, false);
    assert.deepEqual(await (await db.query(aql`FOR l IN learners FILTER ${CAT} IN [l.did, l.board, l.named, l.leftAccount] RETURN l._key`)).all(), [], "nothing is remembered");
  });

  await t.test("an account not in use is not listed meanwhile, and a deleted one leaves", async () => {
    await accountChanged(db, DAN, { active: false, status: "deactivated" });
    assert.ok(!(await everything()).includes(DAN));
    await accountChanged(db, DAN, { active: true });
    assert.ok((await everything()).includes(DAN));
    await accountChanged(db, DAN, { active: false, status: "deleted" });
    assert.ok(!(await everything()).includes(DAN));
    await accountChanged(db, DAN, { active: true });
    assert.ok(!(await everything()).includes(DAN), "it asks again if it wants to appear");
    // Anybody of the network, never seen here.
    await accountChanged(db, did("z"), { active: true });
    assert.equal((await db.collection("leaderboardMembers").count()).count, 1);
  });

  await t.test("what the page says is what is listed, and asking again puts back an account taken for closed", async () => {
    const since = async () => (await (await db.query(aql`FOR m IN leaderboardMembers FILTER m.did == ${DAN} RETURN UNSET(m, "_rev")`)).all()) as { since: string; inactive?: true }[];
    await join({ account: DAN, session: "dan1" });
    const [before] = await since();
    await accountChanged(db, DAN, { active: false, status: "deactivated" });
    assert.equal((await own({ account: DAN, session: "dan1" })).listed, false);
    assert.ok(!(await everything()).includes(DAN));
    // It was opened again, and that was never heard.
    await join({ account: DAN, session: "dan1" });
    assert.equal((await own({ account: DAN, session: "dan1" })).listed, true);
    assert.ok((await everything()).includes(DAN));
    assert.deepEqual(await since(), [before], "and it asked when it did");
  });

  await t.test("an account closed while the database is away, or failing, is not lost", async () => {
    /** The database, whose first queries fail; `answers`: only those that write. */
    const shaky = (failures: number, answers: boolean, errorNum?: number): Database => new Proxy(db, { get: (o, k) => {
      const v = Reflect.get(o, k) as unknown;
      if (k !== "query") return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(o) : v;
      return async (q: ReturnType<typeof aql>) => {
        if (failures > 0 && !(answers && q.query.includes("contributions"))) {
          failures--;
          throw Object.assign(new Error("not now"), errorNum ? { errorNum } : {});
        }
        return o.query(q);
      };
    } });
    const waits = [1, 1, 1];
    await accountEvent(shaky(9, false), DAN, { active: false, status: "suspended" }, waits);
    assert.ok(!(await everything()).includes(DAN), "however long it is away");
    await accountEvent(shaky(3, true, 1200), DAN, { active: true }, waits);
    assert.ok((await everything()).includes(DAN));
    await assert.rejects(accountEvent(shaky(99, true, 1501), DAN, { active: false }, waits), "the others do not wait for ever");
    await accountEvent(shaky(2, true, 1200), DAN, { active: false, status: "deleted" }, waits);
    assert.ok(!(await everything()).includes(DAN));
    assert.equal((await own({ account: DAN, session: "dan1" })).listed, false);
  });

  await t.test("what is asked for is checked", async () => {
    for (const path of ["?period=week", "?list=rating", "?list=x&period=week", "?list=rating&period=day", "?list=rating&period=week&language=b%20r", "/me?period=x"])
      assert.equal((await call("GET", `/leaderboards${path}`, "", { session: "ana1" })).status, 400, path);
  });

  await t.test("a longer list, cut without saying how many there are", async () => {
    const people = Array.from({ length: 70 }, (_, i) => ({ i, key: `p${i}`, who: `did:web:p${i}.test` }));
    await db.collection("learners").saveAll(people.map(({ i, key, who }) => ({ _key: key, secretHash: createHash("sha256").update(key).digest("hex"), did: null, board: who, languages: { gv: level(200 + i) }, known: [] })));
    await db.collection("leaderboardMembers").saveAll(people.map(({ key, who }) => ({ _key: createHash("sha256").update(who).digest("hex").slice(0, 32), did: who, since: key })));
    await db.query(aql`FOR p IN ${people} FOR i IN 1..28 INSERT { learner: p.key, language: "gv", score: 1, receivedAt: ${THIS_WEEK}, learnerBefore: { r: 100 }, learnerAfter: { r: 101 } } INTO attempts`);
    const times: number[] = [];
    for (const period of LEADERBOARD_PERIODS) {
      const at = performance.now();
      assert.equal((await board("rating", period, "gv")).rows.length, LEADERBOARD.rows);
      times.push(performance.now() - at);
    }
    const at = performance.now();
    await board("rating", "week", "gv");
    t.diagnostic(`2,000 rounds of 70 people: ${times.map((x) => x.toFixed(0)).join(", ")} ms counted, ${(performance.now() - at).toFixed(0)} ms kept`);
    assert.deepEqual(Object.keys(await board("rating", "week", "gv")).sort(), ["from", "language", "list", "period", "rows"]);
    assert.equal((await own({ account: "did:web:p0.test", session: "p0" }, "week", "gv")).places.rating?.rank, 70, "one's place counts everybody listed");
  });
});
