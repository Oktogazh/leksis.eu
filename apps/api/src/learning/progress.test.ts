// Progress following an account: what a session says of itself, what it takes up, and two devices
// playing apart. No round may be lost or counted twice.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  COURSE_LIMITS, LEARNING_SETTINGS, LEKSIS_PROGRESS_COLLECTION, mergeProgress, NO_PROGRESS, parseProgress, PROGRESS_LIMITS, sameProgress,
  type LearnerDoc, type LearnerProgress, type ProgressLanguage,
} from "@leksis/types";
import { newPart, progressOf, takeUp } from "./progress";

const T = (day: number) => new Date(Date.UTC(2026, 11, day)).toISOString();

/** ArangoDB's `mergeObjects: true`. */
function patched<D>(doc: D, patch: object): D {
  const out = { ...doc } as Record<string, unknown>;
  const object = (v: unknown): v is object => typeof v === "object" && v !== null && !Array.isArray(v);
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) out[k] = object(v) && object(out[k]) ? patched(out[k], v) : v;
  return out as D;
}

/** A device: one learner session, and what it does with the account's record. */
class Device {
  doc: LearnerDoc = { _key: "lSession", secretHash: "hash", did: null, languages: {}, known: [], createdAt: T(1) };
  part = newPart();
  play(language: string, rounds: number, r: number, day: number, rd = 80) {
    const st = this.doc.languages[language];
    this.doc = patched(this.doc, {
      languages: { [language]: { recent: [], ...st, rating: { r, rd, vol: 0.06 }, plays: (st?.plays ?? 0) + rounds, lastPlayedAt: T(day), outcomes: [1] } },
      ...(this.doc.hidden?.includes(language) ? { hidden: this.doc.hidden.filter((x) => x !== language), hiddenAt: { [language]: T(day) } } : {}),
    });
  }
  hide(language: string, day: number) {
    this.doc = patched(this.doc, { hidden: [...(this.doc.hidden ?? []), language], hiddenAt: { [language]: T(day) } });
  }
  course(plugin: string, added: boolean, day: number) {
    const c = this.doc.courses?.[plugin];
    this.doc = patched(this.doc, { courses: { [plugin]: { lastLesson: null, lastOpenedAt: null, lessons: {}, ...c, addedAt: added ? T(day) : null, changedAt: T(day) } } });
  }
  finish(plugin: string, lesson: string, day: number, listened = false) {
    const c = this.doc.courses?.[plugin];
    this.doc = patched(this.doc, { courses: { [plugin]: { lastLesson: lesson, lastOpenedAt: T(day), ...c, lessons: { [lesson]: { openedAt: T(day), listened, doneAt: T(day), played: [] } } } } });
  }
  /** Take up the record; returns what the browser then writes. */
  sync(record: LearnerProgress): LearnerProgress {
    this.doc = patched(this.doc, takeUp(this.doc, this.part, record));
    return mergeProgress(record, progressOf(this.doc, this.part));
  }
  level = (language: string) => {
    const { rating, plays } = this.doc.languages[language]!;
    return [Math.round(rating.r), plays];
  };
}

test("a new device goes on from the level, the courses and the lessons of the account", () => {
  const [phone, desktop] = [new Device(), new Device()];
  phone.play("br", 100, 700, 5);
  phone.course("fluens", true, 5);
  phone.finish("fluens", "1", 6, true);
  phone.hide("uk", 6);
  const record = phone.sync(NO_PROGRESS);
  assert.ok(sameProgress(desktop.sync(record), record), "nothing to write back");
  assert.deepEqual(desktop.level("br"), [700, 100]);
  assert.deepEqual(desktop.doc.hidden, ["uk"]);
  assert.equal(desktop.doc.courses!.fluens!.addedAt, T(5));
  assert.deepEqual(desktop.doc.courses!.fluens!.lessons["1"], { openedAt: T(6), listened: true, doneAt: T(6), played: [] });
  assert.deepEqual(takeUp(desktop.doc, desktop.part, record), {}, "taking it up again changes nothing");
});

