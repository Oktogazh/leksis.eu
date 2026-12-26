import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { COMMENT_MAX_BYTES, COMMENT_MAX_GRAPHEMES, commentRecord, parseCommentRecord, parseSegmentRecord, parseVoteRecord, ratingRecord, RATINGS, SEGMENT_MAX_BYTES, SEGMENT_MAX_GRAPHEMES, segmentRecord, segmentTextProblem, voteRecord } from "@leksis/types";

const renders = { corpus: "flores200", address: 12, language: "en", text: "Hello.", url: "https://example.org", label: "dev 12" };

test("what the builders write, the parsers read", () => {
  const s = segmentRecord({ text: "  Demad\u0065\u0301. ", language: "BR", renders });
  assert.equal(s.text, "Demad\u00e9.");
  assert.equal(s.language, "br");
  assert.equal("replaces" in s, false);
  // The link and the label are for other readers: Leksis has its own.
  const kept = { corpus: "flores200", address: 12, language: "en", text: "Hello." };
  assert.deepEqual(parseSegmentRecord(s), { ...s, renders: kept });
  const v = voteRecord({ language: "br", renders, text: "A", vote: "against" });
  assert.deepEqual(parseVoteRecord(v), { ...v, renders: kept });
  assert.equal(parseVoteRecord(s), null);
  assert.equal(parseSegmentRecord(v), null);
});

test("texts that cannot be a segment", () => {
  for (const [text, problem] of [
    ["", "empty"], ["   ", "empty"], ["\u200b", "empty"], ["a\nb", "not-one-line"], ["a\u202eb", "forbidden-characters"], ["a\u0000b", "forbidden-characters"],
    ["a".repeat(SEGMENT_MAX_GRAPHEMES + 1), "too-long"], ["e" + "\u0301".repeat(30_000), "too-long"], ["\ud800", "forbidden-characters"],
    ["a".repeat(SEGMENT_MAX_GRAPHEMES), null], ["→", null], ["می‌خواهم", null], ["🇧🇷", null],
  ] as const) assert.equal(segmentTextProblem(text), problem, JSON.stringify(text.slice(0, 20)));
});

test("malformed and hostile records are not records", () => {
  const good = segmentRecord({ text: "Demat.", language: "br", renders }) as unknown as Record<string, unknown>;
  const bad: Record<string, unknown>[] = [
    { ...good, text: 5 }, { ...good, text: " Demat." }, { ...good, text: "x".repeat(100_000) }, { ...good, language: "breton" }, { ...good, language: "und" },
    { ...good, language: ["br"] }, { ...good, renders: null }, { ...good, renders: { ...renders, corpus: "../x" } }, { ...good, renders: { ...renders, corpus: "a.b" } },
    { ...good, renders: { ...renders, address: 1.5 } }, { ...good, renders: { ...renders, address: "12" } }, { ...good, renders: { ...renders, address: 0 } },
    { ...good, renders: { ...renders, text: "" } }, { ...good, replaces: 3 }, { ...good, replaces: "\ud800" }, { ...good, createdAt: "yesterday" }, { ...good, $type: "eu.leksis.entry" },
  ];
  for (const r of bad) assert.equal(parseSegmentRecord(r), null, JSON.stringify(r).slice(0, 200));
  for (const v of [null, 3, "x", [], {}]) assert.deepEqual([parseSegmentRecord(v), parseVoteRecord(v)], [null, null]);
  const vote = voteRecord({ language: "br", renders, text: "A", vote: "for" });
  for (const over of [{ vote: "maybe" }, { vote: undefined }, { text: undefined }, { text: "" }, { text: 3 }]) assert.equal(parseVoteRecord({ ...vote, ...over }), null, JSON.stringify(over));
});

test("a former vote is a vote for the text it preferred, and says nothing against the other", () => {
  const former = { $type: "eu.leksis.vote", language: "br", renders, preferred: "A", over: "B", createdAt: "2026-12-23T00:00:00.000Z" };
  for (const r of [former, { ...former, over: undefined }]) {
    const read = parseVoteRecord(r)!;
    assert.deepEqual([read.text, read.vote, "over" in read, "preferred" in read], ["A", "for", false, false]);
  }
  for (const bad of [{ ...former, over: "A" }, { ...former, over: 3 }, { ...former, preferred: "" }]) assert.equal(parseVoteRecord(bad), null);
});

test("comments: several lines, plain text, nothing else", () => {
  const c = commentRecord({ text: " One <b>line</b>\r\n\n \n\nhttps://example.org\tx ", language: "GV", about: renders });
  assert.equal(c.text, "One <b>line</b>\n\nhttps://example.org x");
  assert.deepEqual(parseCommentRecord(c), { ...c, about: { corpus: "flores200", address: 12, language: "en", text: "Hello." } });
  assert.equal(parseCommentRecord({ ...c, text: "a\n\n\n\nb " })?.text, "a\n\nb");
  assert.ok(parseCommentRecord({ ...c, text: "x".repeat(COMMENT_MAX_GRAPHEMES) }));
  for (const over of [
    { text: "x".repeat(COMMENT_MAX_GRAPHEMES + 1) }, { text: "e" + "\u0301".repeat(COMMENT_MAX_BYTES) }, { text: "\n" }, { text: "\u200b" }, { text: "a\u202eb" }, { text: "a\u0000" },
    { text: 3 }, { text: ["a"] }, { language: "manx" }, { about: null }, { about: { ...renders, corpus: "a.b" } }, { about: { ...renders, address: -1 } }, { createdAt: "now" }, { $type: "eu.leksis.segment" },
  ]) assert.equal(parseCommentRecord({ ...c, ...over }), null, JSON.stringify(over).slice(0, 80));
  assert.deepEqual([parseSegmentRecord(c), parseVoteRecord(c)], [null, null]);
});

test("the lexicons say the same as the code", async () => {
  type Limits = { maxLength?: number; maxGraphemes?: number };
  for (const [name, fields] of [["segment", ["text", "replaces"]], ["vote", ["text"]]] as const) {
    const lexicon = JSON.parse(await readFile(new URL(`../../../../lexicons/eu.leksis.${name}.json`, import.meta.url), "utf8")) as { defs: { main: { record: { properties: Record<string, Limits> } } } };
    for (const f of fields) {
      const { maxLength, maxGraphemes } = lexicon.defs.main.record.properties[f]!;
      assert.deepEqual([maxLength, maxGraphemes], [SEGMENT_MAX_BYTES, SEGMENT_MAX_GRAPHEMES], `${name}.${f}`);
    }
  }
  const comment = JSON.parse(await readFile(new URL("../../../../lexicons/eu.leksis.comment.json", import.meta.url), "utf8")) as { defs: { main: { record: { properties: Record<string, Limits> } } } };
  const rating = JSON.parse(await readFile(new URL("../../../../lexicons/eu.leksis.rating.json", import.meta.url), "utf8")) as { defs: { main: { record: { required: string[]; properties: Record<string, { minimum?: number; maximum?: number }> } } } };
  const { required, properties } = rating.defs.main.record;
  assert.deepEqual([properties.stars!.minimum, properties.stars!.maximum, required], [1, RATINGS.stars, Object.keys(ratingRecord("x", 1)).filter((k) => k !== "$type")]);
  assert.deepEqual([comment.defs.main.record.properties.text!.maxLength, comment.defs.main.record.properties.text!.maxGraphemes], [COMMENT_MAX_BYTES, COMMENT_MAX_GRAPHEMES]);
});
