import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { checkGap, chooseGap, gapsByWord, gapStart, graphemes, learnerTarget, pickGap, randomGap, relevanceOf, wordRuns, type Mask } from "@leksis/types";
import { checkProposal, fitsRules, maskId, nextState, reseedUnplayed, scoreAnswer, summarize } from "./masks";
import { mulberry } from "./simulation";

const text = "Мама мила раму.";

test("word runs are cut by spaces and punctuation, and know whether the script spaces its words", () => {
  assert.deepEqual(wordRuns(text, "uk"), [{ start: 0, end: 4, spaced: true }, { start: 5, end: 9, spaced: true }, { start: 10, end: 14, spaced: true }]);
  assert.deepEqual(wordRuns("l'auteur, peut-être", "fr").map((r) => [r.start, r.end]), [[0, 1], [2, 8], [10, 14], [15, 19]]);
  const ja = wordRuns("私は学生です。", "ja");
  assert.equal(ja.length, 1);
  assert.equal(ja[0]!.spaced, false);
  assert.equal(wordRuns("แมวกินปลา", "th")[0]!.spaced, false);
  assert.equal(wordRuns("학교에 갑니다", "ko")[0]!.spaced, true);
});

/** The words of a text, as the exercises cut it. */
const words = (t: string, l: string) => wordRuns(t, l).map((r) => graphemes(t).slice(r.start, r.end).join(""));

test("a word is cut at every character that is not a letter, apostrophes included, except within a letter", () => {
  const cases: [string, string, string[]][] = [
    ["br", "C'hoant", ["C'hoant"]],
    ["br", "ac'hanout", ["ac'hanout"]],
    ["br", "N'eo ket sec'h.", ["N", "eo", "ket", "sec'h"]],
    ["fr", "l'eau", ["l", "eau"]],
    ["fr", "D'accord", ["D", "accord"]],
    ["fr", "jusqu'aujourd'hui", ["jusqu", "aujourd", "hui"]],
    ["fr-ca", "l'eau", ["l", "eau"]],
    ["en", "don't", ["don", "t"]],
    ["uk", "п'ять", ["п", "ять"]],
    ["uz", "bo'lib", ["bo'lib"]],
    ["ca", "col·lecció", ["col", "lecció"]],
    ["fr", "la durée (longueur) des", ["la", "durée", "longueur", "des"]],
    ["it", "dell'acqua, un po' di", ["dell", "acqua", "un", "po", "di"]],
  ];
  for (const [l, t, expected] of cases) {
    assert.deepEqual(words(t, l), expected, `${l} ${t}`);
    for (const other of "’\u02BC\u02BB")
      assert.deepEqual(words(t.replaceAll("'", other), l), expected.map((w) => w.replaceAll("'", other)), `${l} ${t}, ${other}`);
  }
  assert.deepEqual(words("'Mont a ran' 'mat'", "br"), ["Mont", "a", "ran", "mat"], "quotation marks");
  assert.equal(wordRuns("他说'你好'吧", "zh").length, 3, "quotation marks in a script without spaces");
});

test("a gap never cuts c'h, may hide it whole as one letter, and never starts or ends on an apostrophe", () => {
  const t = "Sec’h eo.";
  assert.deepEqual(checkProposal(t, "br", { kind: "word-part", start: 1, end: 5 }), { ok: false, reason: "this gap is a word-minus-first, not a word-part" });
  assert.deepEqual(checkProposal(t, "br", { kind: "letter", start: 2, end: 5 }), { ok: true, answers: ["c’h"] });
  assert.equal(gapStart(t, "br", { start: 2, end: 5 }, null), 0, "it starts as one letter");
  for (const [start, end] of [[2, 3], [2, 4], [3, 4], [3, 5], [4, 5], [1, 3], [0, 4]] as const) assert.equal(fitsRules(t, "br", { start, end }), false, `${start}-${end}`);
  assert.equal(fitsRules("chom", "br", { start: 0, end: 1 }), false, "ch is one letter too");
  assert.equal(fitsRules("chat", "fr", { start: 0, end: 1 }), true, "but two in French");
  for (const [start, end] of [[0, 1], [0, 2], [0, 3], [2, 5]] as const) assert.equal(fitsRules("п'ять", "uk", { start, end }), false, `п'ять ${start}-${end}`);
  assert.deepEqual(checkProposal("п'ять", "uk", { kind: "word-minus-first", start: 3, end: 5 }), { ok: true, answers: ["ть", "ять"] });
  for (const [x, l] of [["C'hoant am eus d'ober ur c’hafe", "br"], ["Aujourd'hui, l'eau", "fr"], ["п'ять м’ячів", "uk"]] as const) {
    for (let i = 0; i < 400; i++) assert.ok(checkProposal(x, l, randomGap(x, l)!).ok);
  }
});

