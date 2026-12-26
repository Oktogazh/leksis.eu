// Choosing the sentence and its gap (ADR-0022, amendment "choosing the sentence").

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGap, inRange, isRejected, learnerTarget, LEARNING_SETTINGS as S, sentenceTarget } from "@leksis/types";
import { drawSentence, latelyIn, latelyKey, recentLimit, type Draw } from "./draw";
import { arraySentences, freshSentence, mean, mulberry, newPlayer, play, simMask, TEXTS, type SimSentence } from "./simulation";

const item = { text: TEXTS[0]!, language: "fr", difficulty: null };
const draw = (over: Partial<Draw> = {}): Draw => ({ target: 100, recent: [], lately: [], ...over });

test("the most played mask of the range is played, however close the others are", () => {
  const masks = [simMask(100, 3, { plays: 1 }), simMask(160, 4, { plays: 9 }), simMask(100 + S.nearMask + 1, 5, { plays: 50 })];
  const pick = chooseGap(item, masks, 100)!;
  assert.ok("mask" in pick && pick.mask === masks[1]);
});

test("a rejected mask is never played nor made again, and one played lately only when nothing else is left", () => {
  const one = { text: "où", language: "fr", difficulty: 100 }; // two gaps, both starting at 100
  const [a, b] = [simMask(100, 0), simMask(100, 1)];
  const rejected = { ...a, contested: 1 };
  assert.ok(isRejected(rejected) && isRejected({ ...a, state: "failed" }));
  for (let i = 0; i < 30; i++) {
    const pick = chooseGap(one, [rejected], 100)!;
    assert.ok("gap" in pick && pick.gap.start === 1);
  }
  assert.equal(chooseGap(one, [rejected, { ...b, state: "failed" as const }], 100), null);
  const other = chooseGap(one, [a], 100, [a.id])!;
  assert.ok("gap" in other && other.gap.start === 1);
  const again = chooseGap(one, [a, rejected, { ...b, contested: 1 }], 100, [a.id])!;
  assert.ok("mask" in again && again.mask === a);
  const unstored = chooseGap(one, [], 100, ["letter:0-1"])!;
  assert.ok("gap" in unstored && unstored.gap.start === 1, "a gap found with the translation, so not stored");
});

test("a gap somebody else is playing is left to them, and given only when nothing else is", () => {
  const rng = mulberry(4);
  const [a, b] = [simMask(100, 3), simMask(110, 4)];
  const other = chooseGap(item, [a, b], 100, [], rng, [a.id])!;
  assert.ok("mask" in other && other.mask === b);
  const fresh = chooseGap(item, [a, b], 100, [], rng, [a.id, b.id])!;
  assert.ok("gap" in fresh, "both are taken: a new one");
  const one = { text: "où", language: "fr", difficulty: 100 };
  const [first, second] = [simMask(100, 0), simMask(100, 1)];
  const last = chooseGap(one, [first, second], 100, [], rng, [first.id, second.id])!;
  assert.ok("mask" in last, "better than nothing");
  assert.ok("gap" in chooseGap(one, [], 100, [], rng, ["letter:0-1", "letter:1-2"])!);
  const mine = chooseGap(one, [first, second], 100, [first.id], rng, [second.id])!;
  assert.ok("mask" in mine && mine.mask === second, "before one played lately");
  assert.ok("gap" in chooseGap(one, [], 100, ["letter:0-1", "word-minus-first:1-2"], rng)!, "all played lately, none kept");
  for (let i = 0; i < 20; i++) {
    const back = chooseGap(one, [], 100, ["letter:0-1", "word-minus-first:1-2"], rng, ["letter:0-1"])!;
    assert.ok("gap" in back && back.gap.start === 1, "the one nobody else is playing");
  }
});

test("a sentence far from the level gives its closest stored gap", () => {
  const rng = mulberry(4);
  const far = { ...item, difficulty: 1500 };
  const pick = chooseGap(far, [simMask(500, 3)], 100, [], rng)!;
  assert.ok("mask" in pick && pick.far === 400);
  assert.ok("gap" in chooseGap(far, [simMask(3000, 3)], 100, [], rng)!);
});

