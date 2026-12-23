// Rounds played through the routes, as the browser plays them, on a scratch database: only when
// ROUNDS_TEST_DB names one, which must not exist. CI has no ArangoDB.
//
//   ROUNDS_TEST_DB=leksis_rounds_test node --env-file=.env --import tsx --test src/learning/rounds.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkGap, chooseGap, gapStart, inRange, isRejected, LEARNER_SESSION_HEADER, learnerTarget, LEARNING_SETTINGS as S,
  type AttemptResponse, type CorpusLine, type ExerciseDoc, type LearnerSessionResponse, type NextItemResponse,
} from "@leksis/types";
import { aql, Database } from "arangojs";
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
  for (const [id, language, n] of [["small", "fr", 60], ["large", "fr-ca", 2000]] as const) {
    await writeCorpus(db, {
      manifest: {
        format: 1, id, title: id, summary: "s", citation: "c", version: "1.0.0", sourceLanguage: language, addresses: n,
        plugin: { id: `p-${id}`, title: id, summary: "s", visibility: "public", price: null }, files: { [language]: `${language}.jsonl` },
      },
      lines: new Map([[language, lines(n, id === "large")]]),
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
});
