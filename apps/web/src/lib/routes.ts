import { isValidLanguageTag, LEADERBOARD_PERIODS, LEADERBOARDS, normalizeLanguageTag, normalizeOclc, type Leaderboard, type LeaderboardPeriod } from "@leksis/types";

// Path-based routing: one canonical URL per resource page — /entry/<key>,
// /language/<tag> — while the query string stays reserved for parameterized
// views (the search surface: /?q=&l=). Hand-rolled on the History API: the
// app has three surfaces and no nested layouts, so a router library isn't
// warranted.

export type Route =
  | { kind: "search" }
  | { kind: "entry"; entryKey: string }
  | { kind: "language"; tag: string }
  /** `id` is an AT identifier: a DID (what the app links to) or a handle. */
  | { kind: "user"; id: string }
  /** `oclc` is always the normalized number — the source's identity. */
  | { kind: "source"; oclc: string };

/**
 * The dictionary lives under /dictionary since the learning-first plan (ADR-0022): the site
 * root is Play. Resource paths moved with it (`/dictionary/entry/<key>`…); the old root paths
 * are rewritten by `normalizeLegacyRoutes`, so links shared before keep working.
 */
export const DICTIONARY_BASE = "/dictionary";

const DICTIONARY_RESOURCES = new Set(["entry", "language", "user", "source"]);

/** The app's top-level sections. Play is the home. */
export type Section =
  /** `course`: practise only the lessons done in that course. `plugin`: only the sentences of that plugin. `language`: the one a link asks for, `/#cy`. */
  | { kind: "play"; course: string | null; plugin: string | null; language: string | null }
  /** The lessons of the courses added: this one's, or else those in this language. */
  | { kind: "learn"; course: string | null; language: string | null }
  | { kind: "store" }
  /** One's own courses (plan of 25 December, H). */
  | { kind: "teach" }
  /** The sentences one adds to a corpus of one's own (ADR-0038). */
  | { kind: "add"; corpus: string }
  /** Bringing in a plugin from its files (ADR-0042). */
  | { kind: "bring" }
  /** Starting a course. Not under /plugins, where every name may be a plugin's. */
  | { kind: "start" }
  /** `language`: the one whose rating history is open. */
  | { kind: "progress"; language: string | null }
  | LeaderboardsSection
  /** What happens on Leksis, in public totals (ADR-0035). */
  | { kind: "activity" }
  | { kind: "plugin"; key: string }
  /** A lesson of a plugin's course. The hash may hold a second of its recording: `#215.5`. */
  | { kind: "lesson"; plugin: string; lesson: string }
  /** The editor of a plugin's course, or of one of its lessons. */
  | { kind: "edit"; plugin: string; lesson: string | null }
  /** Every publication of a course, for its owner. */
  | { kind: "versions"; plugin: string }
  /** Who follows a course, for its owner. */
  | { kind: "learners"; plugin: string }
  /** The draft of a course as its learners will see it, or the version `revision` as they saw it, for its owner. */
  | { kind: "preview"; plugin: string; page: PreviewKind; lesson: string | null; revision?: number }
  /** `language`: the one whose sentences are listed. */
  | { kind: "corpus"; key: string; language: string | null }
  /** Translating (ADR-0029): the home, or one of its three pages in a language. */
  | TranslateSection
  /** `page` is a docs page slug; null opens the first page. */
  | { kind: "docs"; page: string | null }
  /** The look, the exercises, Translate, the account (ADR-0051). */
  | { kind: "settings" }
  | { kind: "dictionary" };

/** The leaderboards (ADR-0030). */
export interface LeaderboardsSection {
  kind: "leaderboards";
  /** `ALL_LANGUAGES`, or null: nothing chosen. */
  language: string | null;
  list: Leaderboard;
  period: LeaderboardPeriod;
}
/** Every language together. No language has this code, where `all` is one. */
export const ALL_LANGUAGES = "*";

export const TRANSLATE_TABS = ["write", "judge", "yours"] as const;
export type TranslateTab = (typeof TRANSLATE_TABS)[number];

export interface TranslateSection {
  kind: "translate";
  /** Null: the home. */
  tab: TranslateTab | null;
  /** Null on the home alone: nothing chosen. */
  language: string | null;
  /** Null: every corpus together. */
  corpus: string | null;
  /** The sentence open; null: the page chooses one. */
  sentence: { corpus: string; address: number } | null;
  /** Write: the field holds the text there is, to correct it. */
  fix: boolean;
  /** Judge: one's own text was just sent, so writing another comes first. */
  sent: boolean;
}