test("two devices played apart: every round counts once, however often and in whatever order they meet", () => {
  const [a, b] = [new Device(), new Device()];
  a.play("br", 100, 700, 5);
  let record = a.sync(NO_PROGRESS);
  record = b.sync(record);
  a.play("br", 30, 760, 6);
  b.play("br", 10, 680, 7);
  record = b.sync(record);
  assert.deepEqual(b.level("br"), [680, 110]);
  record = a.sync(record);
  assert.deepEqual(a.level("br"), [740, 140], "nearer the device that played more");
  for (let i = 0; i < 3; i++) record = a.sync(b.sync(record));
  assert.deepEqual([a.level("br"), b.level("br")], [[740, 140], [740, 140]]);
  assert.equal(record.languages[0]!.lastPlayedAt, T(7));
});

test("an answer lost on its way, or a write refused, changes nothing", () => {
  const [a, b] = [new Device(), new Device()];
  a.play("br", 20, 300, 2);
  b.play("br", 20, 400, 2);
  const old = a.sync(NO_PROGRESS);
  // The server took it up, and the record was never written.
  b.sync(old);
  const record = b.sync(old);
  assert.deepEqual([b.level("br"), record.languages[0]!.parts.length], [[350, 40], 2]);
  a.sync(record);
  assert.deepEqual(a.level("br"), [350, 40]);
});

test("a contest is not undone by the copy from before it", () => {
  const [a, b] = [new Device(), new Device()];
  a.play("br", 20, 300, 2);
  const record = a.sync(NO_PROGRESS);
  a.doc = patched(a.doc, { languages: { br: { rating: { r: 330 }, undone: 1 } } });
  const next = a.sync(record);
  assert.deepEqual(a.level("br"), [330, 20]);
  b.sync(next);
  assert.deepEqual(b.level("br"), [330, 20]);
});

test("a language shown again by playing is not hidden again by an older copy", () => {
  const [a, b] = [new Device(), new Device()];
  a.play("uk", 5, 250, 2);
  a.hide("uk", 3);
  const record = a.sync(NO_PROGRESS);
  b.sync(record);
  b.play("uk", 1, 260, 4);
  assert.deepEqual(b.doc.hidden, []);
  const next = b.sync(record);
  assert.deepEqual(b.doc.hidden, []);
  a.sync(next);
  assert.deepEqual(a.doc.hidden, []);
  // Played on a device that never knew it was hidden.
  const [c, d] = [new Device(), new Device()];
  c.play("uk", 5, 250, 2);
  c.hide("uk", 3);
  d.play("uk", 1, 210, 4);
  assert.equal(d.sync(c.sync(NO_PROGRESS)).hidden[0]!.hidden, false);
  // Hidden after the last round: it stays hidden.
  a.hide("uk", 5);
  b.sync(a.sync(next));
  assert.deepEqual(b.doc.hidden, ["uk"]);
});

test("a language hidden before the time was noted stays hidden", () => {
  const a = new Device();
  a.play("uk", 5, 250, 2);
  a.doc = { ...a.doc, hidden: ["uk"] };
  a.sync(a.sync(NO_PROGRESS));
  assert.deepEqual(a.doc.hidden, ["uk"]);
});

test("a course removed on one device is removed on the other, its lessons kept; added again, it is back", () => {
  const [a, b] = [new Device(), new Device()];
  a.course("fluens", true, 2);
  a.finish("fluens", "1", 3);
  let record = b.sync(a.sync(NO_PROGRESS));
  b.finish("fluens", "2", 4);
  b.course("fluens", false, 5);
  record = a.sync(b.sync(record));
  assert.equal(a.doc.courses!.fluens!.addedAt, null);
  assert.deepEqual(Object.keys(a.doc.courses!.fluens!.lessons), ["1", "2"]);
  a.course("fluens", true, 6);
  b.sync(a.sync(record));
  assert.equal(b.doc.courses!.fluens!.addedAt, T(6));
});

