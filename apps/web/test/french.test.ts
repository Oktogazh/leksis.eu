// What reaches the French screen without being a string of the code: the docs, the descriptions of the
// plugins, what the course check says and the errors of the API. Rendered in jsdom, looking for English.
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { build } from "vite";
import { COURSE_MESSAGES, courseContentIssues, courseIssue, courseShapeIssues, type CourseContent, type CourseIssue, type CourseMessageId } from "@leksis/types";
import en from "../src/i18n/locales/en.json";
import { corpusPath } from "../src/lib/routes";
import { renderDoc } from "../src/docs/render";
import { behind, changedParts, partsOf } from "../../../scripts/docs-translations.mjs";

const web = fileURLToPath(new URL("..", import.meta.url));
const outDir = `${web}node_modules/.french-test`;
const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf-8");
const corpus = (file: string) => read(`../../api/corpora/leksis-interface/${file}`).trim().split("\n").map((l) => JSON.parse(l) as { address: number; text: string; label?: string });
const labels = new Map(corpus("en.jsonl").map((l) => [l.address, l.label!]));
const french = Object.fromEntries(corpus("fr.jsonl").map((l) => [labels.get(l.address)!, l.text]));
const slugs = readdirSync(new URL("../src/docs/", import.meta.url)).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
const inEnglish = (slug: string) => read(`../src/docs/${slug}.md`);
const inFrench = (slug: string) => read(`../src/docs/fr/${slug}.md`);

/** Words no French sentence has. Titles of works, and a word quoted as English, are left in English. */
const ENGLISH = /(?<!\p{L})(the|and|of|is|are|with|which|that|this|from|your|you|not|what|when|has|have|was|by|its|must|nor|between|lesson|lessons|sentence|sentences|language|languages|recording|draft|rating|gap|gaps|learner|learners)(?!\p{L})/iu;
const NAMES = ["Example of the Glicko-2 system", "To remember", "removed when shown", "rating deviation", "No Language Left Behind: Scaling Human-Centered Machine Translation. FLORES-200 evaluation benchmark"];
function leftover(text: string): string | null {
  let rest = text.replace(/\s+/g, " ");
  for (const name of NAMES) rest = rest.replaceAll(name, "");
  const at = rest.search(ENGLISH);
  return at < 0 ? null : rest.slice(Math.max(0, at - 40), at + 60);
}

// ---- the files ---------------------------------------------------------------------------------

test("the translations of the docs follow the English: see scripts/docs-translations.mjs", () => {
  assert.deepEqual(behind(), []);
});

test("a change of the English is seen, with its place", () => {
  const text = "# A\n\nOne.\n\n## B\n\n```\n# not a heading\n```\n";
  const was = partsOf(text);
  assert.deepEqual(changedParts(was, partsOf(text)), []);
  assert.deepEqual(changedParts(was, partsOf(text.replace("not a", "still no"))), ["changed: ## B"]);
  assert.deepEqual(changedParts(was, partsOf(`${text}\n## C\n`)), ["new: ## C"]);
  assert.deepEqual(changedParts(was, partsOf("# A\n\nOne.\n")), ["removed: ## B"]);
});

const all = (text: string, what: RegExp) => [...text.matchAll(what)].map((m) => m[1]!).sort();
const FENCE = /^```([\s\S]*?)^```$/gm;

