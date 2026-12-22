// The synchronisation of practice days (src/lib/practice.ts) against an in-memory PDS: no round may
// be lost or counted twice, whatever happens to the connection or on another device.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { LEKSIS_PRACTICE_COLLECTION, practiceDate, shiftPracticeDate, type LeksisPracticeRecord } from "@leksis/types";

const KEY = "leksis.practice.v1";
const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) },
});
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
console.error = () => undefined; // Failures are provoked here.
const P = await import("../src/lib/practice");

type Op = "list" | "get" | "put" | "delete";
/** `down`: nothing arrives. `lost`: it arrives, its answer does not. `twice`: the browser sends it again. */
type Trouble = "down" | "lost" | "twice" | undefined;
const failure = (error: string) => Object.assign(new Error(error), { error });

class FakePds {
  records = new Map<string, { cid: string; value: LeksisPracticeRecord }>();
  puts = 0;
  trouble: (op: Op) => Trouble = () => undefined;
  private n = 0;

  store(date: string, value: LeksisPracticeRecord) {
    this.records.set(date, { cid: `c${++this.n}`, value });
  }
  /** Another device adds rounds to a day. */
  elsewhere(date: string, rounds: number) {
    const now = this.records.get(date)?.value;
    const createdAt = new Date(Date.UTC(2020, 0, 1) + ++this.n * 1000).toISOString();
    this.store(date, { $type: LEKSIS_PRACTICE_COLLECTION, date, lessons: now?.lessons ?? [], rounds: (now?.rounds ?? 0) + rounds, createdAt });
  }
  rounds = () => [...this.records.values()].reduce((sum, r) => sum + r.value.rounds, 0);

  agent(): Agent {
    const fail = (t: Trouble) => {
      if (t === "down" || t === "lost") throw failure("Unreachable");
    };
    const repo = {
      listRecords: async ({ cursor }: { cursor?: string }) => {
        fail(this.trouble("list"));
        const from = Number(cursor ?? 0);
        const all = [...this.records].sort((a, b) => b[0].localeCompare(a[0]));
        const records = all.slice(from, from + 100).map(([date, r]) => ({ uri: `at://did/${LEKSIS_PRACTICE_COLLECTION}/${date}`, ...r }));
        return { data: { records, cursor: from + 100 < all.length ? String(from + 100) : undefined } };
      },
      getRecord: async ({ rkey }: { rkey: string }) => {
        fail(this.trouble("get"));
        const found = this.records.get(rkey);
        if (!found) throw failure("RecordNotFound");
        return { data: found };
      },
      putRecord: async ({ rkey, record, swapRecord }: { rkey: string; record: LeksisPracticeRecord; swapRecord: string | null }) => {
        const t = this.trouble("put");
        if (t === "down") fail(t);
        if ((this.records.get(rkey)?.cid ?? null) !== swapRecord) throw failure("InvalidSwap");
        this.puts++;
        this.store(rkey, record);
        if (t === "twice") throw failure("InvalidSwap");
        fail(t);
      },
      applyWrites: async ({ writes }: { writes: { rkey: string }[] }) => {
        const t = this.trouble("delete");
        if (t === "down") fail(t);
        for (const w of writes) this.records.delete(w.rkey);
        fail(t);
      },
    };
    return { com: { atproto: { repo } } } as unknown as Agent;
  }
}

const today = practiceDate(new Date());
const shown = () => Object.values(P.practiceView().days).reduce((sum, d) => sum + d.rounds, 0);
let pds: FakePds;
const connect = async (did = "did:a") => {
  P.connectPractice(pds.agent(), did);
  await P.syncPractice();
};
const only = (op: Op, trouble: Trouble) => {
  pds.trouble = (o) => (o === op ? trouble : undefined);
};

beforeEach(async () => {
  P.connectPractice(null, null);
  await P.syncPractice();
  stored.set(KEY, "{}");
  pds = new FakePds();
});

test("nothing is written before the learner agrees, nor after a refusal", async () => {
  P.noteRound();
  await connect();
  P.noteRound();
  await P.syncPractice();
  assert.equal(P.practiceView().place, "ask");
  P.choosePractice("refused");
  P.noteRound();
  await P.syncPractice();
  assert.equal(pds.puts, 0);
  assert.equal(shown(), 3);
});

