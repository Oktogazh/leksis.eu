// Saving in the editor (src/lib/draft-sync.ts) against a server that refuses to overwrite: whatever
// happens to the connection, the page or another tab, no text disappears without a word.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { canonical } from "@leksis/types";

const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
    removeItem: (k: string) => void stored.delete(k),
    key: (i: number) => [...stored.keys()][i] ?? null,
    get length() {
      return stored.size;
    },
  },
});
const { HttpError, OfflineError } = await import("../src/lib/http-error");
type Sync = typeof import("../src/lib/draft-sync");
let page = 0;
/** A module of its own: what a page load, or another tab, is. */
const open = async () => (await import(`../src/lib/draft-sync?page=${++page}`)) as Sync;

type Doc = { text: string };
class Server {
  doc: Doc = { text: "published" };
  saves = 0;
  trouble: "down" | "lost" | "refuse" | null = null;
  hold: Promise<void> | null = null;
  tag = (d = this.doc) => `t:${canonical(d)}`;
  source = (key = "did|p/1") => ({
    key,
    load: async () => {
      if (this.trouble === "down") throw new OfflineError("down");
      return { content: this.doc, tag: this.tag() };
    },
    save: async (content: Doc, from: string) => {
      this.saves++;
      await this.hold;
      if (this.trouble === "down") throw new OfflineError("down");
      if (this.trouble === "refuse") throw new HttpError(400, "misshapen");
      if (canonical(content) !== canonical(this.doc)) {
        if (from !== this.tag()) throw new HttpError(409, "changed", { current: { content: this.doc, tag: this.tag() } });
        this.doc = content;
      }
      if (this.trouble === "lost") throw new OfflineError("lost");
      return this.tag();
    },
    current: (b: unknown) => (b as { current: { content: Doc; tag: string } }).current,
  });
}
const loaded = () => new Promise((r) => setTimeout(r, 5));
let server: Server;
beforeEach(() => {
  stored.clear();
  server = new Server();
});
const start = async (key?: string) => {
  const { DraftSync } = await open();
  const d = new DraftSync<Doc>(server.source(key));
  await loaded();
  return d;
};

test("a change is kept in the browser at once, saved after a pause, and its copy goes", async () => {
  const d = await start();
  assert.deepEqual([d.state.status, d.state.content], ["saved", { text: "published" }]);
  d.change({ text: "a" });
  assert.equal(stored.size, 1);
  assert.equal(await d.flush(), true);
  assert.deepEqual([server.doc.text, d.state.status, stored.size], ["a", "saved", 0]);
});

test("a reload before the save finds the text, and saves it", async () => {
  const d = await start();
  d.change({ text: "unsaved" });
  const again = await start();
  assert.equal(again.state.content!.text, "unsaved");
  await again.flush();
  assert.deepEqual([server.doc.text, stored.size], ["unsaved", 0]);
  assert.equal(await d.flush(), true, "the first page agrees with it");
});

test("a text taken up, then changed, leaves no old copy behind", async () => {
  (await start()).change({ text: "one" });
  const d = await start();
  d.change({ text: "one two" });
  await d.flush();
  assert.deepEqual([server.doc.text, stored.size, (await start()).state.status], ["one two", 0, "saved"]);
});

test("two tabs: the second to save chooses, and nothing is lost either way", async () => {
  for (const keep of [true, false]) {
    server = new Server();
    stored.clear();
    const [a, b] = [await start(), await start()];
    a.change({ text: "A" });
    b.change({ text: "B" });
    await a.flush();
    assert.equal(await b.flush(), false);
    assert.deepEqual([server.doc.text, b.state.status, b.state.content!.text, b.state.other!.content.text], ["A", "conflict", "B", "A"]);
    b.change({ text: "B2" });
    assert.equal(b.state.status, "conflict", "writing on does not settle it");
    // A reload asks again, with the same text.
    const c = await start();
    assert.deepEqual([c.state.status, c.state.content!.text, server.doc.text], ["conflict", "B2", "A"]);
    if (keep) await c.keepMine();
    else c.takeOther();
    assert.deepEqual([c.state.status, c.state.content!.text, server.doc.text, stored.size], ["saved", keep ? "B2" : "A", keep ? "B2" : "A", 0]);
  }
});

test("what is written during a save is saved after it", async () => {
  const d = await start();
  let release = () => undefined as void;
  server.hold = new Promise((r) => (release = r));
  d.change({ text: "a" });
  const first = d.flush();
  d.change({ text: "ab" });
  const second = d.flush();
  release();
  assert.deepEqual([await first, await second], [true, true]);
  assert.deepEqual([server.doc.text, stored.size, d.state.status], ["ab", 0, "saved"]);
});

test("offline: the text stays, also after a reload, and is saved later", async () => {
  const d = await start();
  server.trouble = "down";
  d.change({ text: "offline" });
  assert.equal(await d.flush(), false);
  assert.equal(d.state.status, "offline");
  d.close();
  const again = await start();
  assert.deepEqual([again.state.status, again.state.content!.text], ["offline", "offline"]);
  server.trouble = null;
  assert.equal(await again.flush(), true);
  assert.deepEqual([server.doc.text, stored.size], ["offline", 0]);
  again.close();
});

test("a save whose answer is lost is repeated without a conflict", async () => {
  const d = await start();
  server.trouble = "lost";
  d.change({ text: "x" });
  await d.flush();
  server.trouble = null;
  d.change({ text: "x" });
  assert.equal(await d.flush(), true);
  // Written on before trying again: the server moved, to this writer's own text.
  server.trouble = "lost";
  d.change({ text: "xy" });
  await d.flush();
  server.trouble = null;
  d.change({ text: "xyz" });
  assert.equal(await d.flush(), true);
  assert.equal(server.doc.text, "xyz");
  d.close();
});

test("a refused text stays, says why, and is tried again when it changes", async () => {
  const d = await start();
  server.trouble = "refuse";
  d.change({ text: "bad" });
  await d.flush();
  assert.deepEqual([d.state.status, d.state.message, stored.size], ["refused", "misshapen", 1]);
  server.trouble = null;
  d.change({ text: "good" });
  assert.equal(await d.flush(), true);
});

test("leaving saves, and the next page waits for it; one account's text is not another's", async () => {
  const { DraftSync, unsaved } = await open();
  const d = new DraftSync<Doc>(server.source("alice|p/1"));
  await loaded();
  d.change({ text: "left" });
  assert.deepEqual(unsaved(["alice|p/1", "bob|p/1", "alice|p/11"]), ["alice|p/1"]);
  d.close();
  const next = new DraftSync<Doc>(server.source("alice|p/1"));
  await loaded();
  assert.deepEqual([next.state.status, next.state.content!.text], ["saved", "left"]);
  stored.set("leksis.editor.v1|alice|p/1|z", JSON.stringify({ content: { text: "alice's" }, from: server.tag(), at: 1 }));
  assert.equal((await start("bob|p/1")).state.content!.text, "left");
});
