// One's own stars for a course (src/lib/ratings.ts): one record for each course, written over, taken back.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { Agent } from "@atproto/api";
import { courseRating, parseRatingRecord } from "@leksis/types";
import { giveStars, ownStars } from "../src/lib/ratings";

const records = new Map<string, unknown>();
let down = false;
type Where = { repo: string; collection: string; rkey: string };
const at = (w: Where) => {
  if (down) throw new Error("fetch failed");
  return `${w.repo}/${w.collection}/${w.rkey}`;
};
const agent = { com: { atproto: { repo: {
  getRecord: async (w: Where) => {
    const value = records.get(at(w));
    if (!value) throw Object.assign(new Error("none"), { error: "RecordNotFound" });
    return { data: { value } };
  },
  putRecord: async ({ record, ...w }: Where & { record: unknown }) => void records.set(at(w), record),
  deleteRecord: async (w: Where) => void records.delete(at(w)),
} } } } as unknown as Agent;
const ANA = "did:plc:ana";

test("stars given, changed, taken back: one record, whose key is the course's", async () => {
  assert.equal(await ownStars(agent, ANA, "br-kentel"), null);
  for (const stars of [2, 5]) {
    await giveStars(agent, ANA, "br-kentel", stars);
    assert.equal(await ownStars(agent, ANA, "br-kentel"), stars);
  }
  assert.deepEqual([...records.keys()], [`${ANA}/eu.leksis.rating/br-kentel`]);
  assert.equal(parseRatingRecord([...records.values()][0])!.plugin, "br-kentel");
  assert.equal(await ownStars(agent, ANA, "other"), null);
  await giveStars(agent, ANA, "br-kentel", null);
  assert.equal(records.size, 0);
  down = true;
  await assert.rejects(ownStars(agent, ANA, "br-kentel"), "no answer is not 'none'");
});

test("the mean waits for three ratings", () => {
  assert.deepEqual([courseRating(0, 0), courseRating(2, 9), courseRating(3, 13)], [null, { count: 2, mean: null }, { count: 3, mean: 4.3 }]);
});
