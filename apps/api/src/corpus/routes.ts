// `/corpora/*` read routes (ADR-0022): what the store, the plugin page and the corpus viewer
// read. Corpora are imported, never written through the API, so every route here is a GET.
//
// Private plugins (ADR-0022 §9): "what evaluates stays accessible, what teaches may be private".
// A private plugin is listed in the store (title, price). Since the 2026-12-21 field report no
// corpus's sentences are browsable at all (they gave learners the answers): segments reach a
// reader only at random in normal play, through /learn/next.

import { Hono } from "hono";
import { aql, type Database } from "arangojs";
import {
  type CorpusViewResponse,
  type PlayableLanguagesResponse,
  type PluginsResponse,
} from "@leksis/types";

const KEY = /^[a-z0-9][a-z0-9-]{0,99}$/;

const CORPUS_SUMMARY = `{ key: c._key, title: c.title, summary: c.summary, licence: c.licence, version: c.version,
  addresses: c.addresses, sourceLanguage: c.sourceLanguage, languages: c.languages, certified: c.certified }`;

/** Of plugin `p`: whether it carries a course. Its lessons are read through `/courses`. */
const COURSE_SUMMARY = `FIRST(FOR k IN courses FILTER k._key == p._key RETURN { teaches: k.teaches, lessons: LENGTH(k.lessons) })`;

export function corpusRoutes(db: Database): Hono {
  const app = new Hono();

  app.onError((err, c) => {
    console.error(`${c.req.method} ${c.req.path} failed:`, err);
    return c.json({ error: "database unavailable" }, 503);
  });

  // Languages normal play can draw from: translated addresses of certified corpora.
  app.get("/languages", async (c) => {
    const cursor = await db.query(aql`
      FOR e IN editions
        LET corpus = DOCUMENT("corpora", e.corpus)
        FILTER corpus.certified == true AND corpus.purpose != "reference"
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
        SORT p.certified DESC, p.title
        RETURN { key: p._key, title: p.title, summary: p.summary, ownerDID: p.ownerDID, visibility: p.visibility,
          price: p.price, certified: p.certified,
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN ${CORPUS_SUMMARY}),
          course: ${COURSE_SUMMARY} }`,
      {},
    );
    const res: PluginsResponse = { plugins: await cursor.all() };
    return c.json(res);
  });

  app.get("/plugins/:key", async (c) => {
    const key = c.req.param("key");
    if (!KEY.test(key)) return c.json({ error: "invalid plugin key" }, 400);
    const cursor = await db.query(
      `LET p = DOCUMENT("plugins", @key) FILTER p != null
        RETURN { key: p._key, title: p.title, summary: p.summary, ownerDID: p.ownerDID, visibility: p.visibility,
          price: p.price, certified: p.certified,
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN ${CORPUS_SUMMARY}),
          course: ${COURSE_SUMMARY} }`,
      { key },
    );
    const plugin = await cursor.next();
    if (!plugin) return c.json({ error: "plugin not found" }, 404);
    return c.json(plugin);
  });

  app.get("/:key", async (c) => {
    const key = c.req.param("key");
    if (!KEY.test(key)) return c.json({ error: "invalid corpus key" }, 400);
    const cursor = await db.query(aql`
      LET c = DOCUMENT("corpora", ${key}) FILTER c != null
      LET p = DOCUMENT("plugins", c.plugin)
      RETURN {
        corpus: MERGE(UNSET(c, "_key", "_id", "_rev"), { key: c._key }),
        plugin: { key: p._key, title: p.title, visibility: p.visibility, price: p.price },
        editions: (FOR e IN editions FILTER e.corpus == c._key
          SORT e.completion DESC, e.language
          RETURN { language: e.language, counts: e.counts, completion: e.completion }),
        browsable: p.visibility != "private"
      }`);
    const res = (await cursor.next()) as CorpusViewResponse | undefined;
    if (!res) return c.json({ error: "corpus not found" }, 404);
    return c.json(res);
  });

  return app;
}