for (const slug of slugs) {
  test(`${slug}: the French page has the headings, links, settings, tables and examples of the English one`, () => {
    const [from, to] = [inEnglish(slug), inFrench(slug)];
    const outside = (s: string) => s.replace(FENCE, "");
    assert.deepEqual(outside(to).match(/^#+ /gm), outside(from).match(/^#+ /gm));
    assert.deepEqual(all(outside(to), /\]\(([^)]+)\)/g), all(outside(from), /\]\(([^)]+)\)/g));
    assert.deepEqual(all(to, /\{\{([^}]+)\}\}/g), all(from, /\{\{([^}]+)\}\}/g));
    assert.deepEqual((to.match(/^\|.*$/gm) ?? []).map((row) => row.replace(/`[^`]*`/g, "").split("|").length), (from.match(/^\|.*$/gm) ?? []).map((row) => row.replace(/`[^`]*`/g, "").split("|").length));
    // Data and commands are not translated; drawings and formulas may hold words.
    const examples = (s: string) => all(s, FENCE).filter((b) => /^(json|bash|markdown)\n/.test(b));
    assert.deepEqual(examples(to), examples(from));
    assert.equal(all(to, FENCE).length, all(from, FENCE).length);
  });

  test(`${slug}: French typography`, () => {
    const prose = inFrench(slug).replace(FENCE, "").replace(/\$[^$\n]+\$/g, "x").replace(/`[^`\n]*`/g, "x").replace(/\]\([^)]*\)/g, "]");
    assert.deepEqual(prose.match(/.{0,20}(?:'| [:;!?»%]|« ).{0,10}/g), null);
  });

  test(`${slug}: a button or a page is named as the French app names it`, () => {
    // A text of the interface has several translations when it is used in several places.
    const names = new Map<string, Set<string>>();
    for (const { address, text } of corpus("en.jsonl")) names.set(text, (names.get(text) ?? new Set()).add(french[labels.get(address)!]!));
    const page = inFrench(slug).replace(/\s+/g, " ");
    for (const [, bold] of inEnglish(slug).replace(FENCE, "").matchAll(/\*\*([^*]+)\*\*/g)) {
      const translations = names.get(bold!.replace(/\s+/g, " ").replace(/^"|"$/g, ""));
      if (!translations || !/^[A-Z]/.test(bold!.replace(/^"/, ""))) continue;
      assert.ok([...translations].some((x) => page.includes(x.replace(/\s+/g, " "))), `${bold}: ${[...translations].join(" / ")}`);
    }
  });
}

test("every text of the plugins that Leksis ships has its translation, but the names", () => {
  const known = new Set(Object.values(en.catalogue).flatMap((x) => Object.values(x)));
  // The one text that comes from the API, not from a manifest.
  const shipped = new Set([/summary: "([^"]+)"/.exec(read("../../api/src/courses/sentences.ts"))![1]!]);
  const corpora = new URL("../../api/corpora/", import.meta.url);
  for (const dir of readdirSync(corpora, { withFileTypes: true }).filter((d) => d.isDirectory())) {
    const m = JSON.parse(readFileSync(new URL(`${dir.name}/manifest.json`, corpora), "utf-8")) as Record<"title" | "summary" | "citation", string> & { plugin: { title: string; summary: string } };
    for (const text of [m.title, m.summary, m.citation, m.plugin.title, m.plugin.summary]) shipped.add(text);
  }
  assert.deepEqual([...shipped].filter((x) => !known.has(x)).map((x) => x.slice(0, 40)).sort(), ["FLORES-200", "Le breton en 3 mois", "NLLB Team et al. (2022). No Language Lef"]);
  assert.deepEqual([...known].filter((x) => !shipped.has(x)), [], "a description changed in its manifest: change en.json and its translations");
});

test("the check says the same in the app as in packages/types", () => {
  assert.deepEqual(en.courseCheck.messages, COURSE_MESSAGES);
});

test("every fixed error of the API on these pages is translated, or known to get a general one", () => {
  const general = new Set([
    // The app never sends these.
    "invalid JSON body", "invalid plugin key", "invalid corpus key", "invalid lesson", "invalid version", "invalid course", "invalid voter", "invalid after", "invalid q", "send author", "course not added", "send added or dismissedOn", "added must be true or false",
    "dismissedOn must be a day, YYYY-MM-DD", "send uri, and hidden: true or false", "send closed: true or false", "no such comment in this corpus", "this corpus has no such sentence for this language",
    // 401: "your account could not be verified". 429: "too many requests".
    "log in to do this", "not an account", "unknown account", "malformed token", "jwt expired", "the token lives too long", "this token was already used", "rate limited",
    // The page has its own words for them.
    "the course was changed elsewhere", "the lesson was changed elsewhere", "this corpus is closed to changes", "translate a first sentence in the languages you added before adding another",
    "no such version of this sentence", "this version was withdrawn", "no playable item in this language",
  ]);
  const known = new Set<string>(Object.values(en.serverErrors.known));
  const files = ["account/verify", "contributions/routes", "corpus/routes", "courses/editor", "courses/progress", "courses/routes", "learning/routes", "rate-limit"];
  const said = files.flatMap((f) => [...read(`../../api/src/${f}.ts`).matchAll(/(?:Error\(\d{3}, |error: )"([^"]+)"(?! in )/g)].map((m) => m[1]!));
  assert.ok(said.length > 40);
  assert.deepEqual([...new Set(said)].filter((x) => !known.has(x) && !general.has(x)), []);
});

// ---- on screen ---------------------------------------------------------------------------------

const manifest = (id: string) => JSON.parse(read(`../../api/corpora/${id}/manifest.json`)) as { id: string; title: string; summary: string; citation: string; version: string; addresses: number; sourceLanguage: string; files: Record<string, string>; plugin: { id: string; title: string; summary: string } };
const SHIPPED = ["br-fluens", "flores200", "leksis-interface", "uk-learning"].map(manifest);
const summary = (m: (typeof SHIPPED)[number]) => ({
  key: m.plugin.id, title: m.plugin.title, summary: m.plugin.summary, ownerDID: "did:plc:x", visibility: "public", price: null, certified: true, course: null,
  corpora: [{ key: m.id, title: m.title, summary: m.summary, licence: null, version: m.version, addresses: m.addresses, sourceLanguage: m.sourceLanguage, languages: Object.keys(m.files), certified: true }],
});
const view = (m: (typeof SHIPPED)[number]) => ({
  corpus: { key: m.id, title: m.title, summary: m.summary, licence: null, citation: m.citation, version: m.version, addresses: m.addresses, sourceLanguage: m.sourceLanguage, languages: Object.keys(m.files), purpose: "learning", closed: false },
  plugin: { key: m.plugin.id, title: m.plugin.title, ownerDID: "did:plc:x", visibility: "public", price: null },
  editions: [{ language: m.sourceLanguage, counts: { translated: 10, toVerify: 0, toTranslate: 0 }, completion: 100 }], browsable: true,
});
const answers: Record<string, unknown> = { "/corpora/plugins": { plugins: SHIPPED.map(summary) } };
for (const m of SHIPPED) {
  answers[`/corpora/plugins/${m.plugin.id}`] = summary(m);
  answers[`/corpora/${m.id}`] = view(m);
}
let failure: { status: number; error: string } | null = null;

type Page = {
  App: unknown; ThemeProvider: unknown; PublishPanel: unknown; SaveBar: unknown;
  HttpError: new (status: number, message: string, body?: unknown) => Error;
  errorText: (err: unknown) => string;
  translatePages: (texts: Record<string, string>, language: string) => { slug: string; language: string; markdown: string }[];
  createElement: (type: unknown, props: unknown) => unknown;
  createRoot: (el: Element) => { render: (node: unknown) => void; unmount: () => void };
  act: (f: () => unknown) => Promise<void>;
  i18n: { addResource: (l: string, ns: string, key: string, text: string) => void; removeResourceBundle: (l: string, ns: string) => void; changeLanguage: (l: string) => Promise<unknown> };
};
let page: Page;
let dom: JSDOM;
let root: ReturnType<Page["createRoot"]> | undefined;
const learnFrench = () => {
  for (const [key, text] of Object.entries(french)) page.i18n.addResource("fr", "translation", key, text);
};

before(async () => {
  dom = new JSDOM("<!doctype html><div id=root></div>", { url: "https://leksis.test/", pretendToBeVisual: true });
  const w = dom.window;
  w.scrollTo = () => undefined;
  w.matchMedia = (() => ({ matches: false, addEventListener() {}, removeEventListener() {} })) as unknown as typeof w.matchMedia;
  const globals = {
    window: w, document: w.document, navigator: w.navigator, localStorage: w.localStorage, sessionStorage: w.sessionStorage, PopStateEvent: w.PopStateEvent,
    requestAnimationFrame: w.requestAnimationFrame.bind(w), IS_REACT_ACT_ENVIRONMENT: true,
  };
  for (const [k, value] of Object.entries(globals)) Object.defineProperty(globalThis, k, { value, configurable: true });
  globalThis.fetch = (async (url: string) => {
    if (failure) return new Response(JSON.stringify({ error: failure.error }), { status: failure.status });
    const body = answers[url.replace(/^\/api/, "")];
    return new Response(JSON.stringify(body ?? { error: "not in this test" }), { status: body ? 200 : 404 });
  }) as typeof fetch;
  const ENTRY = "virtual:french";
  const virtual: Record<string, string> = {
    [ENTRY]: `export { default as App } from "/src/App.tsx"; export { ThemeProvider } from "/src/theme/ThemeProvider.tsx"; export { default as i18n } from "/src/i18n/index.ts";
      export { PublishPanel } from "/src/components/editor/PublishPanel.tsx"; export { SaveBar } from "/src/components/editor/parts.tsx";
      export { HttpError } from "/src/lib/http-error.ts"; export { errorText } from "/src/lib/data-texts.ts"; export { translatePages } from "/src/docs/index.ts";
      export { act, createElement } from "react"; export { createRoot } from "react-dom/client";`,
    // The account is nobody's: the real login client would keep the process alive.
    session: `export const useSession = () => ({ status: "disconnected", did: null, agent: null, profile: null });`,
  };
  await build({
    root: web, configFile: false, logLevel: "error",
    plugins: [{
      name: "french-test", enforce: "pre",
      resolveId: (id) => (id === ENTRY ? `\0${ENTRY}` : /\/SessionProvider$/.test(id) ? "\0session" : null),
      load: (id) => virtual[id.slice(1)] ?? null,
    }],
    build: { ssr: true, outDir, emptyOutDir: true, rollupOptions: { input: ENTRY, output: { entryFileNames: "app.mjs" } } },
  });
  // Vite set it to "production", where React has no `act`.
  process.env.NODE_ENV = "test";
  page = (await import(pathToFileURL(`${outDir}/app.mjs`).href)) as Page;
  learnFrench();
});
after(async () => {
  await page?.act(async () => root?.unmount());
  rmSync(outDir, { recursive: true, force: true });
  dom.window.close();
});

const wait = () => page.act(() => new Promise((r) => setTimeout(r, 60)));
const main = () => dom.window.document.querySelector("main")!;
async function show(node: () => unknown, language: string) {
  await page.act(async () => root?.unmount());
  await page.i18n.changeLanguage(language);
  root = page.createRoot(dom.window.document.querySelector("#root")!);
  await page.act(async () => root!.render(node()));
  await wait();
}
async function load(address: string, language: string) {
  dom.window.history.replaceState(null, "", address);
  await show(() => page.createElement(page.ThemeProvider, { children: page.createElement(page.App, {}) }), language);
}
/** What one reads, names and examples of code aside. */
function prose(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  // The language names of a list, what is code, and equations (docs-equations.test.ts reads their words).
  copy.querySelectorAll("code, pre, select, bdi, [lang=en], .katex").forEach((x) => x.replaceWith(" "));
  copy.querySelectorAll("td, th, li, p, h1, h2, h3").forEach((x) => x.append(" "));
  return copy.textContent!;
}

for (const slug of slugs) {
  test(`${slug}: on the French screen, in French, and its anchors are those of the English page`, async () => {
    await load(`/docs/${slug}`, "en");
    const anchors = [...main().querySelectorAll("article [id]")].map((x) => x.id);
    assert.doesNotMatch(main().textContent!, /unknown setting/);
    await load(`/docs/${slug}`, "fr");
    const article = main().querySelector("article")!;
    assert.equal(article.lang, "fr");
    assert.equal(article.querySelector("h1")!.textContent, french[`docs.titles.${slug}`]);
    assert.deepEqual([...article.querySelectorAll("[id]")].map((x) => x.id), anchors);
    // An equation carries its LaTeX, which has double braces of its own.
    assert.doesNotMatch(article.textContent!, /unknown setting|\{\{[A-Z][A-Z0-9_]+[.}]/);
    assert.doesNotMatch(prose(article), /\*\*/, "bold that Markdown did not read");
    assert.equal(leftover(prose(main())), null);
    assert.ok(main().textContent!.includes(french["docs.draft"]!));
    const [tabs, chapters] = main().querySelectorAll("nav");
    assert.equal(tabs!.querySelectorAll("[aria-current]").length, 1);
    assert.equal(chapters!.querySelector("[aria-current]")!.textContent, french[`docs.titles.${slug}`]);
    // Every link to a part of a page leads to one.
    for (const a of article.querySelectorAll("a")) {
      const [path, hash] = a.getAttribute("href")!.split("#") as [string, string?];
      if (/^https?:/.test(path)) continue;
      const target = path.startsWith("/docs/") ? path.slice(6) : path === "" ? slug : null;
      if (target !== null) assert.ok(slugs.includes(target), path);
      if (hash && target) assert.match(renderDoc(inFrench(target), inEnglish(target)), new RegExp(`id="${hash}"`), a.outerHTML);
    }
  });
}

test("equations are drawn, and the numbers of the code are French in them as in the prose", async () => {
  await load("/docs/rating", "fr");
  const article = main().querySelector("article")!;
  assert.ok([...article.querySelectorAll("td")].some((x) => x.textContent === "0,06"));
  assert.ok(article.querySelectorAll(".equation .katex-html").length > 20);
  assert.equal(article.querySelector(".katex-error"), null);
  const formulas = [...article.querySelectorAll(".katex-html")].map((x) => x.textContent).join(" ");
  assert.match(formulas, /\d,\d/);
  assert.doesNotMatch(formulas, /\d\.\d/);
});

test("a page without a translation shows in English, and says so", async () => {
  const pages = page.translatePages({ philosophy: "# Philosophie\n\nBonjour.", courses: "  " }, "fr");
  assert.deepEqual(pages.map((p) => p.language), ["fr", ...slugs.slice(1).map(() => "en")]);
  assert.ok(pages.every((p) => p.markdown.length > 10));
  // Of a language with no page at all.
  await load("/docs/courses", "br");
  assert.equal(main().querySelector("article")!.lang, "en");
  assert.match(main().textContent!, /These pages are in English/);
  await load("/docs/nothing", "fr");
  assert.ok(main().textContent!.includes("Aucune page de documentation ne s’appelle"));
});

test("the plugins and their corpora, described in French", async () => {
  await load("/plugins", "fr");
  assert.equal(leftover(prose(main())), null);
  assert.ok(main().textContent!.includes(french["catalogue.breton.pluginSummary"]!));
  for (const m of SHIPPED) {
    await load(`/plugins/${m.plugin.id}`, "fr");
    assert.equal(leftover(prose(main())), null, m.plugin.id);
    await load(corpusPath(m.id), "fr");
    assert.equal(leftover(prose(main())), null, m.id);
  }
  await load(corpusPath("uk-learning"), "en");
  assert.ok(main().textContent!.includes(manifest("uk-learning").summary));
});

test("a description that changed on the server is shown as it is", async () => {
  const plugin = answers["/corpora/plugins/uk-learning"] as { summary: string };
  const was = plugin.summary;
  plugin.summary = "Other sentences.";
  try {
    await load("/plugins/uk-learning", "fr");
    assert.ok(main().textContent!.includes("Other sentences."));
  } finally {
    plugin.summary = was;
  }
});

test("an error of the API is said in French, also one without a translation", async () => {
  try {
    for (const [status, error, said] of [[503, "database unavailable", french["serverErrors.known.databaseUnavailable"]!], [502, "Bad Gateway", "(502)"], [429, "rate limited", french["serverErrors.known.tooMany"]!]] as const) {
      failure = { status, error };
      for (const address of ["/plugins", "/plugins/uk-learning", corpusPath("uk-learning")]) {
        await load(address, "fr");
        assert.ok(main().textContent!.includes(said), `${address}: ${main().textContent}`);
        assert.ok(!main().textContent!.includes(error), address);
        await load(address, "en");
        assert.ok(main().textContent!.includes(error) || status === 429, address);
      }
    }
  } finally {
    failure = null;
  }
  await page.act(async () => void (await page.i18n.changeLanguage("fr")));
  assert.equal(page.errorText(new page.HttpError(401, "jwt expired")), french["serverErrors.account"]);
  assert.equal(page.errorText(new TypeError("x is undefined")), french["serverErrors.unexpected"]);
});

/** One issue per message, at a real place. */
const VALUES = { value: 1, language: "fr", max: 300, lesson: "2", second: 200, duration: 185, text: "Demat", other: "Kenavo", id: "demat", anchor: "fin", corpus: "breton-first-steps", addresses: "4, 5" };
const EVERY = (Object.keys(COURSE_MESSAGES) as CourseMessageId[]).map((id, i) => courseIssue(i % 2 ? "error" : "warning", "shape", ["lessons[0].title.fr", "lesson 1 (fr)", "textLanguages", "rhythm.reviewEvery", "lesson 9"][i % 5]!, id, VALUES));

async function check(issues: CourseIssue[], language: string) {
  answers["/editor/p/check"] = { tag: "t", changed: true, issues, removed: [], withdrawn: [] };
  const agent = { com: { atproto: { server: { getServiceAuth: async () => ({ data: { token: "a.b.c" } }) } } } };
  await show(() => page.createElement(page.PublishPanel, { agent, did: "did:plc:x", plugin: "p", lessons: ["1"], titleOf: () => "Kentel 1", save: async () => true, onPublished: () => undefined, onClose: () => undefined }), language);
  return [...dom.window.document.querySelectorAll("section li")].map((x) => x.textContent!);
}

test("everything the check can say, in French on the editor's screen, unchanged in English", async () => {
  const shown = await check(EVERY, "fr");
  assert.equal(shown.length, EVERY.length);
  for (const line of shown) assert.equal(leftover(line), null, line);
  assert.ok(shown.includes("Kentel 1 · titre (fr) doit être un objet JSON"), shown[0]);
  const english = await check(EVERY, "en");
  for (const i of EVERY) assert.ok(english.some((line) => line.endsWith(i.message)), i.message);
  assert.ok(english.includes("Kentel 1 · title.fr must be an object"));
});

test("a real course with mistakes: its issues carry what a translation needs", async () => {
  const lesson = (id: string, text: string) => ({ id, title: { fr: "Leçon" }, text: { fr: text } });
  const course = { plugin: "p", version: "1.0.0", teaches: "br", textLanguages: ["fr", "en"], lessons: [lesson("1", "x"), lesson("2", "x")] } as CourseContent;
  const content = courseContentIssues(course, [{ lesson: "1", language: "fr", removed: [], links: [{ kind: "time", second: 4, text: "Demat" }, { kind: "lesson", lesson: "9", second: null, text: "suite" }] }], new Map());
  const shape = courseShapeIssues({ ...course, extra: 1, version: "one", textLanguages: ["fr", "fr"], rhythm: { every: "month" }, lessons: [{ id: "A", title: { de: "" }, text: {}, media: { kind: "tube" }, practice: { corpus: "?", addresses: [] } }] });
  assert.ok(shape.length > 10 && content.length === 4);
  for (const i of [...shape, ...content]) assert.ok(i.id, i.message);
  for (const line of await check([...shape, ...content], "fr")) assert.equal(leftover(line.replace(/\bextra\b/, "")), null, line);
});

test("an older API gives no name to its messages: their English shows", async () => {
  const { id: _id, values: _values, ...old } = EVERY[0]!;
  void [_id, _values];
  assert.match((await check([old], "fr"))[0]!, /must be an object$/);
});

test("a save the server refuses says why in French", async () => {
  const bar = (error: Error) => () => page.createElement(page.SaveBar, { sync: {}, state: { status: "refused", content: {}, other: null, message: error.message, error, code: 400 }, describe: () => "" });
  const issue = courseIssue("error", "retired-lesson", "lesson 3", "retired", { lesson: "3" });
  await show(bar(new page.HttpError(400, issue.message, { error: issue.message, issues: [issue] })), "fr");
  const text = () => dom.window.document.querySelector("[role=status]")!.textContent!;
  assert.match(text(), /«\u00a03\u00a0» était le nom d’une leçon supprimée/);
  assert.equal(leftover(text()), null);
  const long = courseIssue("error", "shape", "lessons[0].title.fr", "tooLong", { max: 300 });
  await show(bar(new page.HttpError(400, `${long.at}: ${long.message}`, { issues: [long] })), "fr");
  assert.match(text(), /titre \(fr\)\u00a0: dépasse 300 caractères/);
  await show(bar(new page.HttpError(400, "something new")), "fr");
  assert.equal(leftover(text()), null);
  assert.match(text(), /\(400\)/);
});
