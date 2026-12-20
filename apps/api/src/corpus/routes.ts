// `/corpora/*` read routes (ADR-0022): what the store, the plugin page and the corpus viewer
// read. Corpora are imported, never written through the API, so every route here is a GET.
//
// Private plugins (ADR-0022 §9): "what evaluates stays accessible, what teaches may be private".
// A private plugin is listed in the store (title, price), but its addresses are not browsable;
// its segments still turn up at random in normal play, through /learn/next.

import { Hono } from "hono";
import { aql, type Database } from "arangojs";
import {
  isValidLanguageTag,
  normalizeLanguageTag,
  type CorpusAddressRow,
  type CorpusSegmentsResponse,
  type CorpusViewResponse,
  type EditionRow,
  type PlayableLanguagesResponse,
  type PluginsResponse,
} from "@leksis/types";

const KEY = /^[a-z0-9][a-z0-9-]{0,99}$/;
const PAGE_MAX = 100;

const CORPUS_SUMMARY = `{ key: c._key, title: c.title, summary: c.summary, licence: c.licence, version: c.version,
  addresses: c.addresses, sourceLanguage: c.sourceLanguage, languages: c.languages, certified: c.certified }`;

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
        FILTER corpus.certified == true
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
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN ${CORPUS_SUMMARY}) }`,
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
          corpora: (FOR k IN p.corpora LET c = DOCUMENT("corpora", k) FILTER c != null RETURN ${CORPUS_SUMMARY}) }`,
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

  app.get("/:key/segments", async (c) => {
    const key = c.req.param("key");
    if (!KEY.test(key)) return c.json({ error: "invalid corpus key" }, 400);
    const language = normalizeLanguageTag(c.req.query("language") ?? "");
    if (!isValidLanguageTag(language)) return c.json({ error: "invalid language" }, 400);
    const from = Math.max(1, Math.floor(Number(c.req.query("from") ?? 1)) || 1);
    const limit = Math.min(PAGE_MAX, Math.max(1, Math.floor(Number(c.req.query("limit") ?? 50)) || 50));

    const head = await db.query(aql`
      LET c = DOCUMENT("corpora", ${key}) FILTER c != null
      LET p = DOCUMENT("plugins", c.plugin)
      RETURN { addresses: c.addresses, sourceLanguage: c.sourceLanguage, private: p.visibility == "private" }`);
    const corpus = (await head.next()) as { addresses: number; sourceLanguage: string; private: boolean } | undefined;
    if (!corpus) return c.json({ error: "corpus not found" }, 404);
    if (corpus.private) return c.json({ error: "this corpus belongs to a private plugin and cannot be browsed" }, 403);

    const to = Math.min(corpus.addresses, from + limit - 1);
    const addresses: string[] = [];
    for (let a = from; a <= to; a++) addresses.push(String(a));

    // Only the requested slice of each edition's rows leaves the database.
    const cursor = await db.query(aql`
      LET pick = (FOR l IN UNIQUE([${language}, ${corpus.sourceLanguage}])
        LET e = DOCUMENT("editions", CONCAT(${key}, ":", l))
        RETURN { language: l, rows: e == null ? {} : KEEP(e.rows, ${addresses}) })
      LET keys = UNIQUE(FLATTEN(FOR x IN pick RETURN VALUES(x.rows)[*].segment))
      RETURN { pick, texts: MERGE(FOR s IN segments FILTER s._key IN keys RETURN { [s._key]: s.text }) }`);
    const r = (await cursor.next()) as {
      pick: { language: string; rows: Record<string, EditionRow> }[];
      texts: Record<string, string>;
    };
    const rowsOf = (l: string) => r.pick.find((x) => x.language === l)?.rows ?? {};
    const mine = rowsOf(language);
    const source = rowsOf(corpus.sourceLanguage);
    const rows: CorpusAddressRow[] = addresses.map((a) => {
      const row = mine[a];
      const src = source[a];
      return {
        address: Number(a),
        source: src ? (r.texts[src.segment] ?? null) : null,
        text: row ? (r.texts[row.segment] ?? null) : null,
        state: row ? row.state : "to-translate",
        from: row?.from ?? null,
      };
    });
    const res: CorpusSegmentsResponse = { language, sourceLanguage: corpus.sourceLanguage, from, rows, addresses: corpus.addresses };
    return c.json(res);
  });

  return app;
}
