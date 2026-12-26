// `/corpora/*` read routes (ADR-0022): what the store, the plugin page and the corpus viewer
// read. Every route here is a GET; what people write is in ../contributions/.
//
// Private plugins (ADR-0022 §9): "what evaluates stays accessible, what teaches may be private".
// A private plugin is listed in the store (title, price). The sentences of a public one can be read
// where people translate them (ADR-0026), which reopens what the 2026-12-21 field report had closed.

import { Hono } from "hono";
import { aql, type Database } from "arangojs";
import {
  courseRating,
  type CorpusViewResponse,
  type PlayableLanguagesResponse,
  type PluginsResponse,
  type PluginSummary,
} from "@leksis/types";
import { RATINGS_OF_P } from "../courses/ratings";
import { logError } from "../log";

const KEY = /^[a-z0-9][a-z0-9-]{0,99}$/;

const CORPUS_SUMMARY = `{ key: c._key, title: c.title, summary: c.summary, licence: c.licence, version: c.version,
  addresses: c.addresses, sourceLanguage: c.sourceLanguage, languages: c.languages, levels: c.levels }`;

/** Of corpus `c`: what its files say of the difficulty of its sentences, in its own language. It reads them all. */
const DIFFICULTIES = `FIRST(
  FOR s IN segments
    FILTER s.origin.corpus == c._key AND s.language == c.sourceLanguage AND s.current == true
    COLLECT AGGREGATE sentences = SUM(1), graded = SUM(s.difficulty == null ? 0 : 1), lowest = MIN(s.difficulty), highest = MAX(s.difficulty)
    RETURN { sentences, graded: graded || 0, lowest, highest })`;

/** Of plugin `p`: whether it carries a course. Its lessons are read through `/courses`. */
const COURSE_SUMMARY = `FIRST(FOR k IN courses FILTER k._key == p._key RETURN { teaches: k.teaches, lessons: LENGTH(k.lessons) })`;

/** A plugin as it is sent, from its row. */
const rated = ({ stars: [count, sum], ...plugin }: Omit<PluginSummary, "rating"> & { stars: [number, number | null] }): PluginSummary => ({ ...plugin, rating: courseRating(count, sum ?? 0) });

export function corpusRoutes(db: Database): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });

  // Languages normal play can draw from: translated addresses of every corpus but those for reference.
  app.get("/languages", async (c) => {
    const cursor = await db.query(aql`
      FOR e IN editions
        LET corpus = DOCUMENT("corpora", e.corpus)
        FILTER corpus.purpose != "reference"
        COLLECT language = e.language AGGREGATE segments = SUM(e.counts.translated + e.counts.toVerify)
        FILTER segments > 0
        SORT segments DESC, language
        RETURN { language, segments }`);
    const res: PlayableLanguagesResponse = { languages: await cursor.all() };
    return c.json(res);
  });

  app.get("/plugins", async (c) => {
    const cursor = await db.query(
      `FOR p IN plugins
        SORT p.title
        RETURN { key: p._key, title: p.title, summary: p.summary, ownerDID: p.ownerDID, maintainers: p.maintainers || [], visibility: p.visibility,
          price: p.price,
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN ${CORPUS_SUMMARY}),
          course: ${COURSE_SUMMARY}, stars: ${RATINGS_OF_P} }`,
      {},
    );
    const res: PluginsResponse = { plugins: (await cursor.all()).map(rated) };
    return c.json(res);
  });

  app.get("/plugins/:key", async (c) => {
    const key = c.req.param("key");
    if (!KEY.test(key)) return c.json({ error: "invalid plugin key" }, 400);
    const cursor = await db.query(
      `LET p = DOCUMENT("plugins", @key) FILTER p != null
        RETURN { key: p._key, title: p.title, summary: p.summary, ownerDID: p.ownerDID, maintainers: p.maintainers || [], visibility: p.visibility,
          price: p.price,
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN MERGE(${CORPUS_SUMMARY}, { difficulties: ${DIFFICULTIES} })),
          course: ${COURSE_SUMMARY}, stars: ${RATINGS_OF_P} }`,
      { key },
    );
    const plugin = await cursor.next();
    if (!plugin) return c.json({ error: "plugin not found" }, 404);
    return c.json(rated(plugin));
  });

  app.get("/:key", async (c) => {
    const key = c.req.param("key");
    if (!KEY.test(key)) return c.json({ error: "invalid corpus key" }, 400);
    const cursor = await db.query(`
      LET c = DOCUMENT("corpora", @key) FILTER c != null
      LET p = DOCUMENT("plugins", c.plugin)
      RETURN {
        corpus: MERGE(UNSET(c, "_key", "_id", "_rev", "closures", "levelsFromApp"), { key: c._key, difficulties: ${DIFFICULTIES}, closed: LENGTH((c.closures || [])[* FILTER CURRENT.to == null]) > 0 }),
        plugin: { key: p._key, title: p.title, ownerDID: p.ownerDID, maintainers: p.maintainers || [], visibility: p.visibility, price: p.price },
        editions: (FOR e IN editions FILTER e.corpus == c._key
          SORT e.completion DESC, e.language
          RETURN { language: e.language, counts: e.counts, completion: e.completion }),
        browsable: p.visibility != "private"
      }`, { key });
    const res = (await cursor.next()) as CorpusViewResponse | undefined;
    if (!res) return c.json({ error: "corpus not found" }, 404);
    return c.json(res);
  });

  return app;
}