test("no gap holds only an apostrophe, those Unicode counts as letters included", () => {
  for (const [t, l] of [["п\u02BCять", "uk"], ["\u02BBāina", "haw"], ["o\u02BBzbek", "uz"], ["c\u02BChoant", "br"]] as const) {
    const g = graphemes(t);
    const gaps = gapsByWord(t, l).flat();
    assert.ok(gaps.length > 0);
    for (const { gap } of gaps) assert.match(g.slice(gap.start, gap.end).join(""), /[^\u02BB\u02BC]/, t);
  }
  assert.equal(fitsRules("п\u02BCять", "uk", { start: 1, end: 2 }), false, "one stored before");
});

test("an answer may be typed with either apostrophe", () => {
  for (const [stored, typed] of [["c'h", "c’h"], ["c’h", "C'H"]] as const)
    assert.equal(scoreAnswer(m({ kind: "letter", answers: [stored] }), typed, "br", 1, false).verdict, "correct");
});

test("a stored gap the rule no longer allows is not played, and no place is drawn twice", () => {
  const item = { text: "c'hoant", language: "br" };
  const failed = m({ id: "word-minus-first:3-7", start: 3, end: 7, state: "failed" });
  const cut = m({ id: "letter:2-3", kind: "letter", start: 2, end: 3, rating: { r: 0, rd: 100, vol: 0.06 }, state: "proven" });
  for (let i = 0; i < 200; i++) {
    const pick = chooseGap(item, [failed, cut], 0)!;
    assert.ok("gap" in pick && !(pick.gap.start === 3 && pick.gap.end === 7));
  }
});

test("grapheme clusters count as one: combining accent", () => {
  const t = "cafe\u0301 noir";
  assert.deepEqual(checkProposal(t, "fr", { kind: "letter", start: 3, end: 4 }), { ok: true, answers: ["e\u0301"] });
});

test("the characters of a text are the same whatever the platform", () => {
  const cases: [string, string[]][] = [
    ["क्षत्रिय", ["क्ष", "त्रि", "य"]],
    ["ថ្ងៃនេះ", ["ថ្ងៃ", "នេះ"]],
    ["က္ကာ", ["က္က", "ာ"]],
    ["마각", ["마", "각"]],
    ["น้ำ", ["น้ำ"]],
    ["👩🏽‍🚀🇫🇷\r\n.", ["👩🏽‍🚀", "🇫🇷", "\r\n", "."]],
    ["می\u200Cشود", ["م", "ی\u200C", "ش", "و", "د"]],
  ];
  for (const [t, expected] of cases) assert.deepEqual(graphemes(t), expected, t);
  const { Segmenter } = Intl;
  try {
    Reflect.set(Intl, "Segmenter", undefined);
    assert.deepEqual(words("C'hoant 私は", "br"), ["C'hoant", "私は"]);
  } finally {
    Reflect.set(Intl, "Segmenter", Segmenter);
  }
});

test("a script with spaces and one without are cut apart, digits go with what they touch", () => {
  const cut = (t: string) => wordRuns(t, "ja").map((r) => [graphemes(t).slice(r.start, r.end).join(""), r.spaced]);
  assert.deepEqual(cut("NASAの5月G7は"), [["NASA", true], ["の5月", false], ["G7", true], ["は", false]]);
  assert.deepEqual(cut("Tシャツ"), [["T", true], ["シャツ", false]]);
  assert.equal(fitsRules("Tシャツ", "ja", { start: 0, end: 1 }), false, "a whole word");
});

