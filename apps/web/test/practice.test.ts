// The synchronisation of practice days (src/lib/practice.ts) against an in-memory PDS: no round may
// be lost or counted twice, whatever happens to the connection or on another device.
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import {
  LEKSIS_PRACTICE_COLLECTION, LEKSIS_PROGRESS_COLLECTION, mergeProgress, NO_PROGRESS, practiceDate, sameProgress, shiftPracticeDate,
  type LearnerProgress, type LeksisPracticeRecord, type LeksisProgressRecord,
} from "@leksis/types";

const KEY = "leksis.practice.v1";
const stored = new Map<string, string>();
Object.defineProperty(globalThis, "localStorage", {
  value: { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) },
});
Object.defineProperty(globalThis, "navigator", { value: {}, configurable: true });
console.error = () => undefined; // Failures are provoked here.
const P = await import("../src/lib/practice");

type Op = "list" | "get" | "put" | "putProgress" | "delete";
/** `down`: nothing arrives. `lost`: it arrives, its answer does not. `twice`: the browser sends it again. */
type Trouble = "down" | "lost" | "twice" | undefined;
const failure = (error: string) => Object.assign(new Error(error), { error });

class FakePds {
  records = new Map<string, { cid: string; value: LeksisPracticeRecord }>();
  puts = 0;
  /** The progress record, apart from the days. */
  progress: { cid: string; value: LeksisProgressRecord } | null = null;
  progressPuts = 0;
  /** Bytes of JSON one request may hold: 1,000,000 since May 2026, 153,600 before. */
  limit = 1_000_000;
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
      getRecord: async ({ rkey, collection }: { rkey: string; collection: string }) => {
        fail(this.trouble("get"));
        if (collection === LEKSIS_PROGRESS_COLLECTION) {
          if (!this.progress) throw failure("RecordNotFound");
          return { data: this.progress };
        }
        const found = this.records.get(rkey);
        if (!found) throw failure("RecordNotFound");
        return { data: found };
      },
      putRecord: async ({ rkey, collection, record, swapRecord }: { rkey: string; collection: string; record: LeksisPracticeRecord; swapRecord: string | null }) => {
        if (collection === LEKSIS_PROGRESS_COLLECTION) {
          const t = this.trouble("putProgress");
          if (t === "down") fail(t);
          const request = JSON.stringify({ repo: "did:a", collection, rkey, record, swapRecord });
          if (Buffer.byteLength(request) > this.limit) throw Object.assign(failure("PayloadTooLarge"), { status: 413 });
          if ((this.progress?.cid ?? null) !== swapRecord) throw failure("InvalidSwap");
          this.progressPuts++;
          this.progress = { cid: `c${++this.n}`, value: record as unknown as LeksisProgressRecord };
          return fail(t);
        }
        const t = this.trouble("put");
        if (t === "down") fail(t);
        if ((this.records.get(rkey)?.cid ?? null) !== swapRecord) throw failure("InvalidSwap");
        this.puts++;
        this.store(rkey, record);
        if (t === "twice") throw failure("InvalidSwap");
        fail(t);
      },
      deleteRecord: async () => {
        this.progress = null;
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

test("logged in, everything goes to the account without a question; what an older version noted of a refusal is not read", async () => {
  P.noteRound();
  assert.equal(P.practiceView().place, "browser");
  stored.set(KEY, JSON.stringify({ ...JSON.parse(stored.get(KEY)!), accounts: { "did:a": { saved: {}, choice: "refused", progress: "refused", weighing: "refused", naming: "refused", detach: true } } }));
  await connect();
  P.noteRound();
  await P.syncPractice();
  assert.deepEqual([P.practiceView().place, pds.rounds(), shown()], ["account", 2, 2]);
});

test("the browser's days go to the account once", async () => {
  P.noteRound();
  P.noteLesson("fluens", "1", true);
  await connect();
  await P.syncPractice();
  assert.equal(pds.puts, 1);
  assert.deepEqual(pds.records.get(today)!.value.lessons, [{ plugin: "fluens", lesson: "1", listened: true }]);
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().unsaved], [1, 1, false]);
});