/**
 * The pages of a preview: the course on its plugin's page, the course in Learn, a lesson, the practice of
 * its lessons, and Play at large, which holds nothing of the course.
 */
export type PreviewKind = "course" | "learn" | "lesson" | "practice" | "play";

const isAddress = (n: number): boolean => Number.isSafeInteger(n) && n > 0;

export function sectionFromLocation(): Section {
  const segments = window.location.pathname.split("/").filter((s) => s !== "");
  const [head, second] = segments;
  // /store is the address Plugins had until v0.36.0: still read, for links and the browser's history.
  const plugins = head === "plugins" || head === "store";
  if (head === "dictionary") return { kind: "dictionary" };
  if (head === "docs" && segments.length <= 2) return { kind: "docs", page: second ? decodeURIComponent(second) : null };
  if (head === "learn" && segments.length === 1) {
    const query = new URLSearchParams(window.location.search);
    return { kind: "learn", course: query.get("course"), language: query.get("language") };
  }
  if (head === "new-plugin" && segments.length === 1) return { kind: "bring" };
  if (head === "new-course" && segments.length === 1) return { kind: "start" };
  if (head === "activity" && segments.length === 1) return { kind: "activity" };
  if (head === "teach" && segments.length === 1) return { kind: "teach" };
  if (head === "settings" && segments.length === 1) return { kind: "settings" };
  if (head === "teach" && segments.length === 2) return { kind: "add", corpus: decodeURIComponent(second!) };
  if (plugins && segments.length === 1) return { kind: "store" };
  if (head === "progress" && segments.length === 1) {
    return { kind: "progress", language: new URLSearchParams(window.location.search).get("language") };
  }
  if (head === "leaderboards" && segments.length === 1) {
    const query = new URLSearchParams(window.location.search);
    const language = query.get("l");
    return {
      kind: "leaderboards", language: language && normalizeLanguageTag(language),
      list: LEADERBOARDS.find((x) => x === query.get("list")) ?? "gap", period: LEADERBOARD_PERIODS.find((x) => x === query.get("period")) ?? "month",
    };
  }
  if (plugins && segments.length === 2) return { kind: "plugin", key: decodeURIComponent(second!) };
  if (plugins && segments.length === 4 && segments[2] === "lesson") {
    return { kind: "lesson", plugin: decodeURIComponent(second!), lesson: decodeURIComponent(segments[3]!) };
  }
  if (plugins && segments[2] === "edit" && segments.length <= 4) {
    return { kind: "edit", plugin: decodeURIComponent(second!), lesson: segments[3] ? decodeURIComponent(segments[3]) : null };
  }
  if (plugins && segments[2] === "learners" && segments.length === 3) return { kind: "learners", plugin: decodeURIComponent(second!) };
  const past = segments[2] === "versions";
  if (plugins && past && (segments.length === 3 || !/^[1-9]\d{0,8}$/.test(segments[3]!))) return { kind: "versions", plugin: decodeURIComponent(second!) };
  if (plugins && (past || segments[2] === "preview") && segments.length <= (past ? 6 : 5)) {
    const [page = "course", lesson] = segments.slice(past ? 4 : 3);
    const of = { kind: "preview" as const, plugin: decodeURIComponent(second!), ...(past ? { revision: Number(segments[3]) } : {}) };
    if (page === "lesson" && lesson) return { ...of, page, lesson: decodeURIComponent(lesson) };
    return { ...of, page: page === "learn" || page === "practice" || page === "play" ? page : "course", lesson: null };
  }
  // /corpus/<corpus>/translate/<language>?n=&filter= is the address it had until v0.40.0.
  if (head === "corpus" && segments.length === 4 && segments[2] === "translate") {
    const query = new URLSearchParams(window.location.search);
    const [corpus, address] = [decodeURIComponent(second!), Number(query.get("n"))];
    return {
      kind: "translate", tab: ["to-verify", "disputed"].includes(query.get("filter") ?? "") ? "judge" : "write", language: normalizeLanguageTag(decodeURIComponent(segments[3]!)), corpus,
      sentence: isAddress(address) ? { corpus, address } : null, fix: false, sent: false,
    };
  }
  if (head === "translate") {
    const query = new URLSearchParams(window.location.search);
    const tab = TRANSLATE_TABS.find((x) => x === segments[2]);
    if (!tab || segments.length > 3) {
      const language = second ? decodeURIComponent(second) : query.get("l");
      return { kind: "translate", tab: null, language: language && normalizeLanguageTag(language), corpus: null, sentence: null, fix: false, sent: false };
    }
    const n = /^([a-z0-9][a-z0-9-]{0,63})\.(\d+)$/.exec(query.get("n") ?? "");
    return {
      kind: "translate", tab, language: normalizeLanguageTag(decodeURIComponent(second!)), corpus: query.get("corpus"),
      sentence: n && isAddress(Number(n[2])) ? { corpus: n[1]!, address: Number(n[2]) } : null, fix: query.has("fix"), sent: query.has("sent"),
    };
  }
  if (head === "corpus" && segments.length === 2) {
    return { kind: "corpus", key: decodeURIComponent(second!), language: new URLSearchParams(window.location.search).get("l") };
  }
  const query = new URLSearchParams(window.location.search);
  const course = query.get("course");
  const plugin = course ? null : query.get("plugin");
  return { kind: "play", course, plugin, language: course || plugin || head ? null : linkedLanguage(window.location.hash) };
}