test("without a relevant mask: a sentence that has none, among those that suit the level", async () => {
  const rng = mulberry(1);
  const world: SimSentence[] = [
    { ...freshSentence(0, 1500), key: "too-hard" },
    { ...freshSentence(1, null), key: "full", masks: [simMask(100, 3), simMask(110, 4)] },
    { ...freshSentence(2, null), key: "far-masks", masks: [simMask(900, 3)] },
    { ...freshSentence(3, null), key: "fresh" },
    { ...freshSentence(4, null), key: "rejected", masks: [simMask(100, 3, { contested: 1, state: "failed" })] },
  ];
  const lately = [latelyKey("s:full", "letter:3-4"), latelyKey("s:full", "letter:4-5")];
  const count: Record<string, number> = {};
  for (let i = 0; i < 600; i++) {
    const { item } = (await drawSentence(arraySentences(world, rng), draw({ lately }), rng))!;
    count[item.key] = (count[item.key] ?? 0) + 1;
  }
  assert.deepEqual(Object.keys(count).sort(), ["far-masks", "fresh", "rejected"]);
  assert.ok(Object.values(count).every((n) => n > 150), JSON.stringify(count));
  const known = await drawSentence(arraySentences(world, rng), draw(), rng);
  assert.equal(known!.item.key, "full", "but a relevant mask comes first");
  const fewest = await drawSentence(arraySentences(world, rng), draw({ lately, recent: ["s:far-masks", "s:fresh", "s:rejected"] }), rng);
  assert.equal(fewest!.item.key, "full", "then the sentence with the fewest");
});

test("then a sentence without a gap, whose rating suits the learner, the closest first; the server gives its gap", async () => {
  const rng = mulberry(3);
  const suits = sentenceTarget(100);
  const world: SimSentence[] = [
    { ...freshSentence(0, suits + S.nearSentence), key: "edge" },
    { ...freshSentence(1, suits - 40), key: "near" },
    { ...freshSentence(2, suits + S.nearSentence + 1), key: "beyond" },
    { ...freshSentence(3, suits + 5), key: "played", masks: [simMask(900, 3)] },
  ];
  const given = async (over: Partial<Draw> = {}) => (await drawSentence(arraySentences(world, rng), draw(over), rng))!;
  for (let i = 0; i < 20; i++) {
    const near = await given();
    assert.ok(near.item.key === "near" && "gap" in near.gap);
    assert.equal((await given({ recent: ["s:near"] })).item.key, "edge", "up to 90 points away");
    assert.equal((await given({ recent: ["s:near", "s:edge"] })).item.key, "played", "then one that has gaps out of the range");
    assert.equal((await given({ recent: ["s:near", "s:edge", "s:played"] })).item.key, "beyond", "91 is too far: the closest there is");
  }
  world.push({ ...freshSentence(5, 700), key: "stored", masks: [simMask(100 + S.nearMask, 3)] });
  assert.equal((await given()).item.key, "stored", "a stored mask in the range comes before");
  const beside = await given({ reserved: [latelyKey("s:stored", "letter:3-4")] });
  assert.equal(beside.item.key, "near", "somebody is playing it, and its sentence is too hard for a new one");
  world.pop();
  world.push({ ...freshSentence(6, suits + 60), key: "shared", masks: [simMask(100, 3)] });
  const shared = await given({ reserved: [latelyKey("s:shared", "letter:3-4")] });
  assert.ok(shared.item.key === "shared" && "gap" in shared.gap, "the same sentence, with a gap of one's own");
  world.pop();
  world.push({ ...freshSentence(5, suits), key: "reported", masks: [simMask(100, 3, { contested: 1, state: "failed" })] });
  assert.equal((await given()).item.key, "reported", "a rejected mask does not count");
});

