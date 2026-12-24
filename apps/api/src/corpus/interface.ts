// GET /interface/:tag: the app's own texts in a language, read from the interface corpus, what people
// corrected in its English, and the languages it can be shown in. The app keeps the answer, so this is asked once per visit.

import { createHash } from "node:crypto";
import { Hono } from "hono";
import { compress } from "hono/compress";
import { aql, type Database } from "arangojs";
import {
  INTERFACE_CORPUS,
  INTERFACE_SOURCE,
  isValidLanguageTag,
  normalizeLanguageTag,
  type EditionDoc,
  type InterfaceLanguage,
  type InterfaceResponse,
} from "@leksis/types";
import { logError } from "../log";

type EditionHead = Pick<EditionDoc, "language" | "counts"> & { rev: string };

/** English, then the languages with at least one text, the most complete first. */
export function interfaceLanguages(editions: readonly Pick<EditionDoc, "language" | "counts">[]): InterfaceLanguage[] {
  const others = editions
    .filter((e) => e.language !== INTERFACE_SOURCE)
    .map(({ language, counts }) => {
      const done = counts.translated + counts.toVerify;
      const all = done + Math.max(0, counts.toTranslate);
      return { tag: language, completion: all ? Math.floor((done / all) * 100) : 0, done };
    })
    .filter((l) => l.done > 0)
    .sort((a, b) => b.completion - a.completion || a.tag.localeCompare(b.tag));
  return [{ tag: INTERFACE_SOURCE, completion: 100 }, ...others.map(({ tag, completion }) => ({ tag, completion }))];
}

export function interfaceRoutes(db: Database): Hono {
  const app = new Hono();
  /** The last answer per language, good for as long as no edition of the corpus is written. */
  const kept = new Map<string, { revs: string; body: string; etag: string }>();

  app.onError((err, c) => {
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });
  app.use(compress());

  app.get("/:tag", async (c) => {
    const tag = normalizeLanguageTag(c.req.param("tag"));
    if (!isValidLanguageTag(tag)) return c.json({ error: "invalid language tag" }, 400);

    const heads = await db.query(aql`
      FOR e IN editions FILTER e.corpus == ${INTERFACE_CORPUS} SORT e.language
        RETURN { language: e.language, counts: e.counts, rev: e._rev }`);
    const editions = (await heads.all()) as EditionHead[];
    const revs = editions.map((e) => e.rev).join();
    // Languages without texts share one answer: a tag made up by a caller takes no memory.
    const has = tag !== INTERFACE_SOURCE && editions.some((e) => e.language === tag);
    const slot = has ? tag : INTERFACE_SOURCE;
    let answer = kept.get(slot);
    if (answer?.revs !== revs) {
      const cursor = await db.query(aql`
        FOR e IN editions FILTER ${has} AND e.corpus == ${INTERFACE_CORPUS} AND e.language == ${tag}
          LET source = DOCUMENT("editions", ${`${INTERFACE_CORPUS}:${INTERFACE_SOURCE}`}).rows
          FOR address IN ATTRIBUTES(e.rows)
            LET key = DOCUMENT("segments", source[address].segment).origin.label
            FILTER key != null
            RETURN [key, DOCUMENT("segments", e.rows[address].segment).text]`);
      // The app holds its English itself: only the texts somebody else wrote are given.
      const corrected = await db.query(aql`
        FOR e IN editions FILTER e.corpus == ${INTERFACE_CORPUS} AND e.language == ${INTERFACE_SOURCE}
          FOR address IN ATTRIBUTES(e.rows)
            FILTER e.rows[address].contributed == true AND e.rows[address].rejected != true
            LET s = DOCUMENT("segments", e.rows[address].segment)
            FILTER s.author != "import" AND s.origin.label != null
            RETURN [s.origin.label, s.text]`);
      const pairs = (rows: unknown[]) => Object.fromEntries((rows as [string, string | null][]).filter((t): t is [string, string] => !!t[1]));
      const res: InterfaceResponse = { languages: interfaceLanguages(editions), texts: pairs(await cursor.all()), english: pairs(await corrected.all()) };
      const body = JSON.stringify(res);
      answer = { revs, body, etag: `W/"${createHash("sha256").update(body).digest("hex").slice(0, 20)}"` };
      kept.set(slot, answer);
    }
    // A correction shows within a minute; until something changes, a return visit costs a 304.
    c.header("Cache-Control", "public, max-age=60");
    c.header("ETag", answer.etag);
    c.header("Vary", "Accept-Encoding");
    if (c.req.header("If-None-Match")?.includes(answer.etag.slice(2))) return c.body(null, 304);
    return c.body(answer.body, 200, { "Content-Type": "application/json; charset=UTF-8" });
  });

  return app;
}
