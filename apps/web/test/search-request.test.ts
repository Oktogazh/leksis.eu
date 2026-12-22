import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchSearch, RateLimitedError, startSearch } from "../src/lib/search-request.ts";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const refusal = (retryAfterMs: number) =>
  new Response(JSON.stringify({ error: "rate limited", retryAfterMs }), { status: 429 });

/** Answers each call with the next response, and records the addresses asked. */
function stub(...responses: Response[]): string[] {
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    return responses.shift() ?? new Response("{}");
  }) as typeof fetch;
  return asked;
}

test("a refusal is waited out and retried once", async () => {
  const asked = stub(refusal(10), new Response("{}"));
  assert.equal((await fetchSearch("/a")).status, 200);
  assert.equal(asked.length, 2);
});

test("a second refusal surfaces", async () => {
  const asked = stub(refusal(5), refusal(5), new Response("{}"));
  await assert.rejects(fetchSearch("/a"), RateLimitedError);
  assert.equal(asked.length, 2);
});

test("a search replaced while waiting is not retried", async () => {
  const asked = stub(refusal(20));
  const controller = new AbortController();
  const pending = assert.rejects(fetchSearch("/a", controller.signal));
  await sleep(5);
  controller.abort();
  await pending;
  await sleep(30);
  assert.deepEqual(asked, ["/a"]);
});

test("a search replaced at once is never sent, and the last one answers", async () => {
  const asked = stub();
  const found: string[] = [];
  const run = (url: string) =>
    startSearch(
      (signal) => fetchSearch(url, signal).then(() => url),
      (answer) => found.push(answer),
      () => assert.fail("no failure expected"),
    );
  run("/a")();
  run("/b");
  await sleep(10);
  assert.deepEqual(asked, ["/b"]);
  assert.deepEqual(found, ["/b"]);
});