test("a course that cannot be added is left alone, and stays in the record", () => {
  const [a, b] = [new Device(), new Device()];
  a.course("secret", true, 2);
  const record = a.sync(NO_PROGRESS);
  const patch = takeUp(b.doc, b.part, record, new Set(["secret"]));
  assert.deepEqual(patch, {});
  assert.ok(sameProgress(mergeProgress(record, progressOf(patched(b.doc, patch), b.part)), record));
});

test("a level taken up is less certain the further it moves this one, and new gaps wait", () => {
  const forged: ProgressLanguage = { language: "br", rating: 3000, deviation: 30, volatility: 60_000, lastPlayedAt: T(9), parts: [{ id: newPart(), rounds: 9_999, undone: 0 }] };
  const a = new Device();
  a.play("br", 50, 400, 2, 60);
  a.sync({ ...NO_PROGRESS, languages: [forged] });
  const st = a.doc.languages.br!;
  assert.deepEqual([st.rating.rd, st.outcomes, st.unconfirmed], [LEARNING_SETTINGS.takenUpRd, [], LEARNING_SETTINGS.confirmRounds]);
  // Two honest devices close to each other lose almost nothing of their certainty.
  const b = new Device();
  b.play("br", 50, 400, 2, 60);
  b.sync({ ...NO_PROGRESS, languages: [{ ...forged, rating: 430, deviation: 60, parts: [{ id: newPart(), rounds: 50, undone: 0 }] }] });
  assert.deepEqual([b.level("br"), b.doc.languages.br!.rating.rd, b.doc.languages.br!.unconfirmed], [[415, 100], 60, 1]);
});

test("the record holds nothing of the session, and only whole numbers", () => {
  const a = new Device();
  a.play("br", 3, 212.345, 2, 301.9);
  a.course("fluens", true, 2);
  const progress = progressOf(a.doc, a.part);
  const text = JSON.stringify(progress);
  assert.ok(!text.includes("lSession") && !text.includes("hash"));
  assert.ok(!/\d\.\d+[,}]/.test(text));
  assert.deepEqual(parseProgress(JSON.parse(text)), progress);
});

test("anything else than progress is refused, whole", () => {
  const good = { languages: [{ language: "br", rating: 1, deviation: 60, volatility: 1, lastPlayedAt: T(1), parts: [] }], hidden: [], courses: [] };
  assert.ok(parseProgress(good));
  const one = (change: object) => ({ ...good, languages: [{ ...good.languages[0], ...change }] });
  for (const bad of [
    null, {}, one({ rating: 5000 }), one({ rating: 1.5 }), one({ deviation: 0 }), one({ language: "not a tag" }), one({ lastPlayedAt: "yesterday" }),
    one({ parts: [{ id: "lSession", rounds: 1, undone: 0 }] }), { ...good, languages: [...good.languages, ...good.languages] },
    { ...good, courses: [{ plugin: "../x", added: true, lessons: [] }] },
  ]) assert.equal(parseProgress(bad), null);
});

/** `n` lessons finished, a minute apart, with names of `width` characters. */
const finished = (n: number, width = 1): LearnerProgress => ({
  ...NO_PROGRESS,
  courses: [{ plugin: "fluens", added: true, changedAt: T(1), lessons: Array.from({ length: n }, (_, i) => ({ lesson: String(i + 1).padStart(width, "0"), listened: false, doneAt: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString() })) }],
});