test("logged out, then in to an account that has progress already: what was done meanwhile is dropped; said once", async () => {
  const decided: boolean[] = [];
  P.noteRound();
  pds.elsewhere(shiftPracticeDate(today, -3), 4);
  P.connectPractice(pds.agent(), "did:a", null, false, null, (has) => void decided.push(has));
  assert.equal(shown(), 1, "shown as long as the account was not read");
  only("list", "down");
  await P.syncPractice();
  assert.deepEqual([decided, P.practiceView().unsaved], [[], true], "nothing is dropped before the account answered");
  only("list", undefined);
  await P.syncPractice();
  assert.deepEqual([decided[0], pds.rounds(), shown(), P.practiceView().unsaved], [true, 4, 4, false]);
  const kept = JSON.parse(stored.get(KEY)!) as { unsaved: Record<string, unknown> };
  kept.unsaved[""] = { [today]: { rounds: 1, lessons: [] } };
  stored.set(KEY, JSON.stringify(kept));
  await P.syncPractice();
  assert.deepEqual([decided.length, pds.rounds(), P.practiceView().unsaved], [1, 4, true], "done since in a tab that is logged out: left alone");
  kept.unsaved[""] = {};
  stored.set(KEY, JSON.stringify(kept));
  P.connectPractice(null, null, null, true);
  assert.equal(shown(), 0, "logged out, the days of the account leave this browser");
});

test("the account's day is added to", async () => {
  pds.elsewhere(today, 5);
  await connect();
  P.noteRound();
  await P.syncPractice();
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
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().place], [0, 0, "account"]);
});

test("what is done after logging out never goes to someone else who connects", async () => {
  pds.elsewhere(today, 2);
  await connect();
  P.connectPractice(null, null);
  for (let i = 0; i < 5; i++) P.noteRound();
  const first = pds;
  pds = new FakePds();
  pds.elsewhere(today, 1);
  await connect("did:b");
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().place], [1, 1, "account"]);
  pds = first;
  await connect();
  assert.deepEqual([pds.rounds(), shown()], [7, 7]);
});

test("the days of a browser nobody had connected go to the first account alone", async () => {
  P.noteRound();
  await connect();
  pds = new FakePds();
  pds.elsewhere(today, 1);
  await connect("did:b");
  assert.deepEqual([pds.rounds(), shown()], [1, 1]);
});

test("stopping waits for what is under way, then nothing is written; forgetting leaves nothing of the account here", async () => {
  await connect();
  P.noteRound();
  const saving = P.syncPractice();
  await P.stopPractice();
  await saving;
  const puts = pds.puts;
  P.noteRound();
  await P.syncPractice();
  assert.equal(pds.puts, puts);
  P.forgetPractice("did:a");
  assert.equal(shown(), 0);
  assert.deepEqual(JSON.parse(stored.get(KEY)!), { unsaved: {}, accounts: {}, last: null });
});

test("with its server down, nothing is lost, and the page says it", async () => {
  only("list", "down");
  P.noteRound();
  await connect();
  assert.deepEqual([P.practiceView().failed, shown()], [true, 1]);
});

// ---- the progress record ------------------------------------------------------------------------

/** Another device's rounds in a language, or this one's. */
const played = (device: string, rounds: number, rating = 500): LearnerProgress => ({
  ...NO_PROGRESS,
  languages: [{ language: "br", rating, deviation: 80, volatility: 60_000, lastPlayedAt: "2026-12-20T10:00:00.000Z", parts: [{ id: `p${device.repeat(16)}`, rounds, undone: 0 }] }],
});
/** The learner session behind the page. */
let mine: LearnerProgress;
const connectAll = async (did = "did:a") => {
  P.connectPractice(pds.agent(), did, async (_did, record) => (mine = mergeProgress(mine, record ?? NO_PROGRESS)));
  await P.syncPractice();
};
const rounds = (p: LearnerProgress | undefined) => p?.languages[0]?.parts.reduce((sum, x) => sum + x.rounds, 0);
const elsewhere = (p: LearnerProgress) => (pds.progress = { cid: `e${rounds(p)}`, value: { $type: LEKSIS_PROGRESS_COLLECTION, ...p, createdAt: "" } });