test("every gap of the shipped corpora hides letters only, and never a whole word in a script with spaces", () => {
  const corpora = new URL("../../corpora/", import.meta.url);
  let gaps = 0;
  for (const corpus of ["uk-learning", "br-fluens", "leksis-interface"]) {
    for (const file of readdirSync(new URL(`${corpus}/`, corpora)).filter((f) => f.endsWith(".jsonl"))) {
      const language = file.replace(".jsonl", "");
      for (const line of readFileSync(new URL(`${corpus}/${file}`, corpora), "utf8").trim().split("\n")) {
        const { text: t } = JSON.parse(line) as { text: string };
        const g = graphemes(t);
        const runs = wordRuns(t, language);
        for (const { gap } of gapsByWord(t, language).flat()) {
          gaps++;
          const hidden = g.slice(gap.start, gap.end).join("");
          assert.match(language === "br" ? hidden.replace(/c['’]h/gi, "ch") : hidden, /^[\p{L}\p{M}]+$/u, t);
          const run = runs.find((r) => r.start <= gap.start && gap.end <= r.end)!;
          const left = g.slice(run.start, gap.start).join("") + g.slice(gap.end, run.end).join("");
          assert.ok(!run.spaced || /\p{L}/u.test(left), `${hidden} | ${t}`);
        }
      }
    }
  }
  assert.ok(gaps > 10_000, `${gaps}`);
});

test("longer words are likelier as the level rises", (t) => {
  const item = { text: "Un chat traverse la merveilleuse campagne", language: "fr", difficulty: null };
  const mean = (level: number) => {
    let [seed, letters] = [1, 0];
    const rng = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 4000; i++) {
      const pick = chooseGap({ ...item, difficulty: learnerTarget(level) }, [], learnerTarget(level), [], rng)!;
      assert.ok("gap" in pick);
      const run = wordRuns(item.text, "fr").find((r) => r.start <= pick.gap.start && pick.gap.end <= r.end)!;
      letters += run.end - run.start;
    }
    return letters / 4000;
  };
  const means = [300, 900, 1500].map(mean);
  t.diagnostic(`mean length of the word at levels 300, 900 and 1500: ${means.map((x) => x.toFixed(1)).join(", ")}`);
  assert.ok(means[0]! + 0.5 < means[1]! && means[1]! + 0.5 < means[2]!, `${means}`);
  const two = gapsByWord("la merveilleuse", "fr");
  assert.equal(pickGap(two, () => 0.2, 0)!.letters, 2);
  assert.equal(pickGap(two, () => 0.2, 2)!.letters, 12);
});

test("a gap may sit anywhere in its word but leaves one letter visible", () => {
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-minus-first", start: 6, end: 9 }), { ok: true, answers: ["ила", "мила"] });
  assert.deepEqual(checkProposal(text, "uk", { kind: "word-part", start: 11, end: 13 }), { ok: true, answers: ["ам"] });
  // At a word's edge is allowed again: the frame drawn round the word shows where it starts and ends.
  assert.equal(checkProposal("Вона мала слабшу армію.", "uk", { kind: "word-part", start: 0, end: 2 }).ok, true);
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 10, end: 14 }).ok, false, "the whole word");
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 3, end: 6 }).ok, false, "across a space");
  assert.equal(checkProposal(text, "uk", { kind: "word-part", start: 6, end: 9 }).ok, false, "kind must match the shape");
});

test("a script without spaces hides exactly one character", () => {
  assert.equal(checkProposal("私は学生です。", "ja", { kind: "letter", start: 2, end: 3 }).ok, true);
  assert.equal(checkProposal("私は学生です。", "ja", { kind: "word-part", start: 2, end: 4 }).ok, false);
  for (let i = 0; i < 200; i++) {
    const g = randomGap("月曜日にスタンフォード大学医学部の科学者たちは発表した。", "ja");
    assert.ok(g && g.end - g.start === 1 && g.kind === "letter");
  }
});

