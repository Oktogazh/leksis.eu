// The pages where people translate (ADR-0026, ADR-0027), under `/corpora`. Reading needs no account. Sentences and
// votes are never sent here: they are records on their author's PDS, and come by the firehose. Only
// what is not a sentence goes through the API, for a verified account (ADR-0025): adding a language to
// a corpus, and the powers of its owner.

import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { aql, type Database } from "arangojs";
import {
  ACCOUNT_METHODS,
  CONTRIBUTIONS_LIMIT,
  EDIT_VIEWS,
  INTERFACE_CORPUS,
  isLevelRange,
  LEVEL_RANGE_MAX,
  MAX_MAINTAINERS,
  type CorpusLevelsRequest,
  type MaintainersRequest,
  type MaintainersResponse,
  isContributionLanguage,
  normalizeLanguageTag,
  SEGMENT_MAX_GRAPHEMES,
  SENTENCE_FILTERS,
  type AccountMethod,
  type AddSentenceRequest,
  type AddSentenceResponse,
  type ContributionsResponse,
  type EditView,
  type DeleteCorpusRequest,
  type HideCommentRequest,
  type ImportTranslationsRequest,
  IMPORT_MAX_BYTES,
  type ImportCorpusRequest,
  type OwnCorporaResponse,
  JUDGE_ORDERS,
  JUDGE_SKIP_LIMIT,
  type JudgeOrder,
  type SentenceFilter,
  type SentenceLanguagesResponse,
  WRITE_AHEAD_LIMIT,
} from "@leksis/types";
import { AccountError, type AccountVerifier } from "../account/verify";
import { clientIp, Limiter } from "../learning/routes";
import { logError } from "../log";
import { AddedError, addSentence, editSentences, ownCorpora, putSentenceBack, removeSentence } from "../corpus/added";
import { bringCorpus, maintains, oneImport } from "../corpus/bring";
import { deleteCorpora } from "../corpus/delete";
import { bringTranslations } from "../corpus/translations";
import { Uploaders } from "../corpus/uploaders";
import { LearnError } from "../learning/service";
import { getComments, hideComment } from "./comments";
import { getJudge, getWork, getWrite, type JudgeQuery } from "./judge";
import { getContributions, getSentence, getSentences, getWritten, textsElsewhere } from "./read";
import { change, corpusInfo, corpusSentences, direct, isClosed, openEdition, type CorpusInfo } from "./settle";

/** Languages one account may have added and that still hold no sentence. */
const MAX_EMPTY_LANGUAGES = 5;
const KEY = /^[a-z0-9][a-z0-9-]{0,63}$/;

class RouteError extends Error {
  constructor(public status: 400 | 403 | 404 | 409 | 503, message: string) {
    super(message);
  }
}