test("levels are written, once", async () => {
  mine = played("a", 3);
  P.noteRound();
  await connectAll();
  await P.syncPractice();
  assert.deepEqual([rounds(pds.progress?.value), pds.progressPuts, pds.puts], [3, 1, 1]);
});

test("a second device takes up the record, and adds its own rounds", async () => {
  elsewhere(played("b", 40));
  mine = played("a", 3);
  await connectAll();
  assert.deepEqual([rounds(mine), rounds(pds.progress!.value), P.practiceView().place], [43, 43, "account"]);
  assert.ok(sameProgress(mine, pds.progress!.value));
});

test("another device writing in between, or an answer that never comes, loses nothing", async () => {
  elsewhere(played("b", 40));
  mine = played("a", 3);
  let first = true;
  pds.trouble = (op) => {
    if (op !== "putProgress" || !first) return undefined;
    first = false;
    elsewhere(played("b", 50));
    return undefined;
  };
  await connectAll();
  assert.deepEqual([rounds(mine), rounds(pds.progress!.value)], [53, 53]);
  mine = mergeProgress(mine, played("a", 9));
  only("putProgress", "lost");
  await P.syncPractice();
  only("putProgress", undefined);
  await P.syncPractice();
  assert.deepEqual([rounds(mine), rounds(pds.progress!.value), pds.progressPuts], [59, 59, 2]);
});

test("the server is told whose session it is at every save, whatever becomes of the rest, and no more once logged out", async () => {
  mine = played("a", 3);
  let told = 0;
  P.connectPractice(pds.agent(), "did:a", async () => mine, false, async () => void told++);
  await P.syncPractice(false);
  assert.ok(told >= 1);
  only("list", "down");
  told = 0;
  await P.syncPractice();
  assert.equal(told, 1);
  P.connectPractice(null, null, null, true);
  await P.syncPractice();
  assert.equal(told, 1);
});

test("a record that cannot be read is left as it is, and the days are still saved", async () => {
  pds.progress = { cid: "x", value: { $type: LEKSIS_PROGRESS_COLLECTION, languages: "?" } as unknown as LeksisProgressRecord };
  mine = played("a", 3);
  await connectAll();
  P.noteRound();
  await P.syncPractice();
  assert.deepEqual([pds.progress.cid, pds.rounds()], ["x", 1]);
});

/** Courses all finished; a lesson takes about 70 bytes. */
const finished = (courses: number, lessons = 1000): LearnerProgress => ({
  ...played("a", 3),
  courses: Array.from({ length: courses }, (_, c) => ({
    plugin: `course-${c}`, added: true, changedAt: "2026-12-20T10:00:00.000Z",
    lessons: Array.from({ length: lessons }, (_, i) => ({ lesson: String(i + 1), listened: false, doneAt: "2026-12-20T10:00:00.000Z" })),
  })),
});
const lessonsSaved = () => pds.progress?.value.courses.reduce((sum, c) => sum + c.lessons.length, 0);

test("an account near the size limit: all is saved, and taken up again", async () => {
  mine = finished(14);
  elsewhere(finished(14, 500));
  await connectAll();
  const size = JSON.stringify(pds.progress!.value).length;
  assert.ok(size > 970_000 && size < 1_000_000, String(size));
  assert.deepEqual([lessonsSaved(), P.practiceView().progressTooLarge], [14_000, false]);
  mine = played("a", 3);
  await P.syncPractice();
  assert.ok(sameProgress(mine, pds.progress!.value));
  assert.equal(pds.progressPuts, 1);
});

test("beyond the size limit: the record stays whole, the days are saved, the page says so, until it fits", async () => {
  pds.limit = 150 * 1024;
  elsewhere(finished(2));
  const before = pds.progress;
  mine = finished(3);
  await connectAll();
  P.noteRound();
  await P.syncPractice();
  assert.equal(pds.progress, before, "neither cut nor replaced");
  assert.deepEqual([pds.rounds(), P.practiceView().progressTooLarge, P.practiceView().failed], [1, true, false]);
  assert.equal(mine.courses.length, 3, "the learner session has it all");
  pds.limit = 1_000_000;
  await P.syncPractice();
  assert.deepEqual([lessonsSaved(), P.practiceView().progressTooLarge], [3000, false]);
});