test("random gaps always pass the server's check", () => {
  for (const [t, l] of [[text, "uk"], ["cette civilisation est proche de la littérature grecque", "fr"], ["Сьогодні дуже холодно.", "uk"]] as const) {
    for (let i = 0; i < 300; i++) {
      const g = randomGap(t, l)!;
      assert.ok(checkProposal(t, l, g).ok, JSON.stringify(g));
    }
  }
  assert.equal(randomGap("12 3", "fr"), null);
});

test("letter hides one grapheme; out-of-range and punctuation refused", () => {
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 2, end: 3 }).ok, true);
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 14, end: 15 }).ok, false);
  assert.equal(checkProposal(text, "uk", { kind: "letter", start: 40, end: 41 }).ok, false);
  assert.equal(checkProposal(text, "uk", { kind: "bogus" as never, start: 2, end: 3 }).ok, false);
});

test("mask id is deterministic", () => {
  assert.equal(maskId({ kind: "letter", start: 2, end: 3 }), "letter:2-3");
});

const m = (over: Partial<Mask> = {}): Mask => ({
  kind: "word-minus-first", start: 6, end: 9, id: "word-minus-first:6-9", answers: ["ила", "мила"],
  rating: { r: 1000, rd: 350, vol: 0.06 }, plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: "", ...over,
});

test("a new difficulty moves the masks nobody has played, once, and no other", () => {
  const masks = [m({ rating: { r: 1600, rd: 350, vol: 0.06 } }), m({ id: "played", plays: 1, rating: { r: 1590, rd: 340, vol: 0.06 } }), m({ id: "failed", state: "failed" })];
  const moved = reseedUnplayed(text, "uk", masks, 700)!;
  assert.deepEqual(moved[0]!.rating, { r: 767, rd: 350, vol: 0.06 });
  assert.deepEqual(moved.slice(1), masks.slice(1));
  assert.equal(reseedUnplayed(text, "uk", moved, 700), null);
  const old = [m({ start: 0, end: 9 })];
  assert.equal(reseedUnplayed(text, "uk", old, 700), null, "a gap across words, from an older rule, is left alone");
});

test("scoring: right, second try, draw with hint, almost, wrong", () => {
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 1, false), { verdict: "correct", score: 1, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "Мила", "uk", 1, false), { verdict: "correct", score: 1, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 2, false), { verdict: "correct", score: 0.5, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 1, true), { verdict: "correct", score: null, relevance: -1 });
  assert.deepEqual(scoreAnswer(m(), "мило", "uk", 1, false), { verdict: "almost", score: null, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "мило", "uk", 2, false), { verdict: "wrong", score: 0, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "xyz", "uk", 1, true), { verdict: "wrong", score: 0, relevance: 1 });
  // Since 2026-12-24: a miss or a skip shows the translation when there is one, and nothing is "almost" any more.
  for (const typed of ["мило", "xyz", "?"]) {
    assert.deepEqual(scoreAnswer(m(), typed, "uk", 1, false, true), { verdict: "retry", score: null, relevance: 0 });
    assert.deepEqual(scoreAnswer(m(), typed, "uk", 1, false, false), { verdict: "wrong", score: 0, relevance: 0 });
    assert.deepEqual(scoreAnswer(m(), typed, "uk", 2, true, false), { verdict: "wrong", score: 0, relevance: 1 });
  }
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 1, false, true), { verdict: "correct", score: 1, relevance: 0 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 2, true, false, true), { verdict: "correct", score: null, relevance: -1 });
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 2, true, false, false), { verdict: "correct", score: 0.5, relevance: 0 }, "tried and wrong first: half a win");
  assert.deepEqual(scoreAnswer(m(), "ила", "uk", 2, true, false), { verdict: "correct", score: null, relevance: -1 }, "a page that does not say");
  assert.deepEqual(scoreAnswer(m(), "xyz", "uk", 2, true, false, false), { verdict: "wrong", score: 0, relevance: 1 });
  const letter = m({ kind: "letter", answers: ["м"] });
  assert.equal(scoreAnswer(letter, "М", "uk", 1, false).verdict, "correct");
});