export function contributionRoutes(db: Database, accounts: AccountVerifier, uploaders = new Uploaders()): Hono {
  const app = new Hono();
  const requests = new Limiter(1_000);
  /** By address. Generous, since a class may share one: each call goes through whole corpora. */
  const choices = new Limiter(3_000);
  const readers = new Limiter(3_000);

  app.onError((err, c) => {
    if (err instanceof RouteError || err instanceof AccountError || err instanceof LearnError || err instanceof AddedError) return c.json({ error: err.message }, err.status);
    logError(`${c.req.method} ${c.req.path} failed`, err);
    return c.json({ error: "database unavailable" }, 503);
  });

  const key = (c: Context): string => {
    const k = c.req.param("corpus") ?? "";
    if (!KEY.test(k)) throw new RouteError(400, "invalid corpus key");
    return k;
  };
  const tag = (value: string | undefined, name: string): string => {
    const t = normalizeLanguageTag(value ?? "");
    if (!isContributionLanguage(t)) throw new RouteError(400, `invalid ${name}`);
    return t;
  };
  const whole = (value: string | undefined, name: string, fallback: number, min: number, max: number): number => {
    if (value === undefined) return fallback;
    const n = Number(value);
    if (!/^\d+$/.test(value) || n < min || n > max) throw new RouteError(400, `invalid ${name}`);
    return n;
  };
  const info = async (k: string): Promise<CorpusInfo> => {
    const found = await corpusInfo(direct(db), k);
    if (!found) throw new RouteError(404, "corpus not found");
    return found;
  };
  /** A corpus whose sentences may be read: not those of a private plugin (ADR-0022 §9). */
  const readable = async (c: Context): Promise<CorpusInfo> => {
    const found = await info(key(c));
    if (found.private) throw new RouteError(403, "this corpus is private");
    c.header("Cache-Control", "no-cache");
    return found;
  };
  const caller = async (c: Context, method: AccountMethod): Promise<string> => {
    requests.check(clientIp(c));
    c.header("Cache-Control", "no-store");
    return accounts.verify(c.req.header("authorization"), method);
  };
  const owned = async (c: Context, method: AccountMethod): Promise<{ did: string; corpus: CorpusInfo }> => {
    const did = await caller(c, method);
    const corpus = await info(key(c));
    if (corpus.owner !== did) throw new RouteError(403, "only the owner of this corpus can do this");
    return { did, corpus };
  };
  /** A corpus whose sentences the caller may change: its owner, and those the owner lets do it (ADR-0050). */
  const edited: typeof owned = async (c, method) => {
    const did = await caller(c, method);
    const corpus = await info(key(c));
    if (corpus.owner !== did && !corpus.maintainers.includes(did)) throw new RouteError(403, "only the owner of this corpus, or somebody they chose, can do this");
    return { did, corpus };
  };
  const body = async <T extends object>(c: Context): Promise<Partial<T>> => {
    const b: unknown = await c.req.json().catch(() => null);
    if (typeof b !== "object" || b === null) throw new RouteError(400, "invalid JSON body");
    return b as Partial<T>;
  };
  const small = bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "too long" }, 413) });

  // What became of records just written: the app asks until none is `unknown`.
  app.get("/contributions", async (c) => {
    const uris = c.req.queries("uri") ?? [];
    if (!uris.length || uris.length > CONTRIBUTIONS_LIMIT) throw new RouteError(400, `send 1 to ${CONTRIBUTIONS_LIMIT} uri`);
    c.header("Cache-Control", "no-store");
    return c.json({ contributions: await getContributions(db, uris) } satisfies ContributionsResponse);
  });

  const account = (c: Context, name: string): string | null => {
    const did = c.req.query(name) ?? null;
    if (did !== null && !/^did:[a-z]+:[A-Za-z0-9._:%-]{1,256}$/.test(did)) throw new RouteError(400, `invalid ${name}`);
    return did;
  };

  // What is left to write and to judge in a language, by corpus.
  app.get("/work", async (c) => {
    choices.check(clientIp(c));
    c.header("Cache-Control", "no-store");
    return c.json(await getWork(db, tag(c.req.query("language"), "language"), account(c, "voter")));
  });

  const oneCorpus = (c: Context): string | null => {
    const corpus = c.req.query("corpus") ?? null;
    if (corpus !== null && !KEY.test(corpus)) throw new RouteError(400, "invalid corpus key");
    return corpus;
  };

  /** What both choices ask. The level comes from the browser: it only chooses what is shown to it. */
  const wanted = (c: Context): JudgeQuery => {
    choices.check(clientIp(c));
    const order = c.req.query("order") ?? "mixed";
    if (!(JUDGE_ORDERS as readonly string[]).includes(order)) throw new RouteError(400, `order: ${JUDGE_ORDERS.join(", ")}`);
    const corpus = oneCorpus(c);
    const after = c.req.query("after") ?? null;
    if (after !== null && !/^[a-z0-9][a-z0-9-]{0,63}\.\d{1,15}$/.test(after)) throw new RouteError(400, "invalid after");
    c.header("Cache-Control", "no-store");
    return {
      language: tag(c.req.query("language"), "language"), corpus, voter: account(c, "voter"), order: order as JudgeOrder, after,
      level: c.req.query("level") === undefined ? null : whole(c.req.query("level"), "level", 0, 0, 4000),
      not: (c.req.query("not") ?? "").split(",").filter(Boolean).slice(0, JUDGE_SKIP_LIMIT),
    };
  };
  /** Languages asked for: `fr,cy`. */
  const languages = (c: Context): string[] => [...new Set((c.req.query("with") ?? "").split(",").filter(Boolean).slice(0, 10).map((t) => tag(t, "with")))];

  // A sentence to judge, and sentences to write.
  app.get("/judge", async (c) => c.json(await getJudge(db, wanted(c))));
  app.get("/write", async (c) => c.json(await getWrite(db, { ...wanted(c), help: languages(c), limit: whole(c.req.query("limit"), "limit", 1, 1, WRITE_AHEAD_LIMIT) })));

  app.get("/written", async (c) => {
    const author = account(c, "author");
    if (author === null) throw new RouteError(400, "send author");
    const language = c.req.query("language");
    c.header("Cache-Control", "no-store");
    return c.json(await getWritten(db, {
      author, language: language === undefined ? null : tag(language, "language"), corpus: oneCorpus(c), help: languages(c),
      before: whole(c.req.query("before"), "before", Number.MAX_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER),
    }));
  });

  // What the owner of a corpus adds to it (ADR-0038).
  app.get("/own", async (c) => c.json({ corpora: await ownCorpora(db, await caller(c, ACCOUNT_METHODS.getOwnCorpora)) } satisfies OwnCorporaResponse));
  // The files of a corpus, checked, then written (ADR-0042). Who asks is known before the files are read.
  app.post("/import", async (c, next) => {
    const did = await caller(c, ACCOUNT_METHODS.importCorpus);
    const helps = await maintains(db, did);
    const mayAdd = await uploaders.may(did).catch(() => {
      if (helps) return false;
      throw new RouteError(503, "the account's identity cannot be read now, try again");
    });
    if (!mayAdd && !helps) throw new RouteError(403, "this account cannot add a plugin");
    c.set("asker" as never, { did, mayAdd } as never);
    await next();
  }, bodyLimit({ maxSize: IMPORT_MAX_BYTES, onError: (c) => c.json({ error: "too long" }, 413) }), async (c) => {
    const { did, mayAdd } = c.get("asker" as never) as { did: string; mayAdd: boolean };
    return c.json(await bringCorpus(db, did, mayAdd, await body<ImportCorpusRequest>(c)));
  });
  app.post("/:corpus/added", small, async (c) => {
    const { did, corpus } = await edited(c, ACCOUNT_METHODS.addSentence);
    return c.json({ address: await addSentence(db, did, corpus, await body<AddSentenceRequest>(c)) } satisfies AddSentenceResponse, 201);
  });
  // Translations for a corpus that is there, and the end of a corpus or a plugin (ADR-0046).
  app.post("/:corpus/files", async (c, next) => {
    c.set("own" as never, (await edited(c, ACCOUNT_METHODS.importTranslations)) as never);
    await next();
  }, bodyLimit({ maxSize: IMPORT_MAX_BYTES, onError: (c) => c.json({ error: "too long" }, 413) }), async (c) => {
    const { did, corpus } = c.get("own" as never) as Awaited<ReturnType<typeof owned>>;
    return c.json(await oneImport(async () => bringTranslations(db, did, corpus, await body<ImportTranslationsRequest>(c))));
  });
  // The levels a corpus is for, and who may edit the sentences of a plugin (ADR-0050).
  app.put("/:corpus/levels", small, async (c) => {
    const { corpus } = await edited(c, ACCOUNT_METHODS.setCorpusLevels);
    if (corpus.key === INTERFACE_CORPUS) throw new RouteError(403, "the texts of the app are not played");
    const { levels } = await body<CorpusLevelsRequest>(c);
    if (levels !== null && !isLevelRange(levels)) throw new RouteError(400, `send levels: null, or {from, to}, whole numbers, from 0 to ${LEVEL_RANGE_MAX}`);
    const kept = levels && { from: levels.from, to: levels.to };
    await change(db, (query) => query(aql`UPDATE ${corpus.key} WITH { levels: ${kept}, levelsFromApp: true } IN corpora`));
    return c.json({ levels: kept } satisfies CorpusLevelsRequest);
  });
  app.put("/plugins/:plugin/maintainers", small, async (c) => {
    const did = await caller(c, ACCOUNT_METHODS.setMaintainers);
    const plugin = c.req.param("plugin");
    if (!KEY.test(plugin)) throw new RouteError(400, "invalid plugin key");
    const [there] = await direct(db)<{ owner: string; maintainers: string[] }>(aql`
      LET p = DOCUMENT("plugins", ${plugin}) FILTER p != null RETURN { owner: p.ownerDID, maintainers: p.maintainers || [] }`);
    if (!there) throw new RouteError(404, "plugin not found");
    if (there.owner !== did) throw new RouteError(403, "only the owner of this plugin can edit it");
    const { maintainers: asked } = await body<MaintainersRequest>(c);
    if (!Array.isArray(asked) || asked.length > MAX_MAINTAINERS || !asked.every((x) => typeof x === "string" && x.length <= 300)) throw new RouteError(400, `send maintainers: ${MAX_MAINTAINERS} handles or DIDs at most`);
    const found: string[] = [];
    for (const x of asked) {
      found.push(there.maintainers.includes(x) ? x : (await uploaders.identify(x).catch(() => {
        throw new RouteError(404, "no such account");
      })).did);
    }
    const maintainers = [...new Set(found)].filter((x) => x !== did);
    await direct(db)(aql`UPDATE ${plugin} WITH { maintainers: ${maintainers} } IN plugins`);
    return c.json({ maintainers } satisfies MaintainersResponse);
  });
  app.post("/:corpus/delete", small, async (c) => {
    const { did, corpus } = await owned(c, ACCOUNT_METHODS.deleteCorpus);
    const { check } = await body<DeleteCorpusRequest>(c);
    const [plugin] = await direct(db)<string>(aql`RETURN DOCUMENT("corpora", ${corpus.key}).plugin`);
    return c.json(await oneImport(() => deleteCorpora(db, did, plugin!, corpus.key, check !== false)));
  });
  app.post("/plugins/:plugin/delete", small, async (c) => {
    const did = await caller(c, ACCOUNT_METHODS.deleteCorpus);
    const plugin = c.req.param("plugin");
    if (!KEY.test(plugin)) throw new RouteError(400, "invalid plugin key");
    const { check } = await body<DeleteCorpusRequest>(c);
    return c.json(await oneImport(() => deleteCorpora(db, did, plugin, null, check !== false)));
  });
  // Its sentences as its owner sees them, taken out and put back (ADR-0041).
  app.get("/:corpus/edit", async (c) => {
    const { did, corpus } = await edited(c, ACCOUNT_METHODS.editSentences);
    const view = c.req.query("view") ?? "all";
    if (!(EDIT_VIEWS as readonly string[]).includes(view)) throw new RouteError(400, `view: ${EDIT_VIEWS.join(", ")}`);
    const search = c.req.query("q") ?? "";
    if (search.length > SEGMENT_MAX_GRAPHEMES) throw new RouteError(400, "invalid q");
    return c.json(await editSentences(db, did, corpus.key, { view: view as EditView, search, after: whole(c.req.query("after"), "after", 0, 0, Number.MAX_SAFE_INTEGER), help: languages(c) }));
  });
  app.delete("/:corpus/edit/:address", async (c) => {
    const { did, corpus } = await edited(c, ACCOUNT_METHODS.removeSentence);
    await removeSentence(db, did, corpus, whole(c.req.param("address"), "address", 0, 1, Number.MAX_SAFE_INTEGER));
    return c.json({});
  });
  app.put("/:corpus/edit/:address", async (c) => {
    const { did, corpus } = await edited(c, ACCOUNT_METHODS.putSentenceBack);
    await putSentenceBack(db, did, corpus, whole(c.req.param("address"), "address", 0, 1, Number.MAX_SAFE_INTEGER));
    return c.json({});
  });

  app.get("/:corpus/sentences", async (c) => {
    const corpus = await readable(c);
    const filter = c.req.query("filter") ?? "all";
    if (!(SENTENCE_FILTERS as readonly string[]).includes(filter)) throw new RouteError(400, `filter: ${SENTENCE_FILTERS.join(", ")}`);
    const res = await getSentences(
      db, corpus, tag(c.req.query("language"), "language"), tag(c.req.query("from") ?? corpus.sourceLanguage, "from"), filter as SentenceFilter,
      whole(c.req.query("after"), "after", 0, 0, Number.MAX_SAFE_INTEGER), whole(c.req.query("limit"), "limit", 50, 1, 200),
    );
    return c.json(res);
  });

  app.get("/:corpus/sentences/:address", async (c) => {
    const corpus = await readable(c);
    const voter = account(c, "voter");
    // Who asks counts only for the weights, which are told to the voter alone.
    const asked = c.req.header("authorization") !== undefined;
    if (asked) readers.check(clientIp(c));
    const own = asked && (await accounts.verify(c.req.header("authorization"), ACCOUNT_METHODS.getOwnVotes)) === voter;
    if (asked) c.header("Cache-Control", "no-store");
    const res = await getSentence(
      db, corpus, tag(c.req.query("language"), "language"), whole(c.req.param("address"), "address", 0, 1, Number.MAX_SAFE_INTEGER),
      tag(c.req.query("from") ?? corpus.sourceLanguage, "from"), languages(c), voter, whole(c.req.query("atLeast"), "atLeast", 0, 0, 10), own,
    );
    if (!res) throw new RouteError(404, "this corpus has no such sentence for this language");
    return c.json(res);
  });

  app.get("/:corpus/sentences/:address/languages", async (c) => {
    const corpus = await readable(c);
    const address = whole(c.req.param("address"), "address", 0, 1, Number.MAX_SAFE_INTEGER);
    return c.json({ languages: await textsElsewhere(db, corpus.key, tag(c.req.query("language"), "language"), address) } satisfies SentenceLanguagesResponse);
  });

  // The comments on a sentence. A hidden one is served to the corpus's owner alone, who says so with a token.
  app.get("/:corpus/sentences/:address/comments", async (c) => {
    const corpus = await readable(c);
    const place = { corpus: corpus.key, language: tag(c.req.query("language"), "language"), address: whole(c.req.param("address"), "address", 0, 1, Number.MAX_SAFE_INTEGER) };
    const asOwner = c.req.header("authorization") !== undefined;
    if (asOwner) await owned(c, ACCOUNT_METHODS.getComments);
    c.header("Cache-Control", "no-store");
    return c.json(await getComments(db, place, asOwner));
  });

  app.put("/:corpus/comments/hidden", small, async (c) => {
    const { did, corpus } = await owned(c, ACCOUNT_METHODS.hideComment);
    const { uri, hidden } = await body<HideCommentRequest>(c);
    if (typeof uri !== "string" || typeof hidden !== "boolean") throw new RouteError(400, "send uri, and hidden: true or false");
    if (!(await hideComment(db, corpus.key, uri, hidden, did))) throw new RouteError(404, "no such comment in this corpus");
    return c.json({ hidden });
  });

  // Add a language. It writes an empty edition and nothing on the account: the first sentence is what
  // tells, and a language whose sentences are read again from the PDSs comes back with them.
  app.put("/:corpus/languages/:tag", async (c) => {
    const did = await caller(c, ACCOUNT_METHODS.addCorpusLanguage);
    const corpus = await info(key(c));
    const language = tag(c.req.param("tag"), "language tag");
    if ((corpus.private || isClosed(corpus)) && corpus.owner !== did) throw new RouteError(403, "this corpus is closed to changes");
    const added = await change(db, async (query) => {
      const [state] = await query<{ there: boolean; empty: number }>(aql`
        RETURN {
          there: DOCUMENT("editions", ${`${corpus.key}:${language}`}) != null,
          empty: LENGTH(FOR e IN editions FILTER e.addedBy == ${did} AND e.counts.translated + e.counts.toVerify == 0 RETURN 1)
        }`);
      if (state!.there) return false;
      if (state!.empty >= MAX_EMPTY_LANGUAGES) throw new RouteError(409, "translate a first sentence in the languages you added before adding another");
      return openEdition(query, corpus.key, language, did, await corpusSentences(db, query, corpus.key, corpus.sourceLanguage));
    });
    return c.json({ language, added }, added ? 201 : 200);
  });

  app.put("/:corpus/closed", small, async (c) => {
    const { corpus } = await owned(c, ACCOUNT_METHODS.closeCorpus);
    const { closed } = await body<{ closed: boolean }>(c);
    if (typeof closed !== "boolean") throw new RouteError(400, "send closed: true or false");
    await change(db, async (query) => {
      const now = new Date().toISOString();
      const [closures = []] = await query<CorpusInfo["closures"]>(aql`RETURN DOCUMENT("corpora", ${corpus.key}).closures || []`);
      if (isClosed({ closures }) === closed) return;
      const next = closed ? [...closures, { from: now, to: null }] : closures.map((x) => (x.to === null ? { ...x, to: now } : x));
      await query(aql`UPDATE ${corpus.key} WITH { closures: ${next} } IN corpora`);
    });
    return c.json({ closed });
  });

  return app;
}