test("every lesson of the longest course follows the account, one finished by hand at a time", () => {
  assert.equal(PROGRESS_LIMITS.lessons, COURSE_LIMITS.lessons);
  const [phone, desktop] = [new Device(), new Device()];
  const all = finished(COURSE_LIMITS.lessons, 32);
  let record = phone.sync({ ...all, courses: [{ ...all.courses[0]!, lessons: all.courses[0]!.lessons.slice(0, 500) }] });
  for (const { lesson } of all.courses[0]!.lessons.slice(500)) phone.finish("fluens", lesson, 5);
  record = phone.sync(record);
  assert.equal(record.courses[0]!.lessons.length, 1000);
  assert.deepEqual(parseProgress(JSON.parse(JSON.stringify(record))), record, "readable once saved");
  assert.ok(sameProgress(desktop.sync(record), record));
  assert.equal(Object.keys(desktop.doc.courses!.fluens!.lessons).length, 1000);
  // Most of what a server accepted in one request until May 2026 (150 kB).
  assert.ok(JSON.stringify(record).length < 110_000, String(JSON.stringify(record).length));
});

test("more lessons finished than a course may have: the record stays readable, the session keeps all", () => {
  const phone = new Device();
  for (const { lesson, doneAt } of finished(1003).courses[0]!.lessons) {
    phone.doc = patched(phone.doc, { courses: { fluens: { lastLesson: null, lastOpenedAt: null, addedAt: T(1), changedAt: T(1), lessons: { [lesson]: { openedAt: doneAt, listened: false, doneAt, played: [] } } } } });
  }
  const record = phone.sync(NO_PROGRESS);
  assert.ok(parseProgress(record));
  const kept = new Set(record.courses[0]!.lessons.map((l) => l.lesson));
  assert.deepEqual([kept.size, kept.has("3"), kept.has("4"), kept.has("1003")], [1000, false, true, true], "the first ones finished are left out");
  assert.equal(Object.keys(phone.doc.courses!.fluens!.lessons).length, 1003);
  assert.ok(sameProgress(phone.sync(record), record), "nothing to write again");
  assert.deepEqual(takeUp(phone.doc, phone.part, record), {});
  // Another device finished one of those left out, later: this session keeps its own date.
  const other = new Device();
  other.sync(record);
  other.finish("fluens", "1", 9);
  const next = other.sync(record);
  const again = phone.sync(next);
  assert.equal(phone.doc.courses!.fluens!.lessons["1"]!.doneAt, "2026-01-01T00:00:00.000Z");
  assert.ok(sameProgress(phone.sync(again), again) && sameProgress(other.sync(again), again), "both settle");
});

test("the lexicon says the same as the record", async () => {
  const lexicon = JSON.parse(await readFile(join(import.meta.dirname, "../../../../lexicons/eu.leksis.progress.json"), "utf-8"));
  assert.equal(lexicon.id, LEKSIS_PROGRESS_COLLECTION);
  const { languages: l, hidden: h, courses: c } = lexicon.defs.main.record.properties;
  assert.deepEqual(
    [l.maxLength, h.maxLength, c.maxLength, lexicon.defs.course.properties.lessons.maxLength, lexicon.defs.language.properties.parts.maxLength],
    [PROGRESS_LIMITS.languages, PROGRESS_LIMITS.hidden, PROGRESS_LIMITS.courses, PROGRESS_LIMITS.lessons, PROGRESS_LIMITS.parts],
  );
  const a = new Device();
  a.play("br", 3, 212, 2);
  a.hide("uk", 2);
  a.course("fluens", true, 2);
  a.finish("fluens", "1", 2);
  const { languages, hidden, courses } = progressOf(a.doc, a.part);
  const same = (def: string, value: object) => assert.deepEqual(Object.keys(lexicon.defs[def].properties).sort(), Object.keys(value).sort());
  assert.deepEqual(Object.keys(lexicon.defs.main.record.properties), ["languages", "hidden", "courses", "createdAt"]);
  same("language", languages[0]!);
  same("part", languages[0]!.parts[0]!);
  same("hidden", hidden[0]!);
  same("course", courses[0]!);
  same("lesson", courses[0]!.lessons[0]!);
});
