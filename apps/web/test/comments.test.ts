// Comments on their way (src/lib/comments.ts): seen at once, one record whatever fails, then the API's.
import { mock, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { parseCommentRecord, type CommentView } from "@leksis/types";

const storage = () => {
  const m = new Map<string, string>();
  return { value: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) } };
};
Object.defineProperty(globalThis, "localStorage", storage());
Object.defineProperty(globalThis, "sessionStorage", storage());

const api = { comments: [] as CommentView[], state: "unknown", calls: 0 };
globalThis.fetch = (async (url: string) => {
  api.calls++;
  const uri = new URL(url, "https://leksis.test").searchParams.get("uri");
  return new Response(JSON.stringify(uri ? { contributions: [{ uri, state: api.state }] } : { comments: api.comments, total: api.comments.length }));
}) as typeof fetch;
const { commentsOf, deleteComment, loadComments, sendComment } = await import("../src/lib/comments");

const ANA = "did:plc:ana";
const records = new Map<string, unknown>();
let lost = false;
const agent = { com: { atproto: { repo: {
  putRecord: async ({ rkey, record }: { rkey: string; record: unknown }) => {
    records.set(rkey, record);
    if (lost) throw Object.assign(new Error("fetch failed"), { status: 1 });
  },
  deleteRecord: async ({ rkey }: { rkey: string }) => void records.delete(rkey),
} } } } as unknown as Agent;
const about = { corpus: "inv", address: 1, language: "en", text: "Dog." };
const thread = { corpus: "inv", language: "gv", address: 1, did: ANA, owner: null };
const texts = () => commentsOf(thread)?.comments.map((c) => c.text);
const pass = async (ms: number) => {
  mock.timers.tick(ms);
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

test("a comment: written once, shown at once, then read from the API, and withdrawn", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  assert.equal(commentsOf(thread), null);
  assert.equal(api.calls, 0, "nothing is asked before it is opened");
  await loadComments(thread);
  assert.deepEqual(texts(), []);

  lost = true;
  await assert.rejects(sendComment(agent, ANA, thread, " Why?\n\n\n\nBecause. ", about));
  assert.deepEqual(texts(), []);
  lost = false;
  await sendComment(agent, ANA, thread, "Why?\n\nBecause.", about);
  assert.equal(records.size, 1, "the answer was lost, not the record");
  assert.ok(parseCommentRecord([...records.values()][0]));
  assert.deepEqual(texts(), ["Why?\n\nBecause."]);

  await pass(1_500);
  assert.deepEqual(texts(), ["Why?\n\nBecause."], "the API has not heard of it");
  const uri = commentsOf(thread)!.comments[0]!.uri;
  Object.assign(api, { state: "indexed", comments: [{ uri, author: ANA, text: "From the API.", createdAt: "2026-12-23T00:00:00Z" }] });
  await pass(2_000);
  assert.deepEqual(texts(), ["From the API."]);

  await deleteComment(agent, ANA, uri);
  await loadComments(thread);
  assert.deepEqual([texts(), records.size], [[], 0], "gone at once, even while the API still serves it");

  // Hidden before its author's page heard of it: it does not stay on their screen.
  Object.assign(api, { comments: [] });
  await sendComment(agent, ANA, thread, "Rude.", about);
  assert.deepEqual(texts(), ["Rude."]);
  await pass(1_500);
  assert.deepEqual(texts(), []);
});
