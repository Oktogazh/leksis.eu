// Rounds played through the routes, as the browser plays them, on a scratch database: only when
// ROUNDS_TEST_DB names one, which must not exist. CI has no ArangoDB.
//
//   ROUNDS_TEST_DB=leksis_rounds_test node --env-file=.env --import tsx --test src/learning/rounds.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ACCOUNT_METHODS, checkGap, chooseGap, gapStart, inRange, isRejected, LEARNER_SESSION_HEADER, learnerTarget, LEARNING_SETTINGS as S,
  CONTEST_REASONS, type AttemptDoc, type AttemptResponse, type ContestResponse, type CorpusLine, type RatingHistoryResponse, type LearnerView, type ExerciseDoc, type LearnerSessionResponse, type NextItemResponse,
} from "@leksis/types";
import { aql, Database } from "arangojs";
import { AccountError, type AccountVerifier } from "../account/verify";
import { levelOf } from "../contributions/settle";
import { writeCorpus } from "../corpus/import";
import { ensureCorpusCollections } from "../corpus/schema";
import { maskId } from "./masks";
import { learnRoutes } from "./routes";
import { ensureLearningCollections } from "./schema";
import { mulberry, TEXTS } from "./simulation";

/** How good the players truly are. */
const LEVEL = 350;

/** `n` French sentences, all different; the large corpus grades them. */
const lines = (n: number, graded: boolean): CorpusLine[] =>
  Array.from({ length: n }, (_, i) => ({ address: i + 1, text: `${TEXTS[i % TEXTS.length]} ${i}`, ...(graded && { difficulty: (i * 37) % 1200 }) }));

