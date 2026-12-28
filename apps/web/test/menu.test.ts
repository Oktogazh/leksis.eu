// The side menu and the lessons: what is shown to whom, and where a learner is in a course.
import { test } from "node:test";
import assert from "node:assert/strict";
import type { LearnerView } from "@leksis/types";
import { addedCourses, chooseCourse, coursePlace } from "../src/lib/course-place";
import { addressFrom } from "../src/lib/course-address";
import { currentEntry, mainEntries } from "../src/lib/menu";
import { ALL_LANGUAGES, editPath, leaderboardsPath, learnLanguagePath, learnersPath, learnPath, lessonPath, normalizeLegacyRoutes, playPath, playPluginPath, pluginPath, previewPath, sectionFromLocation, startCoursePath, storePath, teachPath, translateHomePath, translatePath, versionsPath } from "../src/lib/routes";

function sectionOf(address: string) {
  const url = new URL(address, "https://leksis.test");
  Object.defineProperty(globalThis, "window", { value: { location: { pathname: url.pathname, search: url.search, hash: url.hash } }, configurable: true });
  return sectionFromLocation();
}

test("Learn is in the menu with a course added, or one to add in a language they practise", () => {
  assert.deepEqual(mainEntries(true), ["play", "translate", "learn"]);
  assert.deepEqual(mainEntries(false), ["play", "translate"]);
});

test("the addresses, old and new, and the entry each belongs to", () => {
  const entry = (address: string, added: string[] = []) => currentEntry(sectionOf(address), added);
  assert.deepEqual(sectionOf("/"), { kind: "play", course: null, plugin: null, language: null });
  assert.deepEqual(sectionOf("/?study=br&course=br-fluens"), { kind: "play", course: "br-fluens", plugin: null, language: null });
  assert.deepEqual(sectionOf(playPath("br", "br-fluens")), { kind: "play", course: "br-fluens", plugin: null, language: null });
  assert.deepEqual(sectionOf(playPluginPath("br", "br-fluens")), { kind: "play", course: null, plugin: "br-fluens", language: null });
  assert.deepEqual(sectionOf(learnPath()), { kind: "learn", course: null, language: null });
  assert.deepEqual(sectionOf(learnPath("br-fluens")), { kind: "learn", course: "br-fluens", language: null });
  assert.deepEqual(sectionOf(learnLanguagePath("br")), { kind: "learn", course: null, language: "br" });
  const preview = (page: string, lesson: string | null = null) => ({ kind: "preview", plugin: "br-fluens", page, lesson });
  assert.deepEqual(sectionOf(previewPath("br-fluens")), preview("course"));
  for (const page of ["learn", "practice", "play"] as const) assert.deepEqual(sectionOf(previewPath("br-fluens", page)), preview(page));
  assert.deepEqual(sectionOf(previewPath("br-fluens", "lesson", "kentel-1", 12)), preview("lesson", "kentel-1"));
  assert.equal(entry(previewPath("br-fluens", "learn"), ["br-fluens"]), "teach");
  // The versions, and the same pages on one of them.
  assert.deepEqual(sectionOf(versionsPath("br-fluens")), { kind: "versions", plugin: "br-fluens" });
  assert.deepEqual(sectionOf("/plugins/br-fluens/versions/last"), { kind: "versions", plugin: "br-fluens" });
  assert.deepEqual(sectionOf(previewPath("br-fluens", "course", null, null, 3)), { ...preview("course"), revision: 3 });
  assert.deepEqual(sectionOf(previewPath("br-fluens", "practice", null, null, 12)), { ...preview("practice"), revision: 12 });
  assert.deepEqual(sectionOf(previewPath("br-fluens", "lesson", "kentel-1", 12, 3)), { ...preview("lesson", "kentel-1"), revision: 3 });
  assert.equal(entry(versionsPath("br-fluens"), ["br-fluens"]), "teach");
  assert.deepEqual(sectionOf(learnersPath("br-fluens")), { kind: "learners", plugin: "br-fluens" });
  assert.equal(entry(learnersPath("br-fluens"), ["br-fluens"]), "teach");
  assert.equal(entry(storePath()), "store");
  assert.deepEqual(sectionOf(teachPath()), { kind: "teach" });
  assert.equal(entry(teachPath()), "teach");
  assert.equal(entry(editPath("br-fluens")), "teach");
  // Starting a course is not under /plugins, where every name may be a plugin's.
  assert.deepEqual(sectionOf(startCoursePath()), { kind: "start" });
  assert.equal(entry(startCoursePath()), "teach");
  assert.deepEqual([sectionOf("/new-plugin"), entry("/new-plugin")], [{ kind: "bring" }, "teach"]);
  assert.equal(entry("/plugins/new-course"), "store");
  assert.equal(entry("/plugins/br-fluens"), "store");
  assert.equal(entry("/corpus/flores200"), "store");
  // Translate: its home, and its three pages.
  const none = { corpus: null, sentence: null, fix: false, sent: false };
  assert.deepEqual(sectionOf(translateHomePath("br")), { kind: "translate", tab: null, language: "br", ...none });
  assert.deepEqual(sectionOf(translateHomePath()), { kind: "translate", tab: null, language: null, ...none });
  assert.deepEqual(sectionOf(translatePath("write", "br", null)), { kind: "translate", tab: "write", language: "br", ...none });
  const at = { sentence: { corpus: "br-fluens", address: 12 }, fix: true };
  assert.deepEqual(sectionOf(translatePath("judge", "br", "br-fluens", at)), { kind: "translate", tab: "judge", language: "br", corpus: "br-fluens", ...at, sent: false });
  assert.deepEqual(sectionOf("/translate/br/write?n=br-fluens.0"), { kind: "translate", tab: "write", language: "br", ...none }, "no such address");
  assert.equal(entry(translatePath("yours", "br", null)), "translate");
  // The leaderboards: a list or a period that does not exist gives the ones shown first.
  assert.deepEqual(sectionOf(leaderboardsPath()), { kind: "leaderboards", language: null, list: "gap", period: "month" });
  for (const language of ["br", "all", ALL_LANGUAGES]) assert.deepEqual(sectionOf(leaderboardsPath({ language, list: "votes", period: "all" })), { kind: "leaderboards", language, list: "votes", period: "all" });
  assert.deepEqual(sectionOf("/leaderboards?l=BR&list=x&period=day"), { kind: "leaderboards", language: "br", list: "gap", period: "month" });
  assert.equal(entry(leaderboardsPath()), "leaderboards");
  assert.equal(entry("/activity"), "activity");
  assert.equal(entry("/dictionary/entry/x"), "dictionary");
  assert.equal(entry(lessonPath("br-fluens", "kentel-1"), ["br-fluens"]), "learn");
  assert.equal(entry(lessonPath("br-fluens", "kentel-1")), "store");
  assert.equal(entry("/learn", ["br-fluens"]), "learn");
  assert.equal(entry("/learn"), "store");
  assert.equal(currentEntry(sectionOf("/learn"), [], true), "learn", "a course to add");
});

