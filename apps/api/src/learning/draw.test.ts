// Choosing the sentence and its gap (ADR-0022, amendment "choosing the sentence").

import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseGap, gapStart, inRange, isRejected, learnerTarget, LEARNING_SETTINGS as S } from "@leksis/types";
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

test("a new gap is always in the range when the sentence has one there, and any of those may come", () => {
  const rng = mulberry(4);
  for (const target of [0, 100, 250, 350]) {
    const seen = new Set<string>();
    for (let i = 0; i < 3000; i++) {
      const pick = chooseGap(item, [], target, [], rng)!;
      assert.ok("gap" in pick && inRange(gapStart(item.text, "fr", pick.gap, null)!, target));
      seen.add(`${pick.gap.start}-${pick.gap.end}`);
    }
    let possible = 0;
    for (let start = 0; start < item.text.length; start++) for (let end = start + 1; end <= item.text.length; end++) {
      const at = gapStart(item.text, "fr", { start, end }, null);
      if (at !== null && inRange(at, target)) possible++;
    }
    assert.equal(seen.size, possible, `target ${target}`);
  }
});

test("without a relevant mask: a sentence that has none, among those where a gap in the range can be made", async () => {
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

test("then a sentence without a gap, rated near the target, the closest first; the gap falls in the range", async () => {
  const rng = mulberry(3);
  const world: SimSentence[] = [
    { ...freshSentence(0, 100 + S.nearSentence), key: "edge" },
    { ...freshSentence(1, 100 - 40), key: "near" },
    { ...freshSentence(2, 100 + S.nearSentence + 1), key: "beyond" },
    { ...freshSentence(3, 105), key: "played", masks: [simMask(900, 3)] },
    { ...freshSentence(4, null), key: "unrated" },
  ];
  const given = async (over: Partial<Draw> = {}) => {
    const { item, exercise } = (await drawSentence(arraySentences(world, rng), draw(over), rng))!;
    const pick = chooseGap(item, exercise?.masks ?? [], 100, [], rng)!;
    if ("gap" in pick && item.difficulty !== null) {
      assert.ok(inRange(gapStart(item.text, "fr", pick.gap, item.difficulty)!, 100));
    }
    return item.key;
  };
  for (let i = 0; i < 20; i++) {
    assert.equal(await given(), "near");
    assert.equal(await given({ recent: ["s:near"] }), "edge", "up to 90 points away");
    assert.ok(["beyond", "played", "unrated"].includes(await given({ recent: ["s:near", "s:edge"] })), "91 is too far to come first: then any with a gap in the range");
  }
  world.push({ ...freshSentence(5, 700), key: "stored", masks: [simMask(100 + S.nearMask, 3)] });
  assert.equal(await given(), "stored", "a stored mask in the range comes before");
  world.pop();
  world.push({ ...freshSentence(5, 100), key: "reported", masks: [simMask(100, 3, { contested: 1, state: "failed" })] });
  assert.equal(await given(), "reported", "a rejected mask does not count");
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