test("rounds through the routes, on a small and a large corpus", { skip: !process.env.ROUNDS_TEST_DB }, async (t) => {
  const name = process.env.ROUNDS_TEST_DB!;
  assert.match(name, /test/);
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  assert.ok(!(await system.listDatabases()).includes(name), `${name} exists`);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  await ensureLearningCollections(db);
  await ensureCorpusCollections(db);
  for (const [id, language, n] of [["small", "fr", 60], ["large", "fr-ca", 2000], ["voted", "fr-be", 60]] as const) {
    await writeCorpus(db, {
      manifest: {
        format: 1, id, title: id, summary: "s", citation: "c", version: "1.0.0", sourceLanguage: language, addresses: n,
        plugin: { id: `p-${id}`, title: id, summary: "s", visibility: "public", price: null }, files: { [language]: `${language}.jsonl` },
      },
      // The corpus says that all of `voted` are far too hard for a new learner.
      lines: new Map([[language, id === "voted" ? lines(n, false).map((l) => ({ ...l, difficulty: 900 })) : lines(n, id === "large")]]),
    }, { ownerDID: `did:plc:${"a".repeat(24)}`, certified: true, now: "2026-12-23T00:00:00.000Z" });
  }

  const app = learnRoutes(db, { unlimited: true });
  const call = async <T>(secret: string, verb: string, path: string, body?: unknown): Promise<T> => {
    const r = await app.request(path, { method: verb, headers: { [LEARNER_SESSION_HEADER]: secret }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const json = await r.json();
    assert.ok(r.ok, `${verb} ${path}: ${r.status} ${JSON.stringify(json)}`);
    return json as T;
  };
  const rng = mulberry(9);

  for (const [language, sentences, rounds] of [["fr", 60, 120], ["fr-ca", 2000, 120]] as const) {
    const learners = await Promise.all([1, 2, 3].map(async () => ({ secret: (await call<LearnerSessionResponse>("", "POST", "/sessions")).secret, given: [] as string[], played: [] as string[] })));
    const rejected = new Set<string>();
    const [starts, wins, times]: [number[], number[], number[]] = [[], [], []];
    let [near, known, draws, failed] = [0, 0, 0, 0];
    const relevant: number[] = [];
    for (let n = 0; n < rounds; n++) {
      for (const p of learners) {
        const at = performance.now();
        const next = await call<NextItemResponse>(p.secret, "GET", `/next?language=${language}`);
        times.push(performance.now() - at);
        const { item, exercise } = next;
        const key = `s:${item.key}`;
        const pick = chooseGap(item, exercise?.masks ?? [], learnerTarget(next.learner.rating.r), next.lately, rng);
        assert.ok(pick, "the browser finds a gap in the sentence it is sent");
        if (n === 0) starts.push(next.learner.rating.r);
        if (pick.far <= S.nearMask) near++;
        if ("mask" in pick) known++;
        const id = "mask" in pick ? pick.mask.id : maskId(pick.gap);
        const place = "mask" in pick ? pick.mask : pick.gap;
        assert.ok(!rejected.has(`${key}|${id}`), "a rejected mask came back");
        assert.ok(!p.given.slice(-Math.min(S.recentWindow, sentences / 2)).includes(key), "a sentence came back too soon");
        assert.ok(!p.played.includes(`${key}|${id}`), "a mask came back within the window");
        p.given.push(key);
        p.played.push(`${key}|${id}`);

        const difficulty = "mask" in pick ? pick.mask.rating.r : gapStart(item.text, language, pick.gap, item.difficulty)!;
        const right = rng() < 1 / (1 + 10 ** ((difficulty - LEVEL) / 400));
        const hintShown = rng() < 0.1;
        const gap = checkGap(item.text, language, place.start, place.end);
        assert.ok(gap.ok);
        const res = await call<AttemptResponse>(p.secret, "POST", "/attempts", {
          ...("mask" in pick ? { exercise: key, mask: id } : { item: { kind: item.kind, key: item.key }, proposal: pick.gap }),
          answer: right ? gap.answers[0] : "zzzzzzzz", try: 1, hintShown,
        });
        if (hintShown && right) draws++;
        else if (right && n > 60) wins.push(res.learner.after.r - res.learner.before.r);
        if (!right && rng() < 0.3) {
          await call(p.secret, "POST", `/attempts/${res.attempt}/contest`, { reason: "alternative" });
          rejected.add(`${key}|${id}`);
          failed++;
        }
      }
      if (n % 40 === 39) {
        const all = (await (await db.query(aql`FOR e IN exercises FILTER e.language == ${language} RETURN e`)).all()) as ExerciseDoc[];
        const count = (target: number) => all.reduce((sum, e) => sum + e.masks.filter((m) => !isRejected(m) && inRange(m.rating.r, target)).length, 0) / sentences;
        relevant.push([0, 100, 200, 300].reduce((sum, x) => sum + count(x), 0) / 4);
      }
    }
    times.sort((a, b) => a - b);
    t.diagnostic(
      `${sentences} sentences, ${3 * rounds} rounds: ${Math.round((near / (3 * rounds)) * 100)} % in the range, ${known} on a stored mask, ${draws} draws, ${failed} rejected; ` +
      `relevant masks per sentence ${relevant.map((x) => x.toFixed(3)).join(", ")}; a win ${(wins.reduce((a, b) => a + b, 0) / wins.length).toFixed(1)}; ` +
      `next: median ${times[times.length >> 1]!.toFixed(0)} ms, 95 % under ${times[Math.floor(times.length * 0.95)]!.toFixed(0)} ms`,
    );
    assert.deepEqual(starts, [300, 300, 300]);
    assert.ok(near / (3 * rounds) > 0.8 && failed > 0 && draws > 0);
    assert.ok(relevant.every((x, i) => i === 0 || x > relevant[i - 1]!), `${relevant}`);
  }

  await t.test("a sentence without a gap, rated by its voters near the target, comes first, and its gap starts around that rating", async () => {
    const language = "fr-be";
    const target = learnerTarget(300);
    const voters = { 7: target + 85, 8: target + 40, 9: target + 95 };
    for (const [address, difficulty] of Object.entries(voters))
      await db.collection("sentenceVersions").save({ _key: `voted.${language}.${address}`, corpus: "voted", language, address: Number(address), difficulty, versions: [] });
    const { secret } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const next = () => call<NextItemResponse>(secret, "GET", `/next?language=${language}`);
    const first = await next();
    assert.deepEqual([first.item.origin?.address, first.item.difficulty, first.exercise], [8, voters[8], null]);

    const pick = chooseGap(first.item, [], target, first.lately, rng)!;
    assert.ok("gap" in pick && inRange(gapStart(first.item.text, language, pick.gap, first.item.difficulty)!, target));
    const res = await call<AttemptResponse>(secret, "POST", "/attempts", { item: { kind: "segment", key: first.item.key }, proposal: pick.gap, answer: "zzzz", try: 1, hintShown: false });
    assert.equal(res.mask.before.r, gapStart(first.item.text, language, pick.gap, voters[8]), "the server starts the gap where the browser placed it");

    // Later votes move the sentence, never a gap already played; a sentence that has one is no longer among those without.
    const stored = await db.collection("exercises").document(`s:${first.item.key}`);
    await db.collection("sentenceVersions").update(`voted.${language}.8`, { difficulty: target + 10 });
    const { secret: other } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const second = await call<NextItemResponse>(other, "GET", `/next?language=${language}`);
    assert.equal(second.item.origin?.address, 7, "the next one within 90 points");
    assert.deepEqual(await db.collection("exercises").document(`s:${first.item.key}`), stored);
  });

  await t.test("with a plugin named, every sentence is one of its own, and one it cannot play is refused", async () => {
    for (const [id, n, visibility] of [["mine", 5, "public"], ["others", 200, "public"], ["shut", 5, "private"]] as const)
      await writeCorpus(db, {
        manifest: {
          format: 1, id, title: id, summary: "s", citation: "c", version: "1.0.0", sourceLanguage: "fr-ch", addresses: n,
          plugin: { id: `p-${id}`, title: id, summary: "s", visibility, price: null }, files: { "fr-ch": "fr-ch.jsonl" },
        },
        lines: new Map([["fr-ch", lines(n, false)]]),
      }, { ownerDID: `did:plc:${"a".repeat(24)}`, certified: true, now: "2026-12-26T00:00:00.000Z" });
    // The list of corpora is read once in a while: one that starts now has these.
    const app = learnRoutes(db, { unlimited: true });
    const ask = async <T>(path: string, body?: unknown): Promise<T> => {
      const r = await app.request(path, { method: body ? "POST" : "GET", headers: { [LEARNER_SESSION_HEADER]: secret }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      assert.ok(r.ok, `${path}: ${r.status}`);
      return (await r.json()) as T;
    };
    const { secret } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const from = async (rounds: number, plugin?: string) => {
      const drawn: string[] = [];
      for (let i = 0; i < rounds; i++) {
        const { item, exercise, lately } = await ask<NextItemResponse>(`/next?language=fr-ch${plugin ? `&plugin=${plugin}` : ""}`);
        const pick = chooseGap(item, exercise?.masks ?? [], 100, lately, rng);
        assert.ok(pick);
        await ask("/attempts", { ...("mask" in pick ? { exercise: `s:${item.key}`, mask: pick.mask.id } : { item: { kind: item.kind, key: item.key }, proposal: pick.gap }), answer: "zzzz", try: 1 });
        drawn.push(item.origin!.corpus);
      }
      return drawn;
    };
    assert.ok((await from(12)).includes("others"));
    // Fewer sentences than the rounds: they come round again, and never another plugin's.
    assert.deepEqual([...new Set(await from(15, "p-mine"))], ["mine"]);
    const status = async (q: string) => (await app.request(`/next?${q}`, { headers: { [LEARNER_SESSION_HEADER]: secret } })).status;
    assert.deepEqual(await Promise.all(["language=fr-ch&plugin=p-shut", "language=fr-ch&plugin=nobody", "language=fr&plugin=p-mine"].map(status)), [404, 404, 404]);
  });

  await t.test("a miss gives a second try with the translation: found then, no points; missed again, the level goes down and the gap's up", async () => {
    const { secret } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const s = (await (await db.query(aql`
      FOR s IN segments FILTER s.language == "fr-ca" AND DOCUMENT("exercises", CONCAT("s:", s._key)) == null LIMIT 1 RETURN s`)).next()) as { _key: string; text: string };
    const pick = chooseGap({ text: s.text, language: "fr-ca" }, [], 100, [], rng)!;
    assert.ok("gap" in pick);
    const cut = checkGap(s.text, "fr-ca", pick.gap.start, pick.gap.end);
    assert.ok(cut.ok);
    const send = (answer: string, second: boolean, skipped?: boolean) =>
      call<AttemptResponse>(secret, "POST", "/attempts", { item: { kind: "segment", key: s._key }, proposal: pick.gap, answer, try: second ? 2 : 1, hintShown: second, hintLanguage: second ? "en" : null, retry: !second, ...(skipped !== undefined && { skipped }) });
    const stored = async () => (await db.collection("exercises").document(`s:${s._key}`, { graceful: true })) as ExerciseDoc | null;

    const first = await send("?", false);
    assert.deepEqual([first.verdict, first.score, first.solution, first.stored, await stored()], ["retry", null, null, false, null]);
    assert.equal((await app.request(`/attempts/${first.attempt}/contest`, { method: "POST", headers: { [LEARNER_SESSION_HEADER]: secret }, body: JSON.stringify({ reason: "guess" }) })).status, 409, "the round is not over");
    const found = await send(cut.answers[0]!, true);
    assert.deepEqual([found.verdict, found.score, found.learner.after, found.stored], ["correct", null, found.learner.before, false]);

    await send("zzzz", false);
    const missed = await send("zzzz", true);
    assert.deepEqual([missed.verdict, missed.score, missed.solution, missed.stored], ["wrong", 0, cut.answers[0], true]);
    assert.ok(missed.learner.after.r < missed.learner.before.r && missed.mask.after.r > missed.mask.before.r);
    assert.equal((await stored())!.masks[0]!.relevance, 1);
    const again = await send(cut.answers[0]!, true);
    assert.deepEqual([again.learner.after, again.mask.after], [again.learner.before, again.mask.before]);
    assert.equal((await stored())!.masks[0]!.relevance, 0, "found with the translation: less relevant");
    const half = await send(cut.answers[0]!, true, false);
    assert.deepEqual([half.verdict, half.score], ["correct", 0.5]);
    assert.ok(half.learner.after.r > half.learner.before.r && half.mask.after.r < half.mask.before.r);
    const after = (await stored())!.masks[0]!;
    assert.deepEqual([after.relevance, after.plays, after.correct], [0, 2, 0], "tried first: says nothing of the gap");
  });

  await t.test("what each reason does to the gap, the sentence and the level", async () => {
    const { secret } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const segments = (await (await db.query(aql`
      FOR s IN segments FILTER s.language == "fr-ca" AND DOCUMENT("exercises", CONCAT("s:", s._key)) == null SORT s.origin.address LIMIT 20 RETURN s`)).all()) as { _key: string; text: string }[];
    const exercise = async (key: string) => (await db.collection("exercises").document(`s:${key}`, { graceful: true })) as ExerciseDoc | null;
    const level = async () => (await call<LearnerView>(secret, "GET", "/me")).languages["fr-ca"]?.rating.r;
    const rounds = async () => (await call<RatingHistoryResponse>(secret, "GET", "/me/history?language=fr-ca")).rounds;
    const gapOf = (s: { text: string }, not: string[]) => {
      for (let i = 0; i < 200; i++) {
        const pick = chooseGap({ text: s.text, language: "fr-ca" }, [], 100, [], rng);
        if (pick && "gap" in pick && !not.includes(maskId(pick.gap))) return pick.gap;
      }
      throw new Error("no gap");
    };
    const play = async (s: { _key: string; text: string }, right: boolean, { hintShown = false, not = [], who = secret }: { hintShown?: boolean; not?: string[]; who?: string } = {}) => {
      const gap = gapOf(s, not);
      const cut = checkGap(s.text, "fr-ca", gap.start, gap.end);
      assert.ok(cut.ok);
      const before = await level();
      const res = await call<AttemptResponse>(who, "POST", "/attempts", { item: { kind: "segment", key: s._key }, proposal: gap, answer: right ? cut.answers[0] : "zzzzzzzz", try: 1, hintShown });
      return { ...res, before };
    };
    const say = (attempt: string, body: unknown, who = secret) => call<ContestResponse>(who, "POST", `/attempts/${attempt}/contest`, body);
    const kept = async (attempt: string) => ((await db.collection("attempts").document(attempt)) as AttemptDoc).contested!;
    const status = async (attempt: string, body: unknown) => (await app.request(`/attempts/${attempt}/contest`, { method: "POST", headers: { [LEARNER_SESSION_HEADER]: secret }, body: JSON.stringify(body) })).status;
    let n = 0;
    await play(segments[n++]!, true);

    for (const reason of CONTEST_REASONS) {
      // Lost: recorded; the gap fails and the round is taken back, but for the translation.
      let s = segments[n++]!;
      let r = await play(s, false);
      let curve = await rounds();
      let said = await say(r.attempt, { reason });
      const gone = reason !== "translation";
      assert.deepEqual([said.scope, said.takenBack], [gone ? "mask" : "none", gone], reason);
      assert.equal((await exercise(s._key))!.masks[0]!.state, gone ? "failed" : "trial", reason);
      assert.ok(Math.abs((await level())! - (gone ? r.before! : r.learner.after.r)) < 1e-6, reason);
      assert.equal(await rounds(), gone ? curve - 1 : curve);
      assert.equal((await kept(r.attempt)).reason, reason);
      assert.equal(await status(r.attempt, { reason }), 409, "once a round");

      // Won: the points stay, and the round on the curve.
      s = segments[n++]!;
      r = await play(s, true);
      curve = await rounds();
      if (reason === "alternative") {
        assert.equal(await status(r.attempt, { reason }), 409);
        continue;
      }
      said = await say(r.attempt, { reason });
      assert.equal(said.takenBack, false);
      assert.equal((await exercise(s._key))!.masks[0]!.state, gone ? "failed" : "trial", reason);
      assert.ok(Math.abs((await level())! - r.learner.after.r) < 1e-6);
      assert.equal(await rounds(), curve);
      assert.equal((await kept(r.attempt)).stands, true);
    }

    // Lost with nothing left to take it back: the gap goes, the level stays.
    let s = segments[n++]!;
    let r = await play(s, false);
    assert.equal((await say(r.attempt, { reason: "guess", keep: true })).takenBack, false);
    assert.ok(Math.abs((await level())! - r.learner.after.r) < 1e-6);
    assert.equal((await exercise(s._key))!.masks[0]!.state, "failed");

    // Found with the translation, the gap was not stored: contested, it is, so that it cannot come back.
    s = segments[n++]!;
    r = await play(s, true, { hintShown: true });
    assert.equal(await exercise(s._key), null);
    await say(r.attempt, { reason: "translation" });
    assert.equal(await exercise(s._key), null);
    r = await play(s, true, { hintShown: true });
    assert.equal((await say(r.attempt, { reason: "misplaced" })).scope, "mask");
    const stored = (await exercise(s._key))!;
    assert.deepEqual(stored.masks.map((m) => [m.id, m.state, m.contested]), [[r.maskId, "failed", 1]]);
    // Another gap of the same sentence, reported by the same person: the gap goes, the sentence stays.
    const not = [r.maskId];
    r = await play(s, true, { not });
    assert.equal((await say(r.attempt, { reason: "sentence" })).scope, "mask");
    assert.ok(!(await exercise(s._key))!.excluded);
    assert.ok(!(await db.collection("itemExclusions").documentExists(`s:${s._key}`)));
    // Somebody else reports one more, and the sentence leaves. A translation or another answer never counts.
    not.push(r.maskId);
    const { secret: who } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    for (const reason of ["translation", "alternative"] as const) {
      r = await play(s, false, { not, who });
      assert.notEqual((await say(r.attempt, { reason }, who)).scope, "item");
      not.push(r.maskId);
    }
    r = await play(s, true, { not, who });
    assert.equal((await say(r.attempt, { reason: "sentence" }, who)).scope, "item");
    assert.equal((await exercise(s._key))!.excluded, true);
    assert.ok(await db.collection("itemExclusions").documentExists(`s:${s._key}`));

    // A sentence removed before stays so, whoever reports it next.
    assert.equal((await app.request("/attempts", { method: "POST", headers: { [LEARNER_SESSION_HEADER]: secret }, body: JSON.stringify({ item: { kind: "segment", key: s._key }, proposal: gapOf(s, not), answer: "zzz", try: 1 }) })).status, 409);

    // From a page loaded before today, and a reason nobody knows.
    r = await play(segments[n++]!, false);
    assert.equal(await status(r.attempt, { reason: "ugly" }), 400);
    assert.equal((await say(r.attempt, { reason: "unfit" })).takenBack, true);
  });

  await t.test("a level saved without an answer, by older rules, is the new learner's; one played is kept", async () => {
    const { secret, learner } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const old = { rating: { r: 200, rd: 350, vol: 0.06 }, recent: [] };
    await db.collection("learners").update(learner, { languages: {
      fr: { ...old, plays: 0, lastPlayedAt: null },
      "fr-ca": { ...old, plays: 3, lastPlayedAt: new Date().toISOString() },
    } });
    const { languages } = await call<LearnerView>(secret, "GET", "/me");
    assert.deepEqual([languages.fr!.rating.r, languages["fr-ca"]!.rating.r], [300, 200]);
    for (const [language, r] of [["fr", 300], ["fr-ca", 200]] as const)
      assert.equal((await call<NextItemResponse>(secret, "GET", `/next?language=${language}`)).learner.rating.r, r);
  });

  await t.test("a session belongs to an account that says so, and its levels weigh in one account's votes only", async () => {
    const [ana, bob] = ["b", "c"].map((c) => `did:plc:${c.repeat(24)}`) as [string, string];
    // Stands in for the signature check, which has its own tests.
    const accounts = { verify: async (word: string | undefined, method: string) => {
      if (!word?.startsWith(`${method} `)) throw new AccountError(401, "no");
      return word.slice(method.length + 1);
    } } as unknown as AccountVerifier;
    const own = learnRoutes(db, { unlimited: true, accounts });
    const { secret, learner } = await call<LearnerSessionResponse>("", "POST", "/sessions");
    const ask = async (verb: string, did?: string, as: string | null = secret, method: string = ACCOUNT_METHODS.linkLearner) =>
      own.request("/me/account", { method: verb, headers: { ...(as && { [LEARNER_SESSION_HEADER]: as }), ...(did && { authorization: `${method} ${did}` }) } });
    const query: Parameters<typeof levelOf>[0] = async <T,>(q: Parameters<Parameters<typeof levelOf>[0]>[0]) => (await db.query<T>(q)).all();
    const level = (did: string) => levelOf(query, did, "fr");
    await db.collection("learners").update(learner, { languages: { fr: { rating: { r: 640.4, rd: 90, vol: 0.06 }, plays: 40, lastPlayedAt: "2026-12-24T00:00:00.000Z", recent: [] } } });
    assert.equal(await level(ana), null);
    assert.equal((await ask("PUT")).status, 401);
    assert.equal(((await (await ask("PUT", ana)).json()) as LearnerView).did, ana);
    assert.equal(await level(ana), 640);
    await ask("PUT", ana);
    assert.equal(await level(ana), 640, "said again: nothing changes");
    // Lent to another account: to confirm again by exercises.
    await ask("PUT", bob);
    assert.deepEqual([await level(ana), await level(bob)], [null, null]);
    const [st] = await query<{ unconfirmed: number; rating: { r: number }; plays: number }>(aql`RETURN DOCUMENT("learners", ${learner}).languages.fr`);
    assert.deepEqual([st!.unconfirmed, st!.rating.r, st!.plays], [S.confirmRounds, 640.4, 40], "the level itself is kept");
    // Settled for Bob, then back to Ana: the same again.
    const settle = () => db.collection("learners").update(learner, { languages: { fr: { unconfirmed: 0 } } });
    await settle();
    assert.equal(await level(bob), 640);
    await ask("PUT", ana);
    assert.deepEqual([await level(ana), await level(bob)], [null, null]);
    // A session that had left an account before ADR-0032: that one takes it back as it was, another one does not.
    for (const [who, r] of [[ana, 640], [bob, null]] as const) {
      await settle();
      await db.collection("learners").update(learner, { did: null, leftAccount: ana, named: ana, board: ana });
      assert.equal(await level(who), null);
      await ask("PUT", who);
      assert.equal(await level(who), r);
      const [old] = await query<unknown[]>(aql`FOR l IN learners FILTER l._key == ${learner} RETURN [l.did, l.leftAccount, l.named, l.board]`);
      assert.deepEqual(old, [who, null, null, null], "one link is left");
    }
    assert.equal((await app.request("/me/account", { method: "PUT", headers: { [LEARNER_SESSION_HEADER]: secret } })).status, 404, "without a verifier, no such route");
  });
});
