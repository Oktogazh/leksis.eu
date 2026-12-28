import { serve } from "@hono/node-server";
import { Hono } from "hono";
import {
  isValidLanguageTag,
  normalizeLanguageTag,
  normalizeOclc,
  RESOLVE_URI_LIMIT,
  TRANSLATE_DEFAULT_DEPTH,
  type LabelSampleResponse,
  type LabelsResponse,
  type EntriesResponse,
  type EntryResolveResponse,
  type HealthResponse,
  type LanguageParadigmsResponse,
  type LanguageSourcesResponse,
  type LanguagesResponse,
  type SourcesResponse,
} from "@leksis/types";
import { listLabels, sampleLabelEntry } from "./labels";
import { getCognateNetwork } from "./cognates";
import { getLanguageDashboard } from "./dashboard";
import { db, pingDb } from "./db";
import { startActivity } from "./activity/job";
import { activityRoutes } from "./activity/routes";
import { leaderboardRoutes } from "./leaderboards/routes";
import { learnRoutes } from "./learning/routes";
import { corpusRoutes } from "./corpus/routes";
import { ensureCorpusCollections } from "./corpus/schema";
import { contributionRoutes } from "./contributions/routes";
import { interfaceRoutes } from "./corpus/interface";
import { iconRoutes } from "./icons/routes";
import { courseRoutes } from "./courses/routes";
import { editorRoutes } from "./courses/editor";
import { oauthRoutes } from "./oauth/routes";
import { LoginKey } from "./oauth/key";
import { AccountVerifier } from "./account/verify";
import { ensureCourseCollections } from "./courses/schema";
import { startNotices } from "./learning/notices";
import { ensureLearningCollections } from "./learning/schema";
import { getEntry, resolveEntryKeys, searchEntries } from "./entries";
import { getEntryRelations, getTranslations } from "./relations";
import { getCurrentLanguageRecord, listLanguages } from "./languages";
import { getLanguageParadigms } from "./paradigms";
import { getCurrentSourceRecord, getLanguageSources, searchSources } from "./sources";
import { endOnError, logError } from "./log";
import { searchRateLimit } from "./rate-limit";
import { startJetstream } from "./firehose/jetstream";

endOnError("leksis-api stopped");

const app = new Hono();
app.onError((err, c) => {
  logError(`${c.req.method} ${c.req.path} failed`, err);
  return c.json({ error: "internal error" }, 500);
});

// CORS is handled entirely by Caddy for /api/* (see Caddyfile): same-origin
// leksis.eu traffic needs none, and cross-origin dev access is granted per
// source IP via ALLOWED_IPS. The API deliberately emits no CORS headers
// so Caddy stays the single Access-Control-Allow-Origin authority.

app.get("/", (c) => c.text("Leksis API"));

app.get("/health", async (c) => {
  const dbUp = await pingDb();
  const body: HealthResponse = {
    status: "ok",
    service: "leksis-api",
    db: dbUp ? "connected" : "unreachable",
    time: new Date().toISOString(),
  };
  return c.json(body);
});

