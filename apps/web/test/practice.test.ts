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

test("what is done after logging out never goes to someone else who connects", async () => {
  pds.elsewhere(today, 2);
  await connect();
  P.connectPractice(null, null);
  for (let i = 0; i < 5; i++) P.noteRound();
  const first = pds;
  pds = new FakePds();
  pds.elsewhere(today, 1);
  await connect("did:b");
  assert.deepEqual([pds.rounds(), shown(), P.practiceView().place], [1, 1, "agreed"]);
  pds = first;
  await connect();
  assert.deepEqual([pds.rounds(), shown()], [7, 7]);
});

test("the days of a browser nobody had connected go to the first account, even one that refuses", async () => {
  P.noteRound();
  await connect();
  P.choosePractice("refused");
  pds = new FakePds();
  pds.elsewhere(today, 1);
  await connect("did:b");
  assert.deepEqual([pds.rounds(), shown()], [1, 1]);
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

test("levels are written only once agreed to, and then once", async () => {
  mine = played("a", 3);
  P.noteRound();
  await connectAll();
  assert.deepEqual([P.practiceView().place, pds.progress], ["ask", null]);
  P.choosePractice("agreed");
  await P.syncPractice();
  await P.syncPractice();
  assert.deepEqual([rounds(pds.progress?.value), pds.progressPuts, pds.puts], [3, 1, 1]);
  assert.deepEqual([P.practiceView().progress, P.practiceView().progressSaved], ["agreed", true]);
});

test("someone who agreed to the days alone is asked again before their levels are written", async () => {
  mine = played("a", 3);
  await connect();
  P.choosePractice("agreed");
  // As the version before this one left it.
  const s = JSON.parse(stored.get(KEY)!);
  delete s.accounts["did:a"].progress;
  stored.set(KEY, JSON.stringify(s));
  P.noteRound();
  await connectAll();
  assert.deepEqual([P.practiceView().progress, pds.progress, pds.rounds()], ["ask", null, 1]);
  P.chooseProgress("refused");
  P.noteRound();
  await P.syncPractice();
  assert.deepEqual([P.practiceView().place, P.practiceView().progress, pds.progress, pds.rounds()], ["agreed", "refused", null, 2]);
  P.chooseProgress("agreed");
  await P.syncPractice();
  assert.equal(rounds(pds.progress!.value), 3);
});

test("a second device takes up the record without being asked, and adds its own rounds", async () => {
  elsewhere(played("b", 40));
  mine = played("a", 3);
  await connectAll();
  assert.deepEqual([rounds(mine), rounds(pds.progress!.value), P.practiceView().place], [43, 43, "agreed"]);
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

test("removed from the account: nothing goes back without asking, here or on another device", async () => {
  mine = played("a", 3);
  P.noteRound();
  await connectAll();
  P.choosePractice("agreed");
  await P.syncPractice();
  await P.withdrawPractice();
  await P.syncPractice();
  assert.deepEqual([pds.progress, pds.records.size, P.practiceView().place, P.practiceView().progressSaved], [null, 0, "refused", false]);
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.equal(rounds(pds.progress!.value), 3);
  // Another device removes everything.
  pds.progress = null;
  pds.records.clear();
  P.noteRound();
  await P.syncPractice(false);
  await P.syncPractice();
  assert.deepEqual([pds.progress, P.practiceView().place], [null, "ask"]);
});

// ---- whose levels ------------------------------------------------------------------------------

/** What the server is told: whose session this is, or that no session is the account's. */
let told: string[];
let refuses = false;
/** What it knows: these levels weigh in the account's votes. */
let weighs = false;
/** What it is told about the name the owners of courses see, and whether they see it. */
let named: string[] = [];
let inView = false;
const connectOwner = async () => {
  const say = (word: string) => async () => {
    if (refuses) throw new Error("no answer");
    told.push(`${word}, ${pds.progress ? "record there" : "record gone"}`);
  };
  P.connectPractice(pds.agent(), "did:a", async (_did, record) => (mine = mergeProgress(mine, record ?? NO_PROGRESS)), false, {
    link: async (before) => { if (refuses) return null; if (before && !weighs) return "gone"; await say("link")(); weighs = true; return "done"; },
    unweigh: async () => { await say("unweigh")(); weighs = false; },
    unlink: async () => { await say("unlink")(); inView = weighs = false; },
    show: async (before) => { if (refuses) return null; if (before && !inView) return "gone"; named.push("show"); inView = true; return "done"; },
    hide: async () => { if (refuses) throw new Error("no answer"); named.push("hide"); inView = false; },
  });
  await P.syncPractice();
};
const account = () => (JSON.parse(stored.get(KEY)!) as { accounts: Record<string, { detach?: true; weighing?: string }> }).accounts["did:a"]!;

test("the levels weigh in votes for those who agreed to the notice that says so, and for nobody else", async () => {
  [mine, told] = [played("a", 3), []];
  P.noteRound();
  await connectOwner();
  assert.deepEqual([told, P.practiceView().weighing], [[], "browser"]);
  P.choosePractice("agreed");
  await P.syncPractice(false);
  assert.ok(told.length > 0 && told.every((x) => x === "link, record there"), told.join());
  // As v0.40.0 left it, its notice having said nothing of votes: still saved, not linked, and asked.
  const s = JSON.parse(stored.get(KEY)!);
  delete s.accounts["did:a"].weighing;
  stored.set(KEY, JSON.stringify(s));
  told = [];
  mine = mergeProgress(mine, played("a", 9));
  await connectOwner();
  assert.deepEqual([told, P.practiceView().progress, P.practiceView().weighing, rounds(pds.progress!.value)], [[], "agreed", "ask", 9]);
  P.chooseWeighing("refused");
  await P.syncPractice();
  assert.deepEqual([told, P.practiceView().weighing, P.practiceView().progress], [["unweigh, record there"], "refused", "agreed"], "for every device");
  told = [];
  P.chooseWeighing("agreed");
  await P.syncPractice(false);
  assert.ok(told.length > 0 && !told.some((x) => x.startsWith("unlink")));
});

test("\"my votes weigh 1\", after a yes: that alone is taken back, on every device, until the server has heard it", async () => {
  [mine, told, named, inView, weighs] = [played("a", 3), [], [], false, false];
  P.noteRound();
  await connectOwner();
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.deepEqual([weighs, inView], [true, true]);
  told = [];
  refuses = true;
  P.chooseWeighing("refused");
  await P.syncPractice();
  assert.deepEqual([weighs, P.practiceView().weighing], [true, "refused"]);
  refuses = false;
  await P.syncPractice();
  await P.syncPractice();
  assert.deepEqual([told, weighs], [["unweigh, record there"], false], "once");
  assert.deepEqual([P.practiceView().progress, P.practiceView().progressSaved, P.practiceView().naming, inView], ["agreed", true, "agreed", true], "the rest stays");
  // A change of mind, then taken back from another device: this one does not link it again.
  P.chooseWeighing("agreed");
  await P.syncPractice();
  assert.equal(weighs, true);
  weighs = false;
  told = [];
  await P.syncPractice();
  await P.syncPractice();
  assert.deepEqual([told, weighs, P.practiceView().weighing, P.practiceView().naming], [[], false, "refused", "agreed"]);
});

test("a second device follows the record without its levels weighing before it is asked", async () => {
  [mine, told] = [played("a", 3), []];
  elsewhere(played("b", 40));
  await connectOwner();
  assert.deepEqual([told, P.practiceView().progress, P.practiceView().weighing], [[], "agreed", "ask"]);
});

test("removing starts with whose levels they are; without an answer nothing is lost, and it is asked again", async () => {
  [mine, told] = [played("a", 3), []];
  P.noteRound();
  await connectOwner();
  P.choosePractice("agreed");
  await P.syncPractice();
  told = [];
  refuses = true;
  await assert.rejects(P.withdrawPractice());
  assert.ok(pds.progress, "still there, and so is the button that removes it");
  await P.syncPractice();
  assert.equal(account().detach, true);
  refuses = false;
  await P.syncPractice();
  assert.deepEqual([told, account().detach], [["unlink, record there"], undefined], "by itself");
  await P.withdrawPractice();
  await P.syncPractice();
  assert.deepEqual([told.length, pds.progress, P.practiceView().weighing], [2, null, "browser"]);
});

test("removed from another device: this one says so too, until the server has heard it", async () => {
  [mine, told] = [played("a", 3), []];
  P.noteRound();
  await connectOwner();
  P.choosePractice("agreed");
  await P.syncPractice();
  told = [];
  pds.progress = null;
  pds.records.clear();
  refuses = true;
  await P.syncPractice();
  assert.deepEqual([P.practiceView().place, account().detach], ["ask", true]);
  refuses = false;
  await connectOwner();
  await P.syncPractice();
  assert.deepEqual([told, account().detach], [["unlink, record gone"], undefined], "once");
  // Agreed to again: linked again, and nothing left to undo.
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.ok(told.slice(1).every((x) => x.startsWith("link")) && told.length > 1);
});

test("the owners of courses see a name after a yes to the notice that says so, and no other yes", async () => {
  [mine, told, named, inView] = [played("a", 3), [], [], false];
  P.noteRound();
  await connectOwner();
  assert.deepEqual([named, P.practiceView().naming], [[], "browser"]);
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.deepEqual([inView, P.practiceView().naming], [true, "agreed"]);
  // As v0.40.0 left it, or a later answer about votes alone.
  const s = JSON.parse(stored.get(KEY)!);
  for (const k of ["naming", "named", "weighing"]) delete s.accounts["did:a"][k];
  stored.set(KEY, JSON.stringify(s));
  [named, inView] = [[], false];
  await connectOwner();
  P.chooseWeighing("agreed");
  await P.syncPractice();
  assert.deepEqual([named, P.practiceView().naming, P.practiceView().weighing], [[], "ask", "agreed"]);
  // No, without an answer from the server: said until it is heard.
  refuses = true;
  P.chooseNaming("refused");
  await P.syncPractice();
  assert.equal(P.practiceView().naming, "refused");
  refuses = false;
  await P.syncPractice();
  await P.syncPractice();
  assert.deepEqual(named, ["hide"]);
  P.chooseNaming("agreed");
  await P.syncPractice();
  assert.equal(inView, true);
});

test("a name taken away elsewhere is not given back; removing one's progress takes it too", async () => {
  [mine, told, named, inView] = [played("a", 3), [], [], false];
  P.noteRound();
  await connectOwner();
  P.choosePractice("agreed");
  await P.syncPractice();
  [named, inView] = [[], false];
  await P.syncPractice();
  assert.deepEqual([named, inView, P.practiceView().naming, P.practiceView().weighing], [[], false, "refused", "agreed"]);
  P.chooseNaming("agreed");
  await P.syncPractice();
  assert.equal(inView, true);
  await P.withdrawPractice();
  await P.syncPractice();
  assert.deepEqual([inView, P.practiceView().naming], [false, "browser"]);
  // Agreed to again, after the notice was shown again.
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.deepEqual([inView, P.practiceView().naming], [true, "agreed"]);
});

test("days alone, removed from another device: nothing goes back without asking", async () => {
  mine = NO_PROGRESS;
  P.noteLesson("fluens", "1", false);
  await connectAll();
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.deepEqual([pds.records.size, pds.progress], [1, null]);
  pds.records.clear();
  P.noteRound();
  await P.syncPractice(false);
  await P.syncPractice();
  assert.deepEqual([pds.records.size, P.practiceView().place], [0, "ask"]);
  P.choosePractice("agreed");
  await P.syncPractice();
  assert.deepEqual([pds.rounds(), P.practiceView().place], [1, "agreed"]);
});

test("a removal under way, or cut short, on another device: nothing is written, and the days left do not count as agreement", async () => {
  mine = played("a", 3);
  pds.elsewhere(shiftPracticeDate(today, -1), 4);
  elsewhere(played("b", 40));
  await connectAll();
  // The other device has deleted the progress record, not the days yet.
  pds.progress = null;
  P.noteRound();
  const puts = pds.puts;
  await P.syncPractice(false);
  P.noteRound();
  await P.syncPractice();
  assert.deepEqual([pds.puts - puts, pds.progress, P.practiceView().place], [0, null, "ask"]);
  // Agreed to again on the other device.
  elsewhere(played("b", 41));
  await P.syncPractice();
  assert.equal(P.practiceView().place, "agreed");
});

test("a record that cannot be read is left as it is, and the days are still saved", async () => {
  pds.progress = { cid: "x", value: { $type: LEKSIS_PROGRESS_COLLECTION, languages: "?" } as unknown as LeksisProgressRecord };
  mine = played("a", 3);
  P.noteRound();
  await connectAll();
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
  P.noteRound();
  await connectAll();
  assert.equal(pds.progress, before, "neither cut nor replaced");
  assert.deepEqual([pds.rounds(), P.practiceView().progressTooLarge, P.practiceView().failed], [1, true, false]);
  assert.equal(mine.courses.length, 3, "the learner session has it all");
  pds.limit = 1_000_000;
  await P.syncPractice();
  assert.deepEqual([lessonsSaved(), P.practiceView().progressTooLarge], [3000, false]);
});
