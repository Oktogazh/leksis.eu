// An answer the server had no time to keep must not look like one it refuses: the browser drops the
// round on a 409, and sends it again later on a 5xx (apps/web/src/lib/learn-client.ts).

import assert from "node:assert/strict";
import { test } from "node:test";
import { LEARNER_SESSION_HEADER } from "@leksis/types";
import type { Database } from "arangojs";
import { learnRoutes } from "./routes";

const rating = { r: 300, rd: 90, vol: 0.06 };
const exercise = (state: string) => ({
  _key: "s:abc", _rev: "1", item: { kind: "segment", key: "abc" }, language: "br", text: "Bremañ em eus c'hoant deskiñ.", plays: 3,
  masks: [{ id: "word-part:17-21", kind: "word-part", start: 17, end: 21, answers: ["oant"], rating, plays: 3, correct: 2, draws: 0, relevance: 1, state, createdAt: "2026-12-01T00:00:00Z" }],
});

/** A database where somebody else always writes first. */
const crowded = (state: string) =>
  ({
    query: async () => ({ next: async () => ({ _key: "l1", languages: {} }) }),
    collection: (name: string) => ({
      document: async () => (name === "learners" ? { _key: "l1", _rev: "1", languages: {} } : exercise(state)),
      update: async () => {
        throw Object.assign(new Error("conflict"), { errorNum: 1200 });
      },
    }),
    beginTransaction: async () => ({ step: (f: () => unknown) => f(), abort: async () => undefined, commit: async () => undefined }),
  }) as unknown as Database;

const answer = (state: string) =>
  learnRoutes(crowded(state), { unlimited: true }).request("/attempts", {
    method: "POST",
    headers: { [LEARNER_SESSION_HEADER]: "s" },
    body: JSON.stringify({ exercise: "s:abc", mask: "word-part:17-21", answer: "oant", try: 1 }),
  });

test("an exercise too busy to take the answer asks for it again; one no longer played refuses it", async () => {
  const busy = await answer("proven");
  assert.equal(busy.status, 503);
  assert.match(((await busy.json()) as { error: string }).error, /busy/, "not a failure of the database");
  assert.equal((await answer("failed")).status, 409);
});