/** The language of a link such as `/#cy`. Coming back from a login puts something else there. */
export function linkedLanguage(hash: string): string | null {
  const tag = normalizeLanguageTag(hash.slice(1));
  return isValidLanguageTag(tag) ? tag : null;
}

/** Another language was chosen: the address no longer names the one of the link. */
export function leaveLinkedLanguage(): void {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export const storePath = (): string => "/plugins";
export const activityPath = (): string => "/activity";
export const teachPath = (): string => "/teach";
export const addSentencesPath = (corpus: string): string => `/teach/${encodeURIComponent(corpus)}`;
export const addPluginPath = (): string => "/new-plugin";
export const startCoursePath = (): string => "/new-course";
export const progressPath = (language?: string | null): string =>
  language ? `/progress?language=${encodeURIComponent(language)}` : "/progress";
export const leaderboardsPath = (to?: Omit<LeaderboardsSection, "kind">): string =>
  to ? `/leaderboards?${to.language ? `l=${encodeURIComponent(to.language)}&` : ""}list=${to.list}&period=${to.period}` : "/leaderboards";
export const pluginPath = (key: string): string => `/plugins/${encodeURIComponent(key)}`;
export const lessonPath = (plugin: string, lesson: string, second?: number | null): string =>
  `${pluginPath(plugin)}/lesson/${encodeURIComponent(lesson)}${typeof second === "number" ? `#${second}` : ""}`;
export const editPath = (plugin: string, lesson?: string | null): string =>
  `${pluginPath(plugin)}/edit${lesson ? `/${encodeURIComponent(lesson)}` : ""}`;
export const learnersPath = (plugin: string): string => `${pluginPath(plugin)}/learners`;
export const versionsPath = (plugin: string): string => `${pluginPath(plugin)}/versions`;
/** `revision`: of that version, not of the draft. */
export const previewPath = (plugin: string, page: PreviewKind = "course", lesson?: string | null, second?: number | null, revision?: number): string =>
  `${revision === undefined ? `${pluginPath(plugin)}/preview` : `${versionsPath(plugin)}/${revision}`}${page === "course" ? "" : `/${page}`}${lesson ? `/${encodeURIComponent(lesson)}` : ""}${typeof second === "number" ? `#${second}` : ""}`;
export const corpusPath = (key: string, language?: string | null): string =>
  `/corpus/${encodeURIComponent(key)}${language ? `?l=${encodeURIComponent(language)}` : ""}`;
export const translateHomePath = (language?: string | null): string => (language ? `/translate?l=${encodeURIComponent(language)}` : "/translate");
/** `corpus`: null for every corpus together. */
export function translatePath(tab: TranslateTab, language: string, corpus: string | null, more: Partial<Pick<TranslateSection, "sentence" | "fix" | "sent">> = {}): string {
  const { sentence, fix, sent } = more;
  const query = [...(corpus ? [`corpus=${encodeURIComponent(corpus)}`] : []), ...(sentence ? [`n=${sentence.corpus}.${sentence.address}`] : []), ...(fix ? ["fix=1"] : []), ...(sent ? ["sent=1"] : [])].join("&");
  return `/translate/${encodeURIComponent(language)}/${tab}${query ? `?${query}` : ""}`;
}
export const docsPath = (page?: string | null): string => (page ? `/docs/${encodeURIComponent(page)}` : "/docs");
export const settingsPath = (): string => "/settings";
export const learnPath = (course?: string | null): string => (course ? `/learn?course=${encodeURIComponent(course)}` : "/learn");
export const learnLanguagePath = (language: string): string => `/learn?language=${encodeURIComponent(language)}`;
export const playPath = (language?: string | null, course?: string | null): string =>
  language ? `/?study=${encodeURIComponent(language)}${course ? `&course=${encodeURIComponent(course)}` : ""}` : "/";
/** Play, with the sentences of one plugin alone (ADR-0045). */
export const playPluginPath = (language: string, plugin: string): string => `/?study=${encodeURIComponent(language)}&plugin=${encodeURIComponent(plugin)}`;

/** Parse the current pathname under /dictionary; unknown paths land on the search surface. */
export function routeFromLocation(): Route {
  const all = window.location.pathname.split("/").filter((s) => s !== "");
  const segments = all[0] === "dictionary" ? all.slice(1) : all;
  if (segments.length === 2 && segments[0] === "entry") {
    return { kind: "entry", entryKey: decodeURIComponent(segments[1]!) };
  }
  if (segments.length === 2 && segments[0] === "language") {
    return { kind: "language", tag: decodeURIComponent(segments[1]!) };
  }
  if (segments.length === 2 && segments[0] === "user") {
    return { kind: "user", id: decodeURIComponent(segments[1]!) };
  }
  if (segments.length === 2 && segments[0] === "source") {
    // Normalized here rather than on the page, so `/source/(OCoLC)ocm00012345`
    // and `/source/12345` are one route to one work rather than two pages that
    // happen to load the same thing. A segment that is not a number at all
    // falls through to search, as any unknown path does.
    const oclc = normalizeOclc(decodeURIComponent(segments[1]!));
    if (oclc !== null) return { kind: "source", oclc };
  }
  return { kind: "search" };
}

export const entryPath = (entryKey: string): string => `${DICTIONARY_BASE}/entry/${encodeURIComponent(entryKey)}`;

export const languagePath = (tag: string): string => `${DICTIONARY_BASE}/language/${encodeURIComponent(tag)}`;

/**
 * A contributor's page. AT identifiers — handles and DIDs — are made of
 * characters a path segment already allows (`:` included), so the identifier
 * goes in verbatim and `/user/did:plc:…` stays readable in the address bar
 * instead of becoming `did%3Aplc%3A…`.
 */
export const userPath = (id: string): string => `${DICTIONARY_BASE}/user/${id}`;

/** A described work. `oclc` should already be normalized — it is the identity. */
export const sourcePath = (oclc: string): string => `${DICTIONARY_BASE}/source/${encodeURIComponent(oclc)}`;

/**
 * Navigate to a resource path from outside the routed surface (e.g. a dialog in
 * the header). pushState alone doesn't fire popstate, so HomePage — which
 * re-reads the route on popstate — wouldn't notice; dispatching a synthetic
 * popstate makes it re-route without a router library or shared route state.
 */
export function navigateTo(path: string): void {
  if (window.location.pathname + window.location.search === path) return;
  window.history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

/**
 * Rewrite the legacy query-param entry route (?e=<entryKey>) to its path
 * URL, in place, so links shared before pages moved to paths keep working.
 * Runs once before the app renders.
 */
export function normalizeLegacyRoutes(): void {
  const params = new URLSearchParams(window.location.search);
  const legacyEntry = params.get("e");
  if (legacyEntry) {
    window.history.replaceState(null, "", entryPath(legacyEntry));
    return;
  }
  // Before the dictionary moved under /dictionary: a root search (/?q=…) and the root
  // resource paths (/entry/<key>, /language/<tag>, /user/<id>, /source/<oclc>).
  const path = window.location.pathname;
  const head = path.split("/").filter((s) => s !== "")[0];
  if (/^\/store(\/|$)/.test(path)) {
    // Plugins was the Store. The hash may hold a second of a recording.
    window.history.replaceState(null, "", `/plugins${path.slice("/store".length)}${window.location.search}${window.location.hash}`);
  } else if (/^\/corpus\/[^/]+\/translate\/[^/]+\/?$/.test(path)) {
    const at = sectionFromLocation();
    if (at.kind === "translate" && at.tab && at.language) window.history.replaceState(null, "", translatePath(at.tab, at.language, at.corpus, at));
  } else if (path === "/" && params.has("q")) {
    window.history.replaceState(null, "", `${DICTIONARY_BASE}${window.location.search}`);
  } else if (head !== undefined && DICTIONARY_RESOURCES.has(head)) {
    window.history.replaceState(null, "", `${DICTIONARY_BASE}${path}${window.location.search}`);
  }
}