test("an address made from a title", () => {
  for (const [title, address] of [
    ["Pep tra a zo mat!", "pep-tra-a-zo-mat"], ["  L’été, déjà ?  ", "lete-deja"], ["Kentelioù c'hoant", "kenteliou-choant"], ["Українська", ""], ["-- 3 --", "3"],
    [`${"a".repeat(63)} b`, "a".repeat(63)],
  ]) assert.equal(addressFrom(title!), address);
});

test("old addresses open the same page, at the new address", () => {
  const rewritten = (address: string) => {
    const url = new URL(address, "https://leksis.test");
    let shown = address;
    const history = { replaceState: (_: unknown, __: string, to: string) => void (shown = to) };
    Object.defineProperty(globalThis, "window", { value: { location: url, history }, configurable: true });
    normalizeLegacyRoutes();
    return shown;
  };
  const pages: [string, string][] = [
    ["/store", storePath()],
    ["/store/", "/plugins/"],
    ["/store?a=1&b=%C3%A9", "/plugins?a=1&b=%C3%A9"],
    ["/store/br-fluens", pluginPath("br-fluens")],
    ["/store/br-fluens/lesson/13#215.5", lessonPath("br-fluens", "13", 215.5)],
    ["/store/a%20b/lesson/c%2Fd?x=1#2", "/plugins/a%20b/lesson/c%2Fd?x=1#2"],
    ["/store/br-fluens/edit", editPath("br-fluens")],
    ["/store/br-fluens/edit/kentel-1", editPath("br-fluens", "kentel-1")],
    // One corpus in one language, until v0.40.0.
    ["/corpus/br-fluens/translate/br", "/translate/br/write?corpus=br-fluens"],
    ["/corpus/br-fluens/translate/br?n=12&filter=to-translate", "/translate/br/write?corpus=br-fluens&n=br-fluens.12"],
    ["/corpus/br-fluens/translate/br?n=12&filter=disputed", "/translate/br/judge?corpus=br-fluens&n=br-fluens.12"],
  ];
  for (const [old, now] of pages) {
    assert.equal(rewritten(old), now);
    assert.notEqual(sectionOf(now).kind, "play", now);
    // From the browser's history or a link in a text, the old address is read as it is.
    assert.deepEqual(sectionOf(old), sectionOf(now));
  }
  assert.equal(rewritten("/plugins/br-fluens#2"), "/plugins/br-fluens#2");
  assert.equal(rewritten("/stores"), "/stores");
});