test("the browser's days go to the account once", async () => {
  P.noteRound();
  P.noteLesson("fluens", "1", true);
  await connect();
  P.choosePractice("agreed");
  await P.syncPractice();
  await P.syncPractice();
  assert.equal(pds.puts, 1);
  assert.deepEqual(pds.records.get(today)!.value.lessons, [{ plugin: "fluens", lesson: "1", listened: true }]);
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().unsaved], [1, 1, false]);
});

test("an account that has records has already agreed, and its day is added to", async () => {
  pds.elsewhere(today, 5);
  P.noteRound();
  await connect();
  assert.equal(P.practiceView().place, "agreed");
  assert.deepEqual([pds.rounds(), shown()], [6, 6]);
});

test("another device writing between the reading and the writing loses nothing", async () => {
  pds.elsewhere(today, 5);
  await connect();
  P.noteRound();
  let first = true;
  pds.trouble = (op) => {
    if (op === "put" && first) {
      first = false;
      pds.elsewhere(today, 10);
    }
    return undefined;
  };
  await P.syncPractice();
  assert.deepEqual([pds.rounds(), shown()], [16, 16]);
});

for (const trouble of ["lost", "down", "twice"] as const)
  for (const later of [0, 4])
    test(`a save that ends "${trouble}" counts once, with ${later} rounds from another device after it`, async () => {
      pds.elsewhere(today, 5);
      await connect();
      P.noteRound();
      let first = true;
      pds.trouble = (op) => {
        if (op !== "put" || !first) return undefined;
        first = false;
        return trouble;
      };
      await P.syncPractice();
      assert.equal(P.practiceView().failed, trouble !== "twice");
      if (later && trouble !== "down") pds.elsewhere(today, later);
      P.noteRound();
      await P.syncPractice();
      await P.syncPractice();
      const expected = 7 + (trouble === "down" ? 0 : later);
      assert.deepEqual([pds.rounds(), shown(), P.practiceView().failed], [expected, expected, false]);
    });

test("a round answered while the day is being saved goes with the next save", async () => {
  pds.elsewhere(today, 1);
  await connect();
  P.noteRound();
  pds.trouble = (op) => {
    if (op === "put") {
      pds.trouble = () => undefined;
      P.noteRound();
    }
    return undefined;
  };
  await P.syncPractice();
  assert.deepEqual([pds.rounds(), shown()], [2, 3]);
  await P.syncPractice();
  assert.deepEqual([pds.rounds(), shown()], [3, 3]);
});

test("logged out the grid still shows; its new days join the account, never another one", async () => {
  pds.elsewhere(today, 2);
  await connect();
  P.connectPractice(null, null);
  P.noteRound();
  assert.equal(shown(), 3);
  await connect();
  assert.deepEqual([pds.rounds(), shown()], [3, 3]);
  pds = new FakePds();
  await connect("did:b");
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().place], [0, 0, "ask"]);
});

for (const trouble of [undefined, "lost", "down"] as const)
  test(`withdrawing brings every day back to the browser, even if a deletion ends "${trouble}"`, async () => {
    for (let i = 0; i < 130; i++) pds.elsewhere(shiftPracticeDate(today, -i), i);
    await connect();
    P.noteRound();
    const all = shown();
    let deletions = 0;
    pds.trouble = (op) => (op === "delete" && ++deletions === 2 ? trouble : undefined);
    if (trouble) {
      await assert.rejects(P.withdrawPractice());
      await P.syncPractice();
      assert.equal(shown(), all);
    }
    await P.withdrawPractice();
    await P.syncPractice();
    assert.deepEqual([pds.records.size, shown(), P.practiceView().place], [0, all, "refused"]);
    P.choosePractice("agreed");
    await P.syncPractice();
    assert.deepEqual([pds.rounds(), shown()], [all, all]);
  });

test("with its server down, an account is not asked anything and nothing is lost", async () => {
  only("list", "down");
  P.noteRound();
  await connect();
  assert.deepEqual([P.practiceView().place, shown()], ["loading", 1]);
});