app.get("/languages", async (c) => {
  // Invalid or absent locale degrades to the tag + endonym listing.
  const requested = normalizeLanguageTag(c.req.query("locale") ?? "");
  const locale = isValidLanguageTag(requested) ? requested : "";
  try {
    const languages = await listLanguages(locale);
    const body: LanguagesResponse = { locale, languages };
    return c.json(body);
  } catch (err) {
    logError("GET /languages failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/languages/:tag/dashboard", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  try {
    const dashboard = await getLanguageDashboard(requested);
    if (!dashboard) return c.json({ error: "language not found" }, 404);
    return c.json(dashboard);
  } catch (err) {
    logError("GET /languages/:tag/dashboard failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/languages/:tag/currentRecord", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  try {
    const record = await getCurrentLanguageRecord(requested);
    if (!record) return c.json({ error: "language not found" }, 404);
    return c.json(record);
  } catch (err) {
    logError("GET /languages/:tag/currentRecord failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/languages/:tag/labels", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  try {
    const labels = await listLabels(requested);
    const body: LabelsResponse = { languageID: requested, labels };
    return c.json(body);
  } catch (err) {
    logError("GET /languages/:tag/labels failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// One entry using one row of a language's front matter, at random. The row is
// named in the query string rather than in the path because a canonical row key
// is not a path segment: it carries `=`, `|` and, on a layered feature name,
// brackets. Deliberately unmetered, like the labels list it reads from — see
// the reasoning on `sampleLabelEntry`.
app.get("/languages/:tag/labels/random", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  const row = c.req.query("row") ?? "";
  if (row === "") return c.json({ error: "missing row key" }, 400);
  try {
    const entry = await sampleLabelEntry(requested, row);
    // 404 covers all three ways this comes up empty — unknown row, nothing
    // using it, everything using it withdrawn — because the caller renders the
    // same nothing for each.
    if (!entry) return c.json({ error: "no entry uses this row" }, 404);
    const body: LabelSampleResponse = { languageID: requested, row, entry };
    return c.json(body);
  } catch (err) {
    logError("GET /languages/:tag/labels/random failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// The morphology arc's first endpoint. Kept off the dashboard payload for the
// reason a language's sources are: this is what an *entry* page needs in order
// to draw a word's tables, not a counter somebody reads while looking at a
// language.
app.get("/languages/:tag/paradigms", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  try {
    const paradigms = await getLanguageParadigms(requested);
    const body: LanguageParadigmsResponse = { languageID: requested, paradigms };
    return c.json(body);
  } catch (err) {
    logError("GET /languages/:tag/paradigms failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/languages/:tag/sources", async (c) => {
  const requested = normalizeLanguageTag(c.req.param("tag"));
  if (!isValidLanguageTag(requested)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  try {
    const sources = await getLanguageSources(requested);
    const body: LanguageSourcesResponse = { languageID: requested, sources };
    return c.json(body);
  } catch (err) {
    logError("GET /languages/:tag/sources failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/sources", searchRateLimit, async (c) => {
  const q = c.req.query("q") ?? "";
  // An invalid language scope degrades to searching all languages, as on
  // /entries: a mistyped scope should narrow nothing, not answer nothing.
  const requested = normalizeLanguageTag(c.req.query("l") ?? "");
  const languageID = isValidLanguageTag(requested) ? requested : "";
  try {
    const sources = await searchSources(q, languageID);
    const body: SourcesResponse = { sources };
    return c.json(body);
  } catch (err) {
    logError("GET /sources failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// A source is addressed by its OCLC number, so the number is normalized the
// same way the record key is — a client that pastes "(OCoLC)ocm00012345"
// reaches the same source as one that types "12345". 404 here is ordinary: an
// entry may cite a work nobody has described yet.
app.get("/sources/:oclc/currentRecord", async (c) => {
  const oclc = normalizeOclc(c.req.param("oclc"));
  if (oclc === null) {
    return c.json({ error: "invalid OCLC number" }, 400);
  }
  try {
    const record = await getCurrentSourceRecord(oclc);
    if (!record) return c.json({ error: "source not found" }, 404);
    return c.json(record);
  } catch (err) {
    logError("GET /sources/:oclc/currentRecord failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// The three search endpoints below carry `searchRateLimit` — the corpus-wide
// queries, and the only routes a crawler can point at something unbounded.
// Everything else is addressed by a key the caller had to learn first (an
// entryKey, a tag, an OCLC number), which makes it a read of one known thing
// rather than a question asked of the whole index, so none of them is limited:
// an entry page issuing five keyed reads must not spend a reader's search.
app.get("/entries", searchRateLimit, async (c) => {
  const q = c.req.query("q") ?? "";
  // An invalid language scope degrades to searching all languages.
  const requested = normalizeLanguageTag(c.req.query("l") ?? "");
  const languageID = isValidLanguageTag(requested) ? requested : "";
  try {
    const entries = await searchEntries(q, languageID);
    const body: EntriesResponse = { entries };
    return c.json(body);
  } catch (err) {
    logError("GET /entries failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// Translation search. The source language and a target are both required: with
// no target the search is monolingual, which is GET /entries. Invalid tags are
// refused rather than degraded, because a translation search silently answering
// about the wrong language is worse than an error.
app.get("/translate", searchRateLimit, async (c) => {
  const from = normalizeLanguageTag(c.req.query("from") ?? "");
  const to = normalizeLanguageTag(c.req.query("to") ?? "");
  if (!isValidLanguageTag(from) || !isValidLanguageTag(to)) {
    return c.json({ error: "invalid language tag" }, 400);
  }
  // An empty `depth=` is absent, not zero: Number("") is 0, which would clamp to
  // a one-hop search and silently answer a narrower question than was asked.
  const requested = c.req.query("depth");
  const parsed = requested === undefined || requested.trim() === "" ? NaN : Number(requested);
  const depth = Number.isFinite(parsed) ? parsed : TRANSLATE_DEFAULT_DEPTH;
  try {
    // getTranslations clamps the depth to the server's cap.
    return c.json(await getTranslations(c.req.query("q") ?? "", from, to, depth));
  } catch (err) {
    logError("GET /translate failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// Record URI → entry key. Declared **before** /entries/:key, which would
// otherwise match "resolve" as a key.
app.get("/entries/resolve", async (c) => {
  // Repeated ?uri= params rather than a comma list: an at:// URI is opaque and
  // splitting one on a delimiter is how a resolver starts corrupting input.
  const uris = c.req.queries("uri") ?? [];
  try {
    const body: EntryResolveResponse = {
      entries: await resolveEntryKeys(uris.slice(0, RESOLVE_URI_LIMIT)),
    };
    return c.json(body);
  } catch (err) {
    logError("GET /entries/resolve failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/entries/:key/relations", async (c) => {
  try {
    const entry = await getEntry(c.req.param("key"));
    if (!entry) return c.json({ error: "entry not found" }, 404);
    return c.json(await getEntryRelations(entry.key));
  } catch (err) {
    logError("GET /entries/:key/relations failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// The whole cognate component this entry sits in — not just its direct
// cognates. Unlike /translate there is no target and nothing to rank: the
// client draws what comes back. Bounded server-side, and the response says so
// when the component did not fit.
app.get("/entries/:key/cognates", async (c) => {
  try {
    const entry = await getEntry(c.req.param("key"));
    if (!entry) return c.json({ error: "entry not found" }, 404);
    return c.json(await getCognateNetwork(entry.key));
  } catch (err) {
    logError("GET /entries/:key/cognates failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

app.get("/entries/:key", async (c) => {
  try {
    const entry = await getEntry(c.req.param("key"));
    if (!entry) return c.json({ error: "entry not found" }, 404);
    return c.json(entry);
  } catch (err) {
    logError("GET /entries/:key failed", err);
    return c.json({ error: "database unavailable" }, 503);
  }
});

// Who is calling, when a route needs to know (ADR-0025).
const accounts = new AccountVerifier();

// Learning (ADR-0022): learners, the next-item draw, exercise documents, attempts.
app.route("/learn", learnRoutes(db, { accounts }));

// The leaderboards (ADR-0030): everybody who logged in (ADR-0032).
app.route("/leaderboards", leaderboardRoutes(db, accounts));
app.route("/activity", activityRoutes(db));

// Signs for the login of the site (ADR-0036).
app.route("/oauth", oauthRoutes(new LoginKey(db)));

// Corpora (ADR-0022): the store, the plugin page and the corpus viewer read these. Before them, the
// pages where people translate (ADR-0026), whose /corpora/contributions is not a corpus.
app.route("/corpora", contributionRoutes(db, accounts));
app.route("/corpora", corpusRoutes(db));

// The app's own texts, translated.
app.route("/interface", interfaceRoutes(db));

// The icon of the app in somebody's colours, for the home screen of a phone (ADR-0051).
app.route("/icons", iconRoutes);

// Courses (ADR-0023): a published course and its lessons. Never a draft.
app.route("/courses", courseRoutes(db, accounts));

// The course editor (ADR-0025): drafts and publication, for a plugin's verified owner only.
app.route("/editor", editorRoutes(db, accounts));

const port = Number(process.env.PORT ?? 8080);
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`leksis-api listening on :${info.port}`);
  // The consumer manages its own reconnection and never throws; this catch
  // only guards startup so a firehose problem cannot take down HTTP.
  // Idempotent; db:init does the same on deploy. A failure here only logs.
  const learning = ensureLearningCollections(db).catch((err) => logError("learning: collections not ensured", err));
  // After its collections, which a first deploy does not have yet.
  const corpora = ensureCorpusCollections(db)
    .catch((err) => logError("corpora: collections not ensured", err))
    .then(() => learning);
  corpora
    .then(startJetstream)
    .catch((err) => logError("jetstream: failed to start", err));
  // The store reads `courses`: on the first deploy with courses it must not wait for db:init's rebuilds.
  const courses = ensureCourseCollections(db).catch((err) => logError("courses: collections not ensured", err));
  corpora
    .then(() => courses)
    .then(() => startActivity(db))
    .catch((err) => logError("activity: failed to start", err));
  void Promise.all([learning, courses]).then(() => startNotices(db));
});