test("a sentence comes back only when no other can be played, the one given longest ago first", async () => {
  const rng = mulberry(2);
  const world: SimSentence[] = [freshSentence(0, null), freshSentence(1, null), { ...freshSentence(2, null), key: "numbers", text: "12 3" }];
  for (let i = 0; i < 20; i++) {
    const back = await drawSentence(arraySentences(world, rng), draw({ recent: ["s:fresh-1", "s:fresh-0"] }), rng);
    assert.equal(back!.item.key, "fresh-1");
  }
  assert.equal(await drawSentence(arraySentences([world[2]!], rng), draw(), rng), null);
  assert.deepEqual([1, 2, 5, 60, 160, 2000].map(recentLimit), [0, 1, 2, 30, 80, 80]);
  for (const n of [1, 2, 3]) await play([newPlayer(200)], world.slice(0, 2).concat(freshSentence(9, 900)).slice(0, n), 150, rng);
});

test("the masks played lately are read for their own sentence only", () => {
  const { item } = { item: { kind: "segment" as const, key: "a", language: "fr", text: "", origin: null } };
  assert.deepEqual(latelyIn({ lately: ["s:a|letter:0-1", "s:ab|letter:1-2", "e:a|letter:2-3"] }, item), ["letter:0-1"]);
});

/** The masks a learner at each of these targets could be given, per sentence. */
const relevantPerSentence = (world: SimSentence[], targets: number[]) =>
  mean(targets.map((t) => mean(world.map((s) => s.masks.filter((m) => !isRejected(m) && inRange(m.rating.r, t)).length))));

for (const [name, sentences, graded] of [["small corpus", 60, false], ["small graded corpus", 60, true], ["large corpus", 2000, true]] as const) {
  test(`simulation, ${name} of ${sentences}: rejected masks never come back, no sentence returns too soon, relevant masks grow`, async (t) => {
    const rng = mulberry(sentences);
    const world = Array.from({ length: sentences }, (_, i) => freshSentence(i, graded ? rng() * 1200 : null));
    // Levels that every gap of the ungraded corpus can still suit.
    const players = [200, 300, 400, 500, 200, 300, 400, 500].map((level) => newPlayer(level));
    const targets = [200, 300, 400, 500].map(learnerTarget);
    const grown = [relevantPerSentence(world, targets)];
    for (let k = 0; k < 4; k++) {
      await play(players, world, 100, rng, { reject: 0.2 });
      grown.push(relevantPerSentence(world, targets));
    }
    t.diagnostic(`relevant masks per sentence after 0, 100, 200, 300, 400 rounds each: ${grown.map((x) => x.toFixed(3)).join(", ")}`);
    // Over 200 rounds: in one world, 100 may stand still. Six worlds of 2,000 sentences measured on 2026-12-23 gain at each step on average.
    grown.slice(2).forEach((x, i) => assert.ok(x > grown[i]!, `${grown}`));
    assert.ok(grown[1]! > grown[0]!, `${grown}`);

    // The rounds in the order they were played: the players take turns.
    const rejected = new Set<string>();
    let near = 0;
    for (let n = 0; n < 400; n++) for (const p of players) {
      const r = p.log[n]!;
      const id = `${r.sentence}|${r.mask}`;
      assert.ok(!rejected.has(id), `${id} came back`);
      if (r.rejected) rejected.add(id);
      if (inRange(r.rated, learnerTarget(r.before))) near++;
    }
    const limit = recentLimit(sentences);
    let [soonest, soonestMask] = [Infinity, Infinity];
    for (const p of players) p.log.forEach((r, n) => {
      p.log.slice(0, n).forEach((x, before) => {
        if (x.sentence !== r.sentence) return;
        soonest = Math.min(soonest, n - before);
        if (x.mask === r.mask) soonestMask = Math.min(soonestMask, n - before);
      });
    });
    t.diagnostic(`${rejected.size} masks rejected; ${Math.round((near / (400 * players.length)) * 100)} % of the rounds in the range; soonest return of a sentence ${soonest} rounds, of a mask ${soonestMask}`);
    assert.ok(rejected.size > 50);
    assert.ok(soonest > limit, `${soonest}`);
    assert.ok(soonestMask > S.maskWindow, `${soonestMask}`);
  });
}