const added = (addedAt: string | null, lastOpenedAt: string | null) => ({ addedAt, lastOpenedAt, dismissedOn: null, lastLesson: null, lessons: {} });

test("Learn shows the course last opened, and lets one switch", () => {
  const me = { courses: {
    old: added("2026-12-01T00:00:00Z", "2026-12-10T00:00:00Z"),
    removed: added(null, "2026-12-23T00:00:00Z"),
    recent: added("2026-12-02T00:00:00Z", "2026-12-20T00:00:00Z"),
    unopened: added("2026-12-22T00:00:00Z", null),
  } } as unknown as LearnerView;
  const mine = addedCourses(me);
  assert.deepEqual(mine, ["recent", "old", "unopened"]);
  assert.deepEqual(addedCourses(null), []);
  const teaches = (plugin: string) => ({ recent: "br", old: "uk" })[plugin];
  assert.equal(chooseCourse(mine, { course: null, language: null }, teaches), "recent");
  assert.equal(chooseCourse(mine, { course: "unopened", language: null }, teaches), "unopened");
  assert.equal(chooseCourse(mine, { course: "removed", language: null }, teaches), "recent");
  assert.equal(chooseCourse(mine, { course: null, language: "uk" }, teaches), "old");
  assert.equal(chooseCourse(mine, { course: null, language: "fr" }, teaches), null);
  assert.equal(chooseCourse([], { course: null, language: null }, teaches), null);
});

test("the next lesson, and when it is recommended", () => {
  const lessons = ["a", "b", "c"].map((id) => ({ id, title: { en: id }, duration: null, sentences: 0 }));
  const daily = { lessons, rhythm: { every: "day" as const } };
  const today = new Date(2026, 11, 23, 12);
  const at = (day: number) => new Date(2026, 11, day, 10).toISOString();
  const place = (done: Record<string, string>, course: Parameters<typeof coursePlace>[0] = daily) => {
    const { finished, next } = coursePlace(course, done, today);
    return [finished, next && next.lesson.id, next && next.n, next && next.days];
  };
  assert.deepEqual(place({}), [0, "a", 1, 0]);
  assert.deepEqual(place({ a: at(22) }), [1, "b", 2, 0]);
  assert.deepEqual(place({ a: at(23) }), [1, "b", 2, 1]);
  assert.deepEqual(place({ a: at(21) }, { lessons, rhythm: { every: "week" } }), [1, "b", 2, 5]);
  assert.deepEqual(place({ a: at(23) }, { lessons, rhythm: null }), [1, "b", 2, 0]);
  assert.deepEqual(place({ a: at(20), b: at(21), c: at(22), withdrawn: at(23) }), [3, null, null, null]);
});

test("a link to Play in one language", () => {
  const language = (address: string) => (sectionOf(address) as { language?: string | null }).language;
  assert.equal(language("/#cy"), "cy");
  assert.equal(language("/#PT-br"), "pt-br", "capitals do not matter");
  assert.equal(language("/#"), null);
  assert.equal(language("/#state=ab&iss=https%3A%2F%2Fx.test&code=cd"), null, "back from a login");
  assert.equal(language("/#main-content"), null, "the link to skip the menu");
  assert.equal(language("/?course=br-fluens#cy"), null, "a course has its own language");
  assert.equal(sectionOf("/docs#cy").kind, "docs");
});