test("life cycle: trial → proven; guessed masks fail and never come back", () => {
  assert.equal(nextState(m({ plays: 5, rating: { r: 1000, rd: 150, vol: 0.06 } })), "proven");
  assert.equal(nextState(m({ plays: 5, rating: { r: 1000, rd: 250, vol: 0.06 } })), "trial");
  // Relevance is per round, and wins count for the gap (ADR-0034): 0 or less, and it leaves.
  assert.equal(relevanceOf(m()), null);
  assert.equal(relevanceOf(m({ plays: 7, correct: 5, draws: 3, relevance: -1 })), 0.4);
  assert.equal(nextState(m({ plays: 2, correct: 2, draws: 4, relevance: -4 })), "failed");
  assert.equal(nextState(m({ plays: 3, correct: 3, draws: 3, relevance: -3 })), "failed");
  assert.equal(nextState(m({ plays: 4, correct: 3, draws: 2, relevance: -2 })), "trial");
  assert.equal(nextState(m({ plays: 1, draws: 4, relevance: -4 })), "trial", "too few rounds to say");
  assert.notEqual(nextState(m({ plays: 90, correct: 70, draws: 20, relevance: -10 })), "failed");
  assert.equal(nextState(m({ state: "failed", plays: 50, rating: { r: 1000, rd: 50, vol: 0.06 } })), "failed");
});

test("summary ignores failed masks", () => {
  assert.deepEqual(summarize([m(), m({ state: "failed", rating: { r: 2000, rd: 40, vol: 0.06 } })]), { rating: 1000, rd: 350 });
  assert.deepEqual(summarize([]), { rating: null, rd: null });
});

test("a capital inside a sentence is taken for a name", () => {
  const names = (t: string, l: string) =>
    wordRuns(t, l).filter((r) => r.end - r.start > 1).filter((r) => { const c = checkGap(t, l, r.start, r.start + 1); return c.ok && c.name; }).map((r) => graphemes(t).slice(r.start, r.end).join(""));
  assert.deepEqual(names("Marie a vu Dupont à Rennes. Elle rit. Paul aussi.", "fr"), ["Dupont", "Rennes"], "a sentence's first word is not one");
  assert.deepEqual(names("M. Dupont et J. R. Tolkien dorment.", "fr"), ["Dupont", "Tolkien"], "a short form ends no sentence");
  assert.deepEqual(names("Il dit : « Venez avec Jean-Pierre »", "fr"), ["Jean", "Pierre"], "what is quoted after a colon starts a sentence");
  assert.deepEqual(names("Вона бачила Київ.", "uk"), ["Київ"]);
  assert.deepEqual(names("DÉFENSE DE FUMER", "fr"), [], "all in capitals");
  assert.deepEqual(names("Der Hund sieht die Katze.", "de"), [], "every noun has one");
  assert.deepEqual(names("எனக்கு தமிழ் பிடிக்கும்.", "ta"), [], "no capitals");
});

test("names are hardly ever hidden, by a new gap or a stored one", () => {
  const item = { text: "Hier soir Fitzgerald est venu manger", language: "fr" };
  const at = item.text.indexOf("Fitzgerald");
  const rng = mulberry(5);
  let hits = 0;
  for (let i = 0; i < 4000; i++) {
    const pick = chooseGap(item, [], learnerTarget(400), [], rng)!;
    assert.ok("gap" in pick);
    if (pick.gap.start >= at && pick.gap.start < at + 10) hits++;
  }
  assert.ok(hits > 0 && hits < 200, `${hits} of 4000`);
  const stored = m({ id: "word-part:10-13", kind: "word-part", start: 10, end: 13, plays: 90, rating: { r: 200, rd: 60, vol: 0.06 } });
  assert.ok("gap" in chooseGap(item, [stored], 200, [], rng)!, "the most played gap, when it is on a name, is left aside");
  const name = { text: "Oh Fitzgerald", language: "fr" };
  const alone = Array.from({ length: 40 }, () => chooseGap(name, [], learnerTarget(1200), [], rng)!);
  assert.ok(alone.every((p) => "gap" in p), "a sentence with little else still gives a gap");
});
