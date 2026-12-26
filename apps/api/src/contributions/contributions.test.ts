// The whole path, from a firehose event to what is read, on a scratch database: only when
// CONTRIBUTIONS_TEST_DB names one (it is emptied). CI has no ArangoDB.
//
//   CONTRIBUTIONS_TEST_DB=leksis_contributions_test node --env-file=.env --import tsx --test src/contributions/contributions.test.ts

import assert from "node:assert/strict";
import { test } from "node:test";
import { Secp256k1Keypair } from "@atproto/crypto";
import { createServiceJwt } from "@atproto/xrpc-server";
import {
  ACCOUNT_METHODS, commentRecord, LEKSIS_COMMENT_COLLECTION, LEKSIS_RATING_COLLECTION, LEKSIS_SEGMENT_COLLECTION, ratingRecord, LEKSIS_SERVICE_DID, LEKSIS_VOTE_COLLECTION, segmentRecord, voteKey, voteRecord,
  type AccountMethod, type EditSentencesResponse, type AddSentenceResponse, type DeleteCorpusResponse, type ImportTranslationsResponse, type OwnCorporaResponse, type MaintainersResponse, type CommentsResponse, type ContributionsResponse, type CorpusLine, type CorpusManifest, type CorpusViewResponse, type CourseContent, type EditionDoc, type ImportCorpusResponse, type InterfaceResponse,
  type JudgeResponse, type SentenceLanguagesResponse, type SentenceResponse, type SentencesResponse, type SentenceRef, type VoteSide, type WorkResponse, type WriteResponse, type WrittenResponse, type PluginsResponse, type PluginSummary,
} from "@leksis/types";
import { aql, Database } from "arangojs";
import { Hono } from "hono";
import { AccountVerifier } from "../account/verify";
import type { LoadedCorpus } from "../corpus/format";
import { writeCorpus } from "../corpus/import";
import { interfaceRoutes } from "../corpus/interface";
import { corpusRoutes } from "../corpus/routes";
import { practiceCorpora } from "../courses/publish";
import { ensureCourseCollections } from "../courses/schema";
import { ensureLearningCollections } from "../learning/schema";
import { LearningService } from "../learning/service";
import { COMMENTS_PER_WINDOW } from "./comments";
import { ingestContribution, ingestContributionEvent, LANGUAGES_PER_DAY, RECORDS_PER_SENTENCE, type ContributionEvent } from "./ingest";
import { rebuildAccount } from "./rebuild";
import { contributionRoutes } from "./routes";
import { settleCorpus, sweepWithdrawn } from "./settle";
import type { Uploaders } from "../corpus/uploaders";

const did = (c: string) => `did:plc:${c.repeat(24)}`;
const [OWNER, ANA, BOB, CAT] = ["a", "b", "c", "d"].map(did) as [string, string, string, string];
const NOW = "2026-12-01T00:00:00.000Z";

const manifest = (id: string, files: string[], purpose?: "reference"): CorpusManifest => ({
  format: 1, id, title: id, summary: "s", citation: "c", version: "1.0.0", sourceLanguage: files[0]!, addresses: 99,
  plugin: { id: `p-${id}`, title: id, summary: "s", visibility: "public", price: null },
  files: Object.fromEntries(files.map((t) => [t, `${t}.jsonl`])), ...(purpose && { purpose }),
});
/** Without the order of the keys, which means nothing. */
const canonical = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v), 1);
const lines = (texts: string[], from?: string): CorpusLine[] => texts.map((text, i) => ({ address: i + 1, text, ...(from && { from }), label: `x ${i + 1}` }));
const invented = (over: { en?: string[]; fr?: string[] } = {}): LoadedCorpus => ({
  manifest: manifest("inv", ["en", "fr"]),
  lines: new Map([["en", lines(over.en ?? ["One dog.", "Two dogs.", "Three dogs.", "Four dogs."])], ["fr", lines(over.fr ?? ["Un chien.", "Deux chiens.", "Trois chiens."], "en")]]),
});
const app18n = (): LoadedCorpus => ({
  manifest: manifest("leksis-interface", ["en"], "reference"),
  lines: new Map([["en", [
    { address: 1, text: "Hello {{name}}", label: "home.hello" }, { address: 2, text: "Store", label: "nav.store" },
    { address: 3, text: "{{count}} day", label: "d_one", tags: ["plural:one"] }, { address: 4, text: "{{count}} days", label: "d_other", tags: ["plural:other"] },
    { address: 5, text: "{{count}} days", label: "d_few", tags: ["plural:few"] },
  ]]]),
});

test("contributions, from the firehose to the reader", { skip: !process.env.CONTRIBUTIONS_TEST_DB }, async (t) => {
  const name = process.env.CONTRIBUTIONS_TEST_DB!;
  assert.match(name, /test/, "a scratch database: it is emptied");
  const system = new Database({ url: process.env.ARANGO_URL ?? "http://127.0.0.1:8529", auth: { username: process.env.ARANGO_USER ?? "root", password: process.env.ARANGO_PASSWORD ?? "" } });
  if ((await system.listDatabases()).includes(name)) await system.dropDatabase(name);
  await system.createDatabase(name);
  t.after(() => system.dropDatabase(name).then(() => system.close()));
  const db = system.database(name);
  await ensureLearningCollections(db);
  await ensureCourseCollections(db);
  await db.createCollection("entries");
  const load = (c: LoadedCorpus) => writeCorpus(db, c, { ownerDID: OWNER, now: NOW });
  await load(invented());
  await load(app18n());

  const keys = new Map(await Promise.all([OWNER, ANA, BOB, CAT].map(async (d) => [d, await Secp256k1Keypair.create()] as const)));
  const app = new Hono();
  app.route("/corpora", contributionRoutes(db, new AccountVerifier({ resolveAtprotoKey: async (d) => keys.get(d)!.did() }),
    { may: async (did: string) => did === OWNER, identify: async (x: string) => {
      if (x === "bob.test") return { did: BOB, handle: x, pds: null };
      if (x.startsWith("did:")) return { did: x, handle: null, pds: null };
      throw new Error("no such account");
    } } as unknown as Uploaders));
  app.route("/corpora", corpusRoutes(db));
  app.route("/interface", interfaceRoutes(db));
  const get = async <T>(path: string): Promise<T> => {
    const r = await app.request(path);
    assert.equal(r.status, 200, `${path}: ${r.status}`);
    return (await r.json()) as T;
  };
  const word = async (as: string, method: AccountMethod) =>
    `Bearer ${await createServiceJwt({ iss: as, aud: LEKSIS_SERVICE_DID, lxm: method, keypair: keys.get(as)! } as Parameters<typeof createServiceJwt>[0])}`;
  const call = async (as: string | null, method: AccountMethod, verb: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (as) headers.authorization = await word(as, method);
    return (await app.request(path, { method: verb, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })).status;
  };

  // ---- a stand-in firehose. Every event is kept, to play them again.
  let clock = Date.parse("2026-12-10T00:00:00Z");
  let step = 1000;
  let n = 0;
  const events: ContributionEvent[] = [];
  const send = async (e: Omit<ContributionEvent, "at" | "cid">) => {
    const event = { ...e, at: (clock += step), cid: `cid${++n}` };
    events.push(event);
    return ingestContribution(db, event);
  };
  const ref = (corpus: string, address: number, language: string, text: string): SentenceRef => ({ corpus, address, language, text });
  const write = async (who: string, language: string, text: string, renders: SentenceRef, replaces?: string) => {
    const uri = `at://${who}/${LEKSIS_SEGMENT_COLLECTION}/r${n}`;
    await send({ did: who, uri, record: segmentRecord({ text, language, renders, replaces, at: new Date(clock) }) });
    return uri;
  };
  const vote = async (who: string, language: string, text: string, renders: SentenceRef, side: VoteSide = "for") => {
    const v = { language, renders, text };
    const uri = `at://${who}/${LEKSIS_VOTE_COLLECTION}/${voteKey(v)}`;
    await send({ did: who, uri, record: voteRecord({ ...v, vote: side, at: new Date(clock) }) });
    return uri;
  };
  /** As written up to v0.40.0. */
  const formerVote = async (who: string, language: string, preferred: string, over: string | null, renders: SentenceRef) => {
    const uri = `at://${who}/${LEKSIS_VOTE_COLLECTION}/former${n}`;
    await send({ did: who, uri, record: { $type: LEKSIS_VOTE_COLLECTION, language, renders, preferred, ...(over !== null && { over }), createdAt: new Date(clock).toISOString() } });
    return uri;
  };
  /** Say what exercises settled for an account, in a session it said was its own. */
  const level = async (who: string, language: string, r: number, more: Record<string, unknown> = {}) => {
    await db.query(aql`UPSERT { _key: ${`t-${who.slice(-1)}`} }
      INSERT { _key: ${`t-${who.slice(-1)}`}, secretHash: ${who}, did: ${who}, known: [], languages: { [${language}]: ${{ rating: { r, rd: 80, vol: 0.06 }, plays: 50, lastPlayedAt: NOW, recent: [], ...more }} } }
      UPDATE { languages: { [${language}]: ${{ rating: { r, rd: 80, vol: 0.06 }, plays: 50, lastPlayedAt: NOW, recent: [], ...more }} } } IN learners`);
  };
  const remove = (uri: string) => send({ did: uri.split("/")[2]!, uri });

  const sentence = (language: string, address: number, more = "", corpus = "inv") => get<SentenceResponse>(`/corpora/${corpus}/sentences/${address}?language=${language}${more}`);
  /** The same, asked by the voter themselves. */
  const asVoter = async (who: string, language: string, address: number): Promise<SentenceResponse> => {
    const r = await app.request(`/corpora/inv/sentences/${address}?language=${language}&voter=${who}`, { headers: { authorization: await word(who, ACCOUNT_METHODS.getOwnVotes) } });
    assert.equal(r.status, 200);
    return (await r.json()) as SentenceResponse;
  };
  const text = async (language: string, address: number) => (await sentence(language, address)).text;
  const edition = async (language: string, corpus = "inv") => (await db.collection("editions").document(`${corpus}:${language}`)) as EditionDoc;
  const status = async (uri: string) => (await get<ContributionsResponse>(`/corpora/contributions?uri=${encodeURIComponent(uri)}`)).contributions[0]!;
  const service = new LearningService(db);
  const learner = await service.learnerFromSecret((await service.createLearner()).secret);
  /** The hint of the one sentence a language has. */
  const hint = async (language: string, hintLanguage: string | string[]) => (await service.next(learner, language, hintLanguage))?.hint?.text ?? null;
  /** All that is computed, to compare two ways of getting there. */
  const everything = async () => {
    const q = async (x: ReturnType<typeof aql>) => (await db.query(x)).all();
    return canonical([
      await q(aql`FOR v IN sentenceVersions SORT v._key RETURN UNSET(v, "_id", "_rev", "updatedAt", "filed")`),
      await q(aql`FOR s IN segments FILTER s.current SORT s._key RETURN [s._key, s.text]`),
      await q(aql`FOR e IN editions SORT e._key RETURN KEEP(e, "_key", "rows", "counts", "completion", "addedBy")`),
      await q(aql`FOR e IN translations FILTER e.current SORT e._key RETURN [e._key, e.outdated == true]`),
    ]);
  };

  const en = ["One dog.", "Two dogs.", "Three dogs.", "Four dogs."].map((x, i) => ref("inv", i + 1, "en", x)) as [SentenceRef, SentenceRef, SentenceRef, SentenceRef];

  await t.test("adding a language: any account on an open corpus, the owner alone on a closed one", async () => {
    const M = ACCOUNT_METHODS.addCorpusLanguage;
    assert.equal(await call(null, M, "PUT", "/corpora/inv/languages/gv"), 401);
    const before = await get<SentencesResponse>("/corpora/inv/sentences?language=gv&filter=to-translate&limit=1");
    assert.deepEqual([before.added, before.total, before.sentences[0]!.text], [false, 4, null], "everything is to translate in a language not there yet");
    assert.equal(await call(ANA, M, "PUT", "/corpora/inv/languages/GV"), 201);
    assert.equal(await call(BOB, M, "PUT", "/corpora/inv/languages/gv"), 200, "already there");
    for (const bad of ["breton", "und", "g", "x".repeat(40)]) assert.equal(await call(ANA, M, "PUT", `/corpora/inv/languages/${bad}`), 400, bad);
    assert.equal(await call(ANA, M, "PUT", "/corpora/nowhere/languages/gv"), 404);
    const view = await get<CorpusViewResponse>("/corpora/inv");
    assert.deepEqual([view.corpus.closed, view.corpus.languages, view.plugin.ownerDID], [false, ["en", "fr", "gv"], OWNER]);
    assert.deepEqual(view.editions.find((e) => e.language === "gv")!.counts, { translated: 0, toVerify: 0, toTranslate: 4 });
    const page = await get<SentencesResponse>("/corpora/inv/sentences?language=gv&from=fr&filter=to-translate&limit=3");
    assert.deepEqual(page.sentences.map((s) => [s.address, s.source.language, s.source.text, s.text]), [[1, "fr", "Un chien.", null], [2, "fr", "Deux chiens.", null], [3, "fr", "Trois chiens.", null]]);
    assert.deepEqual([page.total, page.next], [4, 3]);
    const last = await get<SentencesResponse>("/corpora/inv/sentences?language=gv&from=fr&filter=to-translate&after=3");
    assert.deepEqual(last.sentences.map((s) => [s.address, s.source.language]), [[4, "en"]], "no French there: the corpus's own language");
    // Not playable while it is empty.
    const { languages } = await get<{ languages: { language: string }[] }>("/corpora/languages");
    assert.equal(languages.some((l) => l.language === "gv"), false);
    for (const tag of ["aa", "ab", "ae", "af"]) assert.equal(await call(ANA, M, "PUT", `/corpora/inv/languages/${tag}`), 201);
    assert.equal(await call(ANA, M, "PUT", "/corpora/inv/languages/ak"), 409, "too many empty ones");
    await db.query(aql`FOR e IN editions FILTER e.language IN ["aa", "ab", "ae", "af"] REMOVE e IN editions`);
  });

  let first = "";
  await t.test("a first translation is shown, playable and a hint at once, to verify", async () => {
    first = await write(ANA, "gv", "Un voddey.", ref("inv", 1, "fr", "Un chien."));
    const s = await sentence("gv", 1, "&from=fr&with=en,fr,cy");
    assert.deepEqual([s.text, s.state, s.versions[0]!.authors, s.versions[0]!.from, s.neighbours.map((x) => x.address)], ["Un voddey.", "to-verify", [ANA], "fr", [2, 3]]);
    assert.deepEqual(s.others.map((o) => [o.language, o.text]), [["en", "One dog."], ["fr", "Un chien."]]);
    const few = async (more: string) => (await sentence("gv", 1, more)).others.map((o) => o.language);
    assert.deepEqual(await few("&from=fr"), []);
    assert.deepEqual(await few("&from=fr&atLeast=3"), ["en"], "neither the sentence itself nor the one beside it");
    assert.deepEqual(await few("&atLeast=3&with=cy"), ["fr"]);
    assert.deepEqual(await few("&from=fr&with=en&atLeast=1"), ["en"], "enough of them already");
    // The most complete languages are looked at, never the whole corpus.
    const row = async (tag: string, completion: number, has: boolean) =>
      db.query(aql`LET e = DOCUMENT("editions", "inv:fr") INSERT MERGE(UNSET(e, "_id", "_rev"), { _key: ${`inv:${tag}`}, language: ${tag}, completion: ${completion}, rows: ${has} ? e.rows : {} }) INTO editions`);
    for (const [i, tag] of ["aa", "ab", "ae", "af", "ak", "am"].entries()) await row(tag, 99 - i, i === 1);
    await row("an", 1, true);
    assert.deepEqual(await few("&from=fr&atLeast=3"), ["en", "ab"], "the most complete that have it; the least complete is not read");
    await db.query(aql`FOR e IN editions FILTER e.language IN ["aa", "ab", "ae", "af", "ak", "am", "an"] REMOVE e IN editions`);
    assert.deepEqual(await status(first), { uri: first, state: "indexed", cid: "cid1", version: "current" });
    assert.deepEqual((await edition("gv")).counts, { translated: 0, toVerify: 1, toTranslate: 3 });
    assert.equal(await hint("gv", "en"), "One dog.", "also in a language it was not made from");
    assert.equal(await hint("gv", "fr"), "Un chien.");
    assert.equal(await hint("gv", "cy"), null, "that language only");
    assert.equal(await hint("gv", ["cy", "en", "fr"]), "One dog.", "the first of the list that has one");
    assert.notEqual(await hint("gv", ["cy"]), null, "otherwise any");
    const [seg] = await (await db.query(aql`FOR s IN segments FILTER s.language == "gv" RETURN s`)).all();
    assert.deepEqual([seg.author, seg.origin], [ANA, { corpus: "inv", address: 1, label: "x 1", record: first }]);
  });

  await t.test("the same event again changes nothing; an older one neither", async () => {
    const before = await everything();
    await ingestContribution(db, events[0]!);
    assert.equal(await everything(), before);
    assert.equal((await db.collection("contributions").count()).count, 1);
    await ingestContribution(db, { ...events[0]!, cid: "old", at: events[0]!.at - 5, record: segmentRecord({ text: "older", language: "gv", renders: en[0] }) });
    assert.equal(await text("gv", 1), "Un voddey.");
  });

  await t.test("a new version waits, one agreement shows it, deleting brings the former one back", async () => {
    const other = await write(BOB, "gv", "Un vadran.", en[0], "Un voddey.");
    assert.equal((await status(other)).version, "waiting");
    assert.deepEqual((await get<SentencesResponse>("/corpora/inv/sentences?language=gv&filter=disputed")).sentences.map((s) => [s.address, s.text]), [[1, "Un voddey."]]);
    const own = await vote(BOB, "gv", "Un vadran.", en[0]);
    assert.deepEqual([await text("gv", 1), (await status(own)).state], ["Un voddey.", "indexed"], "already counted, by writing it");
    await remove(own);
    // Somebody whose app is not up to date yet.
    const agreed = await formerVote(CAT, "gv", "Un vadran.", "Un voddey.", en[0]);
    let s = await sentence("gv", 1);
    assert.deepEqual(s.versions.map((v) => [v.text, v.score, v.status]), [["Un vadran.", 2, "current"], ["Un voddey.", 1, "waiting"]]);
    assert.deepEqual([s.text, s.state, s.disputed, s.history.map((h) => [h.text, h.why])], ["Un vadran.", "translated", true, [["Un voddey.", "first"], ["Un vadran.", "agreed"]]]);
    assert.equal((await edition("gv")).completion, 25);
    await remove(agreed);
    assert.equal(await text("gv", 1), "Un voddey.", "a vote withdrawn");
    await vote(CAT, "gv", "Un vadran.", en[0]);
    await remove(other);
    s = await sentence("gv", 1);
    assert.deepEqual([s.text, s.versions.length, (await status(other)).state], ["Un voddey.", 1, "removed"]);
    const [kept] = await (await db.query(aql`FOR c IN contributions FILTER c.uri == ${other} RETURN c`)).all();
    assert.equal(kept.record, undefined, "nothing of a deleted record is kept");
  });

  await t.test("two versions by one person are two options; deleting a record takes its text, links and gaps out, and leaves the rounds", async () => {
    const a = await write(ANA, "gv", "Shey ushtey.", en[1]);
    const keyOf = async (x: string) => (await (await db.query(aql`FOR s IN segments FILTER s.text == ${x} RETURN s._key`)).next()) as string | undefined;
    const old = (await keyOf("Shey ushtey."))!;
    const exercise = `s:${old}`;
    await db.collection("exercises").save({
      _key: exercise, item: { kind: "segment", key: old }, language: "gv", text: "Shey ushtey.", rating: { r: 200, rd: 350, vol: 0.06 }, plays: 0, createdAt: "", updatedAt: "",
      masks: [{ id: "word-part:1-3", kind: "word-part", start: 1, end: 3, answers: ["he"], rating: { r: 200, rd: 350, vol: 0.06 }, plays: 0, correct: 0, draws: 0, state: "trial", createdAt: "" }],
    });
    await db.query(aql`INSERT { _key: "round", exercise: ${exercise}, learner: ${learner._key}, language: "gv" } INTO attempts`);
    const b = await write(ANA, "gv", "Daa voddey.", en[1], "Shey ushtey.");
    const both = await sentence("gv", 2);
    assert.deepEqual([both.disputed, both.versions.map((v) => [v.text, v.status])], [true, [["Shey ushtey.", "current"], ["Daa voddey.", "waiting"]]], "the last one is not the best for being the last");
    const yes = await vote(BOB, "gv", "Daa voddey.", en[1]);
    assert.equal(await text("gv", 2), "Daa voddey.");
    for (let i = 0; i < 12; i++) assert.notEqual((await service.next(learner, "gv", "en"))!.item.text, "Shey ushtey.");
    // Somebody else holds the same text: it stays, as theirs.
    const same = await write(CAT, "gv", "Shey ushtey.", en[1]);
    await remove(a);
    const [kept] = await (await db.query(aql`FOR s IN segments FILTER s._key == ${old} RETURN [s.author, s.origin.record]`)).all();
    assert.deepEqual([kept, !!(await db.collection("exercises").document(exercise, { graceful: true }))], [[CAT, same], true]);
    await remove(same);
    const links = async (key: string) => (await (await db.query(aql`RETURN LENGTH(FOR e IN translations FILTER ${`segments/${key}`} IN [e._from, e._to] RETURN 1)`)).next()) as number;
    assert.deepEqual([await keyOf("Shey ushtey."), await links(old), await db.collection("exercises").document(exercise, { graceful: true })], [undefined, 0, null]);
    assert.ok(await db.collection("attempts").document("round"), "what was played stays");
    await db.collection("attempts").remove("round");
    assert.deepEqual((await sentence("gv", 2)).versions.map((v) => v.text), ["Daa voddey."]);
    // One left from before deletions did this.
    const [left] = await (await db.query(aql`FOR s IN segments FILTER s.text == "Daa voddey." RETURN s`)).all();
    await db.collection("segments").save({ ...left, _id: undefined, _rev: undefined, _key: "leftover", text: "Left.", current: false, origin: { ...left.origin, address: 3 } });
    assert.equal(await sweepWithdrawn(db), 1);
    assert.deepEqual([await sweepWithdrawn(db), await keyOf("Left.")], [0, undefined]);
    for (const u of [b, yes]) await remove(u);
    assert.deepEqual([await text("gv", 2), await keyOf("Daa voddey.")], [null, undefined]);
    await write(ANA, "gv", "Shey ushtey.", en[1]);
  });

  await t.test("a better source text leaves its translations as they are: its versions share one meaning", async () => {
    await vote(BOB, "gv", "Shey ushtey.", en[1]);
    const state = async () => Promise.all((["gv", "fr"] as const).map(async (tag) => { const s = await sentence(tag, 2); return [tag, s.state, s.outdated]; }));
    const settled = [["gv", "translated", false], ["fr", "translated", false]];
    assert.deepEqual(await state(), settled);
    const counts = (await edition("fr")).counts;
    const c = await write(BOB, "en", "Two dogs!", en[1], "Two dogs.");
    assert.equal(await text("en", 2), "Two dogs.");
    const up = await vote(CAT, "en", "Two dogs!", en[1]);
    assert.equal(await text("en", 2), "Two dogs!");
    assert.equal((await sentence("en", 2)).versions[0]!.replaces, "Two dogs.", "it names what it was written from");
    assert.deepEqual([await state(), (await edition("fr")).counts], [settled, counts]);
    const frKey = (await edition("fr")).rows["2"]!.segment;
    const linked = async () => (await db.query(aql`FOR v, e IN 1..1 ANY ${"segments/" + frKey} translations FILTER e.current AND v.language == "en" RETURN [v.text, e.outdated == true]`)).all();
    assert.deepEqual(await linked(), [["Two dogs!", false]], "one hint, the present one");
    // An import in between: the files still say "Two dogs."
    let before = await everything();
    await load(invented());
    assert.equal(await everything(), before);
    // One made from the better text, which votes then set aside.
    const late = await write(CAT, "kw", "Dew gi.", ref("inv", 2, "en", "Two dogs!"));
    const down = [await vote(ANA, "en", "Two dogs!", en[1], "against"), await vote(OWNER, "en", "Two dogs!", en[1], "against"), await vote(CAT, "en", "Two dogs!", en[1], "against")];
    assert.equal(await text("en", 2), "Two dogs.");
    assert.deepEqual([await state(), (await sentence("kw", 2)).outdated], [settled, false]);
    before = await everything();
    await settleCorpus(db, "inv");
    assert.equal(await everything(), before);
    for (const u of [...down, up, late, c]) await remove(u);
    assert.deepEqual([await text("en", 2), await state()], ["Two dogs.", settled]);
    assert.deepEqual((await edition("fr")).rows["2"], { state: "translated", segment: frKey, from: "en" });
    await db.query(aql`FOR e IN editions FILTER e.corpus == "inv" AND e.language == "kw" REMOVE e IN editions`);
    await db.query(aql`FOR c IN corpora FILTER c._key == "inv" UPDATE c WITH { languages: ["en", "fr", "gv"] } IN corpora`);
    for (const e of events) if (e.record && e.uri === late) e.record = undefined;
  });

  await t.test("a source text changed in the files is another one: what was translated from the former is to verify", async () => {
    const files = invented();
    files.lines.set("en", files.lines.get("en")!.map((l) => (l.address === 2 ? { ...l, text: "Three cats." } : l)));
    await load(files);
    const gv = await sentence("gv", 2);
    assert.deepEqual([await text("en", 2), gv.state, gv.outdated], ["Three cats.", "to-verify", true]);
    await load(invented());
    assert.equal((await sentence("gv", 2)).state, "translated", "and back");
  });

  await t.test("in its own language too, a sentence of the files can wait to be judged, and be judged", async () => {
    const files = invented();
    files.lines.set("en", files.lines.get("en")!.map((l) => (l.address === 4 ? { ...l, state: "to-verify" as const } : l)));
    await load(files);
    const work = async () => (await get<WorkResponse>("/corpora/work?language=en")).corpora.find((c) => c.corpus === "inv")!;
    assert.deepEqual([(await work()).toWrite, (await work()).toJudge], [0, 4], "a corpus with every text is all to judge");
    const given = new Map<number, number>();
    for (let i = 0; i < 300; i++) { const { address } = (await get<JudgeResponse>(`/corpora/judge?language=en&corpus=inv&voter=${ANA}`)).next!; given.set(address, (given.get(address) ?? 0) + 1); }
    assert.ok(given.size === 4 && given.get(4)! > 130, `the one nobody checked comes most, the others too: ${[...given]}`);
    assert.deepEqual((await edition("en")).counts, { translated: 3, toVerify: 1, toTranslate: 0 });
    assert.deepEqual((await get<SentencesResponse>("/corpora/inv/sentences?language=en&filter=to-verify")).sentences.map((s) => s.address), [4]);
    const yes = await vote(ANA, "en", "Four dogs.", en[3]);
    const mine = async () => (await get<WorkResponse>(`/corpora/work?language=en&voter=${ANA}`)).corpora.find((c) => c.corpus === "inv")!.toJudge;
    assert.deepEqual([(await sentence("en", 4)).state, (await work()).toJudge, await mine()], ["translated", 4, 3], "judged: not given to her again");
    // Nothing is missing: Write gives sentences to say better, first the one nobody checked.
    const better = async (more: string) => (await get<WriteResponse>(`/corpora/write?language=en&corpus=inv${more}`));
    await remove(yes);
    const again = await better("&limit=1");
    assert.deepEqual([again.left, again.next.map((x) => [x.address, x.text])], [0, [[4, "Four dogs."]]]);
    const hers = await write(ANA, "en", "Four dogs!", en[3], "Four dogs.");
    assert.deepEqual((await better(`&limit=10&order=text&voter=${ANA}`)).next.map((x) => x.address), [1, 2, 3], "not one she wrote");
    assert.equal(await mine(), 3);
    const his = await write(BOB, "en", "Dogs, four.", en[3], "Four dogs.");
    assert.equal(await mine(), 4, "another version since: it comes back");
    for (const u of [hers, his]) await remove(u);
    await load(invented());
  });

  await t.test("imports leave what people wrote, and bring their own new texts beside it", async () => {
    await write(ANA, "fr", "Trois toutous.", en[2], "Trois chiens.");
    await vote(BOB, "fr", "Trois toutous.", en[2]);
    const before = await everything();
    const r = await load(invented());
    assert.deepEqual([r.segmentsCreated, r.segmentsArchived], [0, 0]);
    assert.equal(r.contributed, 3);
    assert.equal(await everything(), before);
    await load(invented({ fr: ["Un chien.", "Deux chiens.", "Trois chiens !", "Quatre chiens."] }));
    const s = await sentence("fr", 3);
    assert.deepEqual([s.text, s.disputed, s.versions.map((v) => v.text)], ["Trois toutous.", true, ["Trois toutous.", "Trois chiens !", "Trois chiens."]]);
    assert.equal(await text("fr", 4), "Quatre chiens.");
    assert.equal(await text("gv", 1), "Un voddey.");
    assert.deepEqual((await get<CorpusViewResponse>("/corpora/inv")).corpus.languages, ["en", "fr", "gv"]);
    // The files take the person's text: nothing is left to choose.
    await load(invented({ fr: ["Un chien.", "Deux chiens.", "Trois toutous.", "Quatre chiens."] }));
    assert.deepEqual([(await sentence("fr", 3)).text, (await sentence("fr", 3)).disputed], ["Trois toutous.", false]);
  });

  await t.test("votes: what somebody said and what their next vote weighs, changed or withdrawn", async () => {
    const R = ref("inv", 4, "en", "Four dogs.");
    const see = async (who: string | null) => (who ? asVoter(who, "gv", 4) : sentence("gv", 4));
    const scores = (s: SentenceResponse) => s.versions.map((v) => [v.text, v.score, v.status]);
    const a = await write(ANA, "gv", "A.", R);
    let s = await see(BOB);
    assert.deepEqual([s.votes, s.weight, s.owner, s.closed], [[], 1, OWNER, false]);
    assert.deepEqual((await see(ANA)).votes, [{ uri: a, text: "A.", vote: "for", weight: 1, written: true }], "writing it is voting for it");
    const b = await write(BOB, "gv", "B.", R, "A.");
    assert.deepEqual([(await see(null)).votes, (await see(null)).weight], [[], 1], "nobody asked about");
    const forB = await vote(CAT, "gv", "B.", R);
    s = await see(CAT);
    assert.deepEqual([s.text, s.disputed, s.votes], ["B.", true, [{ uri: forB, text: "B.", vote: "for", weight: 1 }]]);
    // An author may change their mind too; taking that vote back leaves the one that writing was.
    const notMine = await vote(BOB, "gv", "B.", R, "against");
    assert.deepEqual((await see(BOB)).votes.map((v) => [v.vote, v.written === true]), [["for", true], ["against", false]]);
    assert.deepEqual(scores(await see(BOB)), [["A.", 1, "current"], ["B.", 0, "waiting"]]);
    await remove(notMine);
    assert.deepEqual(scores(await see(BOB))[0], ["B.", 2, "current"]);
    // Changing one's mind writes over the same record; several versions can be voted on.
    await vote(CAT, "gv", "B.", R, "against");
    const forA = await vote(CAT, "gv", "A.", R);
    s = await see(CAT);
    assert.deepEqual([scores(s), s.votes.length], [[["A.", 2, "current"], ["B.", 0, "waiting"]], 2]);
    await remove(forA);
    await remove(forB);
    s = await see(CAT);
    assert.deepEqual([scores(s), s.votes], [[["A.", 1, "current"], ["B.", 1, "waiting"]], []], "withdrawn: open again");
    for (const u of [a, b]) await remove(u);
    assert.equal(await text("gv", 4), null);
    assert.equal((await app.request("/corpora/inv/sentences/4?language=gv&voter=me")).status, 400);
  });

  await t.test("a vote moves the score of that version only, and nobody's level", async () => {
    const R = ref("inv", 4, "en", "Four dogs.");
    await level(ANA, "gv", 500);
    await level(BOB, "gv", 300);
    await level(CAT, "gv", 412);
    const written = [await write(ANA, "gv", "A.", R), await write(BOB, "gv", "B.", R), await write(OWNER, "gv", "C.", R)];
    const scores = async () => new Map((await sentence("gv", 4)).versions.map((v) => [v.text, v.score]));
    /** Every score of every other sentence, and every level there is. */
    const rest = async () => canonical(await (await db.query(aql`RETURN [
      (FOR v IN sentenceVersions FILTER v._key != "inv.gv.4" SORT v._key RETURN [v._key, v.versions[*].score]),
      (FOR l IN learners SORT l._key RETURN [l._key, l.did, l.languages])]`)).all());
    const [was, others] = [await scores(), await rest()];
    assert.deepEqual([...was], [["A.", 16.8], ["B.", 4.6], ["C.", 1]]);
    // From the last to the first, and below 0; then the other way, and taken back.
    let uri = "";
    for (const [text, side, moved] of [["C.", "for", 9.7], ["C.", "against", -9.7], ["A.", "against", -9.7], ["B.", "for", 9.7]] as const) {
      uri = await vote(CAT, "gv", text, R, side);
      const now = await scores();
      for (const [other, score] of was) assert.equal(now.get(other), other === text ? Math.round((score + moved) * 10) / 10 : score, `${side} ${text}: ${other}`);
      assert.deepEqual((await asVoter(CAT, "gv", 4)).votes.map((v) => [v.text, v.vote, Math.round(v.weight! * 10) / 10]), [[text, side, 9.7]]);
      assert.equal(await rest(), others, `${side} ${text}`);
      if (side === "against" || text !== "C.") await remove(uri);
    }
    assert.deepEqual(await scores(), was);
    assert.equal(await rest(), others);
    // What it would weigh today, and what it weighed: not the same once the level has changed.
    uri = await vote(CAT, "gv", "B.", R);
    await level(CAT, "gv", 800);
    const s = await asVoter(CAT, "gv", 4);
    assert.deepEqual([Math.round(s.weight!), Math.round(s.votes[0]!.weight! * 10) / 10], [99, 9.7]);
    // Told to nobody else: neither what they weigh, nor what gives it away. What they said is on their account.
    const path = `/corpora/inv/sentences/4?language=gv&voter=${CAT}`;
    const asAna = await app.request(path, { headers: { authorization: await word(ANA, ACCOUNT_METHODS.getOwnVotes) } });
    for (const other of [await get<SentenceResponse>(path), (await asAna.json()) as SentenceResponse]) {
      assert.deepEqual(other.votes, [{ uri, text: "B.", vote: "for" }]);
      assert.ok(!("weight" in other));
      assert.deepEqual(other.versions, s.versions, "the scores are everybody's");
    }
    for (const authorization of ["Bearer a.b.c", await word(CAT, ACCOUNT_METHODS.linkLearner)]) assert.equal((await app.request(path, { headers: { authorization } })).status, 401);
    for (const u of [uri, ...written]) await remove(u);
    await db.query(aql`FOR l IN learners FILTER l.did != null REMOVE l IN learners`);
  });

  await t.test("a vote weighs by its author's level when it was received, for good", async () => {
    const R = ref("inv", 4, "en", "Four dogs.");
    const scores = async () => (await sentence("gv", 4)).versions.map((v) => [v.text, v.score]);
    await level(ANA, "gv", 412.3);
    const a = await write(ANA, "gv", "A.", R);
    assert.deepEqual(await scores(), [["A.", 9.7]]);
    assert.deepEqual((await (await db.query(aql`FOR c IN contributions FILTER c.uri == ${a} RETURN c.level`)).next()), 412);
    // Neither exercises done since, nor the same event again, nor working it all out again change it.
    await level(ANA, "gv", 900);
    await ingestContribution(db, events.at(-1)!);
    await settleCorpus(db, "inv");
    assert.deepEqual(await scores(), [["A.", 9.7]]);
    // Not settled: too few exercises, levels to confirm, another language, a session of nobody.
    for (const [r, more] of [[800, { rating: { r: 800, rd: 200, vol: 0.06 } }], [800, { unconfirmed: 3 }]] as const) {
      await level(BOB, "gv", r, more);
      const v = await vote(BOB, "gv", "A.", R);
      assert.deepEqual(await scores(), [["A.", 10.7]]);
      await remove(v);
    }
    await db.query(aql`UPDATE ${`t-${BOB.slice(-1)}`} WITH { languages: { gv: { unconfirmed: 0 } } } IN learners`);
    await level(CAT, "fr", 800);
    const c = await vote(CAT, "gv", "A.", R);
    assert.deepEqual(await scores(), [["A.", 10.7]]);
    await remove(c);

    // Against, enough of it: still there to judge, and not played as long as nothing better is.
    const against = await vote(BOB, "gv", "A.", R, "against");
    let s = await sentence("gv", 4, `&voter=${BOB}`);
    assert.deepEqual([s.text, s.state, s.versions.map((v) => [v.text, v.score, v.status]), s.votes.map((v) => v.vote)], ["A.", "to-verify", [["A.", -89.3, "current"]], ["against"]]);
    assert.equal((await edition("gv")).rows["4"]!.rejected, true);
    assert.equal((await (await db.query(aql`FOR x IN segments FILTER x.language == "gv" AND x.text == "A." RETURN x.current`)).next()), false);
    const rating = async () => (await (await db.query(aql`FOR l IN learners FILTER l.did == ${ANA} RETURN l.languages.gv.rating`)).next()) as unknown;
    const before = await rating();
    await remove(against);
    assert.equal((await sentence("gv", 4)).text, "A.");
    assert.deepEqual(await rating(), before, "votes move nobody's level");

    // In the corpus's own language the line stays, so that the other languages still have it.
    await level(BOB, "en", 800);
    const no = await vote(BOB, "en", "Four dogs.", R, "against");
    s = await sentence("en", 4);
    assert.deepEqual([s.text, s.state, s.versions[0]!.status], ["Four dogs.", "to-verify", "current"]);
    assert.equal((await edition("en")).rows["4"]!.rejected, true);
    const drawn = new Set<string>();
    for (let i = 0; i < 25; i++) drawn.add((await service.next(learner, "en", "fr"))!.item.text);
    assert.equal(drawn.has("Four dogs."), false);
    assert.equal((await sentence("gv", 4)).source.text, "Four dogs.");
    await remove(no);
    assert.equal((await edition("en")).rows["4"]!.rejected, undefined);
    assert.equal((await sentence("en", 4)).state, "translated");
    await remove(a);
  });

  await t.test("a page still open on v0.40.0 reads the answers it asks for", async () => {
    const R = ref("inv", 4, "en", "Four dogs.");
    const written = [await write(ANA, "gv", "A.", R), await write(BOB, "gv", "B.", R), await formerVote(CAT, "gv", "B.", "A.", R)];
    const s = await sentence("gv", 4, `&voter=${CAT}&with=fr&atLeast=3`);
    // What its SentenceChoice, choosing.ts and SentenceDetails read without checking.
    type Then = { effects: { text: string }[]; votes: { preferred?: string; over?: string }[] };
    const then = s as unknown as Then;
    for (const v of s.versions) assert.equal(then.effects.find((e) => e.text === v.text), undefined);
    assert.deepEqual(then.votes.filter((v) => v.over === undefined && s.versions.some((x) => x.text === v.preferred)), []);
    for (const list of [s.versions, s.history, s.others, s.neighbours]) assert.ok(Array.isArray(list));
    for (const uri of written) await remove(uri);
  });

  await t.test("what is left to do, a sentence to judge, and one's own texts", async () => {
    const work = async (who: string | null, language = "gv") => (await get<WorkResponse>(`/corpora/work?language=${language}${who ? `&voter=${who}` : ""}`)).corpora.find((c) => c.corpus === "inv")!;
    const judge = (more: string) => get<JudgeResponse>(`/corpora/judge?language=gv${more}`);
    assert.deepEqual(await work(null, "cy"), { corpus: "inv", title: "inv", total: 4, toWrite: 4, toJudge: 0 }, "a language it does not have yet");
    const before = await work(CAT);
    const a = await write(ANA, "gv", "Kiare.", en[3]);
    const after = await work(CAT);
    assert.deepEqual([after.toWrite, after.toJudge], [before.toWrite - 1, before.toJudge + 1]);
    assert.equal((await judge(`&voter=${ANA}&corpus=inv&order=text&after=inv.3`)).next, null, "not one's own");
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) seen.add((await judge(`&voter=${CAT}`)).next!.address);
    assert.ok(seen.has(4));
    const first = await judge(`&voter=${CAT}&corpus=inv&order=text&after=inv.3&level=400`);
    // ANA is the only one to have judged it: its difficulty is her level, and is not told.
    assert.deepEqual(first.next, { corpus: "inv", address: 4 });
    assert.equal((await judge(`&voter=${CAT}&corpus=inv&order=text&after=inv.3&not=inv.4`)).next, null);
    // To write: with the help asked for, in its order, else the corpus's own language.
    const toWrite = (more: string) => get<WriteResponse>(`/corpora/write?language=cy${more}`);
    const all = await toWrite("&corpus=inv&order=text&with=gv,fr&limit=10");
    assert.deepEqual([all.left, all.next.map((s) => s.address)], [4, [1, 2, 3, 4]]);
    const has = (await get<SentenceLanguagesResponse>("/corpora/inv/sentences/4/languages?language=cy")).languages;
    assert.deepEqual(new Map(has.map((l) => [l.language, l.text])).get("gv"), "Kiare.");
    assert.ok(!has.some((l) => l.language === "cy"));
    assert.deepEqual(all.next[3], { corpus: "inv", address: 4, label: "x 4", licence: null, sourceLanguage: "en", texts: [{ language: "gv", text: "Kiare." }, { language: "fr", text: "Quatre chiens." }], languages: has.length, text: null });
    assert.deepEqual(all.next[1]!.texts.map((x) => x.language).at(-1), "fr");
    assert.deepEqual((await toWrite("&corpus=inv&order=text&with=de&limit=1")).next[0]!.texts, [{ language: "en", text: "One dog." }]);
    assert.equal((await sentence("cy", 4)).languages, has.length);
    // Every corpus together, in the order of the text: one after the other.
    const [any, corpora] = [(await toWrite("&order=text&limit=10")).next, (await get<WorkResponse>("/corpora/work?language=cy")).corpora];
    assert.deepEqual([...new Set(any.map((s) => s.corpus))], corpora.map((c) => c.corpus));
    const later = (await toWrite(`&order=text&limit=10&after=${any[3]!.corpus}.${any[3]!.address}`)).next;
    assert.deepEqual(later.map((s) => [s.corpus, s.address]), any.slice(4).map((s) => [s.corpus, s.address]));
    // One that goes first: alone while something is left in it, then the others, those skipped left out.
    await db.collection("corpora").update("inv", { priority: 1 });
    try {
      const works = (await get<WorkResponse>("/corpora/work?language=cy")).corpora;
      assert.deepEqual([works[0]!.corpus, works.map((c) => c.first ?? false)], ["inv", works.map((_, i) => i === 0)]);
      assert.deepEqual([...new Set((await toWrite("&limit=10&level=900")).next.map((s) => s.corpus))], ["inv"]);
      const skipped = (await toWrite("&limit=10&not=inv.1,inv.2,inv.3,inv.4")).next;
      assert.ok(skipped.length > 0 && skipped.every((s) => s.corpus !== "inv"));
      assert.equal((await judge(`&voter=${CAT}`)).next!.corpus, "inv");
    } finally {
      await db.collection("corpora").update("inv", { priority: null });
    }
    const mixed = (await toWrite("&corpus=inv&level=400&limit=10&not=inv.2")).next.map((s) => s.address);
    assert.deepEqual([...mixed].sort(), [1, 3, 4], "each once, without the one skipped");
    assert.equal((await toWrite("&corpus=inv&order=text&after=inv.4")).next.length, 0);
    const v = await vote(CAT, "gv", "Kiare.", en[3], "against");
    assert.equal((await judge(`&voter=${CAT}&corpus=inv&order=text&after=inv.3`)).next, null, "judged already");
    const own = await get<WrittenResponse>(`/corpora/written?author=${ANA}&language=gv`);
    assert.deepEqual([own.texts[0]!.text, own.texts[0]!.version, own.texts[0]!.shown], ["Kiare.", { status: "current", score: 175.8 }, null]);
    const b = await write(BOB, "gv", "Kiare moddee vooar.", en[3]);
    const [his] = (await get<WrittenResponse>(`/corpora/written?author=${BOB}&language=gv`)).texts;
    assert.deepEqual([his!.version, his!.shown], [{ status: "waiting", score: 99 }, "Kiare."]);
    // Each with its sentence: in the first language asked for that has it, else the corpus's own.
    const his1 = async (more: string) => (await get<WrittenResponse>(`/corpora/written?author=${BOB}&language=gv${more}`)).texts;
    assert.deepEqual([his!.source, (await his1("&with=cy,gv,fr,en"))[0]!.source], [{ language: "en", text: "Four dogs." }, { language: "fr", text: "Quatre chiens." }]);
    assert.deepEqual([(await his1("&corpus=inv"))[0]!.text, (await his1("&corpus=leksis-interface")).length], ["Kiare moddee vooar.", 0]);
    // Below 0 with nothing else to show: still the one shown.
    await remove(a);
    const down = await vote(ANA, "gv", "Kiare moddee vooar.", en[3], "against");
    assert.deepEqual([(await his1(""))[0]!.version, (await his1(""))[0]!.shown], [{ status: "current", score: -77.8 }, null]);
    await remove(down);
    for (const path of ["/corpora/work", "/corpora/judge?language=gv&order=x", "/corpora/judge?language=gv&level=x", "/corpora/judge?language=gv&order=text&after=3", "/corpora/write?language=gv&limit=11", "/corpora/written", `/corpora/written?author=${ANA}&corpus=X`, "/corpora/work?language=gv&voter=me"]) assert.equal((await app.request(path)).status, 400, path);
    for (const u of [a, b, v]) await remove(u);
    await db.query(aql`FOR l IN learners FILTER l.did != null REMOVE l IN learners`);
  });

  await t.test("malformed and hostile records", async () => {
    const good = segmentRecord({ text: "ok", language: "gv", renders: en[3] });
    const uri = (k: string, c = LEKSIS_SEGMENT_COLLECTION) => `at://${ANA}/${c}/${k}`;
    const before = await everything();
    const cases: [string, unknown, string][] = [
      [uri("h1"), null, "invalid"], [uri("h2"), { ...good, text: "a\nb" }, "invalid"], [uri("h3"), { ...good, renders: { ...en[3], corpus: "nowhere" } }, "unknown-sentence"],
      [uri("h4"), { ...good, renders: { ...en[3], address: 98 } }, "unknown-sentence"], [uri("h5", LEKSIS_VOTE_COLLECTION), good, "invalid"],
      [uri("h6"), { ...good, language: "x".repeat(500) }, "invalid"],
    ];
    for (const [u, record, reason] of cases) {
      assert.equal(await send({ did: ANA, uri: u, record }), reason, u);
      assert.deepEqual(await status(u), { uri: u, state: "refused", reason });
    }
    assert.equal(await everything(), before);
    assert.equal((await status(uri("never"))).state, "unknown");
    // A record that turns bad withdraws what it said.
    const w = await write(ANA, "gv", "Kiare moddee.", en[3]);
    await send({ did: ANA, uri: w, record: { $type: "nonsense" } });
    assert.equal(await text("gv", 4), null);
    assert.deepEqual((await edition("gv")).counts.toTranslate, 2);
    for (const path of ["/corpora/inv/sentences", "/corpora/inv/sentences?language=gv&limit=0", "/corpora/inv/sentences?language=gv&filter=x", "/corpora/contributions"])
      assert.equal((await app.request(path)).status, 400, path);
    assert.equal((await app.request("/corpora/inv/sentences/77?language=gv")).status, 404);
  });

  await t.test("the interface: shown at once, refused without its placeholders, its English corrected too", async () => {
    const I = (a: number, x: string) => ref("leksis-interface", a, "en", x);
    const texts = async () => (await get<InterfaceResponse>("/interface/gv")).texts;
    assert.deepEqual(await texts(), {});
    const bad = await write(ANA, "gv", "Moghrey mie", I(1, "Hello {{name}}"));
    assert.deepEqual([(await status(bad)).reason, await texts()], ["placeholders", {}]);
    await write(ANA, "gv", "Moghrey mie {{name}}", I(1, "Hello {{name}}"));
    assert.deepEqual(await texts(), { "home.hello": "Moghrey mie {{name}}" });
    // The app's English: held to what its code says, given with every language.
    const english = async () => (await get<InterfaceResponse>("/interface/fr")).english;
    assert.deepEqual(await english(), {});
    const lost = await write(ANA, "en", "Hello", I(1, "Hello {{name}}"));
    assert.equal((await status(lost)).reason, "placeholders");
    await write(ANA, "en", "Shop", I(2, "Store"));
    assert.deepEqual(await english(), {}, "waits, at the same score as the code's");
    await vote(BOB, "en", "Shop", I(2, "Store"));
    assert.deepEqual(await english(), { "nav.store": "Shop" });
    // Manx has a "few" form, French has not.
    assert.equal((await get<SentencesResponse>("/corpora/leksis-interface/sentences?language=gv")).sentences.some((s) => s.address === 5), true);
    await write(ANA, "fr", "Boutique", I(2, "Store"));
    assert.equal((await get<SentencesResponse>("/corpora/leksis-interface/sentences?language=fr")).sentences.some((s) => s.address === 5), false);
    const before = await everything();
    await load(app18n());
    assert.equal(await everything(), before);
  });

  await t.test("the owner closes the corpus, and opens it again", async () => {
    const M = ACCOUNT_METHODS;
    assert.equal(await call(BOB, M.closeCorpus, "PUT", "/corpora/inv/closed", { closed: true }), 403);
    // The firehose's clock is ours here: closing is dated by the server's.
    assert.equal(await call(OWNER, M.closeCorpus, "PUT", "/corpora/inv/closed", { closed: true }), 200);
    clock = Date.now();
    step = 1;
    const late = await write(ANA, "gv", "Kiare moddee.", en[3]);
    assert.deepEqual([(await status(late)).reason, await text("gv", 4)], ["closed", null]);
    const elsewhere = await write(ANA, "kw", "Peswar ki.", en[3]);
    assert.equal((await status(elsewhere)).reason, "closed");
    assert.equal((await get<SentencesResponse>("/corpora/inv/sentences?language=kw")).added, false, "nor a new language");
    assert.equal(await call(ANA, M.addCorpusLanguage, "PUT", "/corpora/inv/languages/cy"), 403);
    assert.equal((await get<CorpusViewResponse>("/corpora/inv")).corpus.closed, true);
    await load(invented());
    assert.equal((await get<CorpusViewResponse>("/corpora/inv")).corpus.closed, true, "an import does not open it");
    const its = await write(OWNER, "gv", "Kiare moddee dhoo.", en[3]);
    assert.equal((await status(its)).version, "current");
    await new Promise((r) => setTimeout(r, 20));
    assert.equal(await call(OWNER, M.closeCorpus, "PUT", "/corpora/inv/closed", { closed: false }), 200);
  });

  await t.test("comments: read by all, withdrawn by their author, hidden by the owner of the corpus", async () => {
    const M = ACCOUNT_METHODS;
    const say = async (who: string, body: string, about = en[0], language = "gv", uri = `at://${who}/${LEKSIS_COMMENT_COLLECTION}/c${n}`) => {
      await send({ did: who, uri, record: commentRecord({ text: body, language, about, at: new Date(clock) }) });
      return uri;
    };
    const path = (address = 1, language = "gv") => `/corpora/inv/sentences/${address}/comments?language=${language}`;
    const texts = async (address?: number, language?: string) => (await get<CommentsResponse>(path(address, language))).comments.map((c) => c.text);
    const byOwner = async () => {
      const token = await createServiceJwt({ iss: OWNER, aud: LEKSIS_SERVICE_DID, lxm: M.getComments, keypair: keys.get(OWNER)! } as Parameters<typeof createServiceJwt>[0]);
      return (await (await app.request(path(), { headers: { authorization: `Bearer ${token}` } })).json()) as CommentsResponse;
    };
    const hide = (who: string | null, uri: string, hidden: unknown = true, corpus = "inv") => call(who, M.hideComment, "PUT", `/corpora/${corpus}/comments/hidden`, { uri, hidden });
    const before = await everything();

    const one = await say(ANA, "Moddey or madra?");
    const two = await say(BOB, "<img src=x onerror=alert(1)>\nhttps://example.org");
    await say(BOB, "Elsewhere.", en[1]);
    await say(BOB, "Another language.", en[0], "cy");
    assert.deepEqual(await texts(), ["Moddey or madra?", "<img src=x onerror=alert(1)>\nhttps://example.org"]);
    assert.deepEqual([await texts(2), await texts(1, "cy"), await texts(3)], [["Elsewhere."], ["Another language."], []]);
    assert.equal((await status(one)).state, "indexed");
    assert.equal(await everything(), before, "a comment changes no text, no standing, and adds no language");

    for (const [bad, reason] of [[await say(ANA, "Nowhere.", ref("inv", 77, "en", "x")), "unknown-sentence"], [await say(ANA, "Nowhere.", ref("no", 1, "en", "x")), "unknown-sentence"]] as const) assert.equal((await status(bad)).reason, reason);
    const hostile = `at://${ANA}/${LEKSIS_COMMENT_COLLECTION}/h`;
    assert.equal(await send({ did: ANA, uri: hostile, record: { ...commentRecord({ text: "x", language: "gv", about: en[0] }), text: "x".repeat(50_000) } }), "invalid");
    // One kind of record under the name of another.
    assert.equal(await send({ did: ANA, uri: `at://${ANA}/${LEKSIS_SEGMENT_COLLECTION}/h`, record: commentRecord({ text: "x", language: "gv", about: en[0] }) }), "invalid");

    // Hidden: gone for all but the owner, whatever the author does with the record.
    assert.deepEqual([await hide(null, one), await hide(ANA, one), await hide(BOB, one), await hide(OWNER, one, "yes"), await hide(OWNER, one, true, "leksis-interface"), await hide(OWNER, `${one}x`)], [401, 403, 403, 400, 404, 404]);
    assert.equal((await texts()).length, 2);
    assert.equal(await hide(OWNER, one), 200);
    assert.deepEqual([(await texts()).length, (await get<CommentsResponse>(path())).total], [1, 1]);
    assert.equal(await call(ANA, M.getComments, "GET", path()), 403);
    assert.deepEqual((await byOwner()).comments.map((c) => c.hidden === true), [true, false]);
    assert.ok(!JSON.stringify([await sentence("gv", 1), await status(one)]).includes("madra"));
    await say(ANA, "Moddey or madra, again?", en[0], "gv", one);
    await remove(one);
    await say(ANA, "Moddey or madra, still?", en[0], "gv", one);
    assert.equal((await texts()).length, 1);
    assert.equal(await hide(OWNER, one, false), 200);
    assert.deepEqual((await texts())[0], "Moddey or madra, still?", "at its first place");
    await hide(OWNER, one);

    // An import, db:init, and an old event leave them alone; a rebuild reads them again.
    const kept = async () => canonical(await (await db.query(aql`FOR c IN comments SORT c._key RETURN UNSET(c, "_rev")`)).all());
    const all = await kept();
    await load(invented());
    await settleCorpus(db, "inv");
    for (const e of events) if (e.uri.includes(LEKSIS_COMMENT_COLLECTION)) await ingestContribution(db, e);
    assert.equal(await kept(), all);

    await remove(two);
    assert.deepEqual([await texts(), (await status(two)).state], [[], "removed"]);

    // Too many at once: the first ones are kept, and the account can write again later.
    clock += 3_600_000;
    const many: string[] = [];
    for (let i = 0; i < COMMENTS_PER_WINDOW + 3; i++) many.push(await say(BOB, `Again ${i}`, en[2]));
    assert.equal((await texts(3)).length, COMMENTS_PER_WINDOW);
    assert.equal((await status(many.at(-1)!)).reason, "too-many");
    assert.equal((await status(await say(ANA, "Mine.", en[2]))).state, "indexed");
    clock += 3_600_000;
    assert.equal((await status(await say(BOB, "Later.", en[2]))).state, "indexed");
  });

  await t.test("worked out again, received in another order, or read from the PDSs: the same", async () => {
    // Rulings and closings are the API's own: they are compared first, then left out.
    let before = await everything();
    for (const c of ["inv", "leksis-interface"]) await settleCorpus(db, c);
    assert.equal(await everything(), before);

    const wipe = async () => {
      for (const c of ["contributions", "sentenceVersions", "segments", "editions", "translations", "corpora"]) await db.collection(c).truncate();
      await load(invented());
      await load(app18n());
    };
    await wipe();
    for (const e of events) await ingestContribution(db, e);
    before = await everything();
    for (let i = 0; i < 4; i++) {
      await wipe();
      for (const e of events.map((x) => [Math.random(), x] as const).sort((a, b) => a[0] - b[0]).map(([, x]) => x)) await ingestContribution(db, e);
      assert.deepEqual(JSON.parse((await everything()).replaceAll(/"addedBy": "[^"]*"/g, "\"addedBy\": \"\"")), JSON.parse(before.replaceAll(/"addedBy": "[^"]*"/g, "\"addedBy\": \"\"")));
    }

    // What the PDSs would hold now: the last state of each record.
    const held = new Map<string, ContributionEvent>();
    for (const e of events) if (e.record === undefined) held.delete(e.uri); else held.set(e.uri, e);
    const pds = (async (url: string) => {
      const p = new URL(url).searchParams;
      const all = [...held.values()].filter((e) => e.uri.startsWith(`at://${p.get("repo")}/${p.get("collection")}/`));
      const from = Number(p.get("cursor") ?? 0);
      return new Response(JSON.stringify({ records: all.slice(from, from + 2).map((e) => ({ uri: e.uri, cid: e.cid, value: e.record })), ...(from + 2 < all.length ? { cursor: String(from + 2) } : {}) }));
    }) as unknown as typeof fetch;
    await wipe();
    let read = 0;
    for (const d of [CAT, BOB, ANA, OWNER]) read += (await rebuildAccount(db, d, "https://pds.test", pds)).read;
    assert.equal(read, held.size);
    const shown = (x: string) => (JSON.parse(x) as [unknown, [string, string][]])[1];
    assert.deepEqual(shown(await everything()), shown(before));
  });

  await t.test("floods are cut short, and what others write is not", async () => {
    clock += 86_400_000;
    const uris: string[] = [];
    for (let i = 0; i < RECORDS_PER_SENTENCE + 2; i++) uris.push(await write(CAT, "gv", `Flood ${i}`, en[3]));
    assert.deepEqual([(await status(uris[RECORDS_PER_SENTENCE - 1]!)).state, (await status(uris.at(-1)!)).reason], ["indexed", "too-many"]);
    assert.equal((await status(await write(BOB, "gv", "Kiare moddee.", en[3]))).state, "indexed");
    await send({ did: CAT, uri: uris[0]!, record: segmentRecord({ text: "Flood, corrected", language: "gv", renders: en[3], at: new Date(clock) }) });
    assert.equal((await status(uris[0]!)).state, "indexed", "one already there can still be corrected");

    // A vote names a text: alone, it adds no language. It counts once the text is there.
    clock += 2 * 86_400_000;
    const early = await vote(BOB, "xcb", "Unn ki.", en[0]);
    assert.equal((await sentence("xcb", 1)).text, null);
    assert.ok(!(await get<CorpusViewResponse>("/corpora/inv")).editions.some((e) => e.language === "xcb"));
    await write(ANA, "xcb", "Unn ki.", en[0]);
    assert.equal((await sentence("xcb", 1)).state, "translated");
    await remove(early);
    assert.equal((await sentence("xcb", 1)).state, "to-verify");
    await remove(await vote(BOB, "sco", "Ane dug.", en[0]));

    clock += 2 * 86_400_000;
    const tags = Array.from({ length: LANGUAGES_PER_DAY + 1 }, (_, i) => `q${"abcdefghijklmnopqrstuvwxyz"[i]}a`);
    const added = [];
    for (const tag of tags) added.push(await status(await write(CAT, tag, "x", en[0])));
    assert.deepEqual([added.at(-2)!.state, added.at(-1)!.reason], ["indexed", "too-many"]);
  });

  await t.test("a private plugin: its owner alone writes there", async () => {
    const set = (visibility: string) => db.query(aql`UPDATE "p-inv" WITH { visibility: ${visibility} } IN plugins`);
    await set("private");
    const [stranger, owner] = [await write(ANA, "gv", "Tree moddee.", en[2]), await write(OWNER, "gv", "Three moddee.", en[2])];
    assert.deepEqual([(await status(stranger)).reason, (await status(owner)).state], ["closed", "indexed"]);
    assert.equal(await call(ANA, ACCOUNT_METHODS.addCorpusLanguage, "PUT", "/corpora/inv/languages/ga"), 403);
    await set("public");
  });

  await t.test("a server speaks for its own account only", async () => {
    const forged = (async (url: string) => {
      const collection = new URL(url).searchParams.get("collection")!;
      const records = collection === LEKSIS_SEGMENT_COLLECTION ? [{ uri: `at://${ANA}/${collection}/forged`, cid: "x", value: segmentRecord({ text: "Forged", language: "gv", renders: en[0] }) }] : [];
      return new Response(JSON.stringify({ records }));
    }) as unknown as typeof fetch;
    assert.deepEqual(await rebuildAccount(db, BOB, "https://pds.test", forged), { read: 1, refused: 1 });
    assert.equal((await status(`at://${ANA}/${LEKSIS_SEGMENT_COLLECTION}/forged`)).state, "unknown");
  });

  await t.test("a database that starts again loses nothing, and one bad record does not hold the others", async () => {
    let calls = 0;
    const shaky = (failures: number, error: object, answers: boolean): Database => new Proxy(db, { get: (o, k) => {
      if (k === "query" && !answers && calls < failures) return async () => { throw new Error("fetch failed"); };
      if (k === "beginTransaction") return async (...a: Parameters<Database["beginTransaction"]>) => {
        if (calls++ < failures) throw Object.assign(new Error("not now"), error);
        return o.beginTransaction(...a);
      };
      const v = Reflect.get(o, k) as unknown;
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(o) : v;
    } });
    const event = (id: string): ContributionEvent => ({ did: BOB, uri: `at://${BOB}/${LEKSIS_SEGMENT_COLLECTION}/${id}`, cid: id, at: (clock += 86_400_000), record: segmentRecord({ text: `Text ${id}`, language: "gv", renders: en[1] }) });
    const waits = [1, 1, 1];
    const away = event("away");
    await ingestContributionEvent(shaky(12, { errorNum: 1655 }, false), away, waits);
    assert.equal((await status(away.uri)).state, "indexed", "however long it is away");
    calls = 0;
    const passing = event("passing");
    await ingestContributionEvent(shaky(3, { errorNum: 1655 }, true), passing, waits);
    assert.equal((await status(passing.uri)).state, "indexed");
    calls = 0;
    await assert.rejects(ingestContributionEvent(shaky(99, { errorNum: 1501 }, true), event("bad"), waits));
    assert.equal(calls, 3);
  });

  await t.test("a plugin brought in from its files, by the accounts that may", async () => {
    const M = ACCOUNT_METHODS.importCorpus;
    const jsonl = (l: object[]) => l.map((x) => JSON.stringify(x)).join("\n");
    const files = (over: object = {}, english = ["A cat.", "A cow."]) => ({
      "manifest.json": JSON.stringify({ ...manifest("brought", ["en", "fr"]), addresses: 3, plugin: { id: "brought", title: "B", summary: "B", visibility: "public", price: null }, ...over }),
      "en.jsonl": jsonl(english.map((x, i) => ({ address: i + 1, text: x }))), "fr.jsonl": jsonl([{ address: 1, text: "Un chat.", from: "en" }]),
    });
    const send = async (body: unknown, who: string | null = OWNER) => {
      const r = await app.request("/corpora/import", { method: "POST", headers: { "content-type": "application/json", ...(who && { authorization: await word(who, M) }) }, body: JSON.stringify(body) });
      return { status: r.status, json: (await r.json()) as ImportCorpusResponse & { error?: string } };
    };
    const there = async () => (await app.request("/corpora/brought")).status;
    assert.deepEqual([(await send({ files: files(), check: false }, null)).status, (await send({ files: files(), check: false }, ANA)).status, await there()], [401, 403, 404]);
    for (const bad of [{}, { files: [] }, { files: { "manifest.json": 3 } }]) assert.equal((await send(bad)).status, 400);

    // Checked: what they hold, and nothing is written. Without `check: false`, neither.
    for (const body of [{ files: files(), check: true }, { files: files() }]) {
      const { json } = await send(body);
      assert.deepEqual([json.errors, json.replaces, json.written, json.corpus!.sentences, json.corpus!.languages, json.warnings.length], [[], false, false, 2, ["en", "fr"], 2]);
    }
    const broken = async (f: Record<string, string>) => (await send({ files: f, check: false })).json;
    const { "fr.jsonl": _fr, ...lost } = files();
    void _fr;
    assert.deepEqual((await broken(lost)).errors, ["fr.jsonl: this file is missing"]);
    assert.match((await broken({ ...files(), "manifest.json": "{" })).errors[0]!, /^manifest\.json: /);
    assert.match((await broken({ ...files(), "fr.jsonl": jsonl([{ address: 3, text: "x", from: "en" }]) })).errors[0]!, /no segment at address 3/);
    assert.equal(await there(), 404);

    const { json } = await send({ files: { ...files(), "build.py": "ignored" }, check: false });
    assert.deepEqual([json.written, await there(), (await sentence("fr", 1, "", "brought")).text], [true, 200, "Un chat."]);
    // The same one again, corrected.
    const again = await send({ files: files({}, ["A black cat.", "A cow."]), check: true });
    assert.equal(again.json.replaces, true);
    await send({ files: files({}, ["A black cat.", "A cow."]), check: false });
    assert.equal((await sentence("en", 1, "", "brought")).text, "A black cat.");
    // A name that is another's.
    for (const id of ["leksis-interface"]) assert.equal((await send({ files: files({ id }), check: true })).status, 409);
    await db.query(aql`UPDATE "brought" WITH { ownerDID: ${ANA} } IN plugins`);
    assert.equal((await send({ files: files(), check: false })).status, 409);
    for (const c of ["segments", "editions", "translations", "corpora", "plugins"]) await db.query(aql`FOR x IN ${db.collection(c)} FILTER x.origin.corpus == "brought" OR x.corpus == "brought" OR x._key == "brought" REMOVE x IN ${db.collection(c)}`);
  });

  await t.test("the levels of a corpus, and the accounts its owner lets edit it", async () => {
    const jsonl = (l: object[]) => l.map((x) => JSON.stringify(x)).join("\n");
    const ask = async <T>(method: AccountMethod, verb: string, path: string, who: string, body?: unknown) => {
      const r = await app.request(path, { method: verb, headers: { "content-type": "application/json", authorization: await word(who, method) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      return { status: r.status, json: (await r.json()) as T };
    };
    const base = (over: Partial<CorpusManifest> = {}): LoadedCorpus => ({
      manifest: { ...manifest("kept", ["en", "fr"]), ...over },
      lines: new Map([["en", [{ address: 1, text: "A cat.", difficulty: 40 }, { address: 2, text: "A cow.", difficulty: 90 }, { address: 3, text: "A pig." }]], ["fr", lines(["Un chat."], "en")]]),
    });
    await load(base({ levels: { from: 100, to: 300 } }));
    const corpus = async () => (await get<CorpusViewResponse>("/corpora/kept")).corpus;
    assert.deepEqual([(await corpus()).levels, (await corpus()).difficulties, "levelsFromApp" in (await corpus())], [{ from: 100, to: 300 }, { sentences: 3, graded: 2, lowest: 40, highest: 90 }, false]);
    const plugin = () => get<PluginSummary>("/corpora/plugins/p-kept");
    assert.deepEqual([(await plugin()).corpora[0]!.levels, (await plugin()).corpora[0]!.difficulties!.graded, (await plugin()).maintainers], [{ from: 100, to: 300 }, 2, []]);
    const rows = async (l: string) => (await get<SentencesResponse>(`/corpora/kept/sentences?language=${l}`)).sentences.map((s) => s.difficulty);
    assert.deepEqual([await rows("en"), await rows("fr")], [[40, 90, null], [40, 90, null]]);

    const levels = (who: string, value: unknown) => ask(ACCOUNT_METHODS.setCorpusLevels, "PUT", "/corpora/kept/levels", who, { levels: value });
    assert.equal((await levels(BOB, null)).status, 403);
    for (const bad of [undefined, 3, { from: 5, to: 5 }, { from: -1, to: 5 }, { from: 1.5, to: 5 }, { from: 0, to: 4001 }]) assert.equal((await levels(OWNER, bad)).status, 400, JSON.stringify(bad));
    assert.equal((await levels(OWNER, { from: 0, to: 500, more: 1 })).status, 200);
    // An import leaves alone what was written in the app.
    await load(base({ levels: { from: 100, to: 300 } }));
    assert.deepEqual((await corpus()).levels, { from: 0, to: 500 });

    const helpers = (who: string, maintainers: unknown) => ask<MaintainersResponse>(ACCOUNT_METHODS.setMaintainers, "PUT", "/corpora/plugins/p-kept/maintainers", who, { maintainers });
    assert.deepEqual([(await helpers(BOB, [BOB])).status, (await helpers(OWNER, "x")).status, (await helpers(OWNER, ["nobody.test"])).status], [403, 400, 404]);
    const files = (texts: string[], title = "Mine now") => ({ files: {
      "manifest.json": JSON.stringify({ ...manifest("kept", ["en"]), version: "1.1.0", plugin: { id: "p-kept", title, summary: "s", visibility: "private", price: 9 } }),
      "en.jsonl": jsonl(texts.map((text, i) => ({ address: i + 1, text }))),
    }, check: false });
    const bring = (who: string, body: object) => ask<ImportCorpusResponse>(ACCOUNT_METHODS.importCorpus, "POST", "/corpora/import", who, body);
    assert.equal((await bring(BOB, files(["A cat."]))).status, 403);
    assert.deepEqual((await helpers(OWNER, ["bob.test", BOB, OWNER])).json, { maintainers: [BOB] });
    assert.deepEqual((await plugin()).maintainers, [BOB]);
    const own = async (who: string) => (await ask<OwnCorporaResponse>(ACCOUNT_METHODS.getOwnCorpora, "GET", "/corpora/own", who)).json.corpora.filter((c) => c.key === "kept").map((c) => c.owner);
    assert.deepEqual([await own(OWNER), await own(BOB), await own(CAT)], [[true], [false], []]);

    // They edit the sentences, and nothing else.
    assert.equal((await levels(BOB, { from: 0, to: 600 })).status, 200);
    assert.equal((await ask(ACCOUNT_METHODS.addSentence, "POST", "/corpora/kept/added", BOB, { text: "A hen." })).status, 201);
    assert.equal((await bring(BOB, files(["A cat.", "A brown cow.", "A pig.", "A goat."]))).json.written, true);
    assert.deepEqual((await get<SentencesResponse>("/corpora/kept/sentences?language=en")).sentences.map((s) => s.text), ["A cat.", "A brown cow.", "A pig.", "A goat.", "A hen."]);
    const after = await plugin();
    assert.deepEqual([after.ownerDID, after.title, after.visibility, after.price, after.maintainers], [OWNER, "kept", "public", null, [BOB]]);
    assert.equal((await ask<ImportTranslationsResponse>(ACCOUNT_METHODS.importTranslations, "POST", "/corpora/kept/files", BOB, { files: { "br.jsonl": jsonl([{ address: 1, text: "Ur c’hazh." }]) }, check: false })).json.written, true);
    const refused = await Promise.all([
      ask(ACCOUNT_METHODS.closeCorpus, "PUT", "/corpora/kept/closed", BOB, { closed: true }), ask(ACCOUNT_METHODS.deleteCorpus, "POST", "/corpora/kept/delete", BOB, { check: false }),
      ask(ACCOUNT_METHODS.deleteCorpus, "POST", "/corpora/plugins/p-kept/delete", BOB, { check: false }), helpers(BOB, []),
      ask(ACCOUNT_METHODS.addSentence, "POST", "/corpora/kept/added", CAT, { text: "A fox." }),
    ]);
    assert.deepEqual(refused.map((r) => r.status), [403, 403, 403, 403, 403]);
    // Nor another corpus, in this plugin or elsewhere.
    const other = JSON.stringify({ ...manifest("kept-2", ["en"]), plugin: { id: "p-kept", title: "x", summary: "s", visibility: "public", price: null } });
    assert.equal((await bring(BOB, { files: { ...files(["A cat."]).files, "manifest.json": other }, check: false })).status, 409);
    const fresh = JSON.stringify({ ...manifest("kept-3", ["en"]), plugin: { id: "p-kept-3", title: "x", summary: "s", visibility: "public", price: null } });
    assert.equal((await bring(BOB, { files: { ...files(["A cat."]).files, "manifest.json": fresh }, check: false })).status, 403);
    assert.deepEqual((await helpers(OWNER, [])).json, { maintainers: [] });
    assert.equal((await levels(BOB, null)).status, 403);
    assert.equal((await ask(ACCOUNT_METHODS.deleteCorpus, "POST", "/corpora/plugins/p-kept/delete", OWNER, { check: false })).status, 200);
  });

  await t.test("translations brought to a corpus from files, then the corpus deleted, and its plugin", async () => {
    const jsonl = (l: object[]) => l.map((x) => JSON.stringify(x)).join("\n");
    const ask = async <T>(method: AccountMethod, path: string, body: unknown, who: string | null = OWNER) => {
      const r = await app.request(path, { method: "POST", headers: { "content-type": "application/json", ...(who && { authorization: await word(who, method) }) }, body: JSON.stringify(body) });
      return { status: r.status, json: (await r.json()) as T };
    };
    const files = (f: Record<string, string>, check = false, who: string | null = OWNER, corpus = "more") => ask<ImportTranslationsResponse>(ACCOUNT_METHODS.importTranslations, `/corpora/${corpus}/files`, { files: f, check }, who);
    const base = (): LoadedCorpus => ({
      manifest: manifest("more", ["en", "fr", "cy"]),
      lines: new Map([["en", lines(["A cat.", "A cow.", "A pig."])], ["fr", lines(["Un chat.", "Une vache."], "en")], ["cy", lines(["Cath."], "fr")]]),
    });
    await load(base());
    const br = { "br.jsonl": jsonl([{ address: 1, text: "Ur c’hazh.", from: "en", state: "translated" }, { address: 2, text: "Ur vuoc’h.", state: "to-verify" }]) };

    assert.deepEqual([(await files(br, true, null)).status, (await files(br, true, ANA)).status, (await files(br, true, OWNER, "none")).status, (await files(br, true, OWNER, "leksis-interface")).status, (await files({}, true)).status], [401, 403, 404, 403, 400]);
    const one = { language: "br", new: true, added: 2, changed: 0, same: 0, contributed: 0, missing: 1 };
    assert.deepEqual((await files(br, true)).json, { errors: [], languages: [one], written: false });
    assert.equal((await ask(ACCOUNT_METHODS.importTranslations, "/corpora/more/files", { files: br })).status, 200);
    assert.equal(await db.collection("editions").documentExists("more:br"), false, "nothing without check: false");
    const wrong: [Record<string, string>, RegExp][] = [
      [{ "breton file.jsonl": "" }, /name the file after its language/], [{ "en.jsonl": br["br.jsonl"] }, /the sentences themselves/], [{ "br.jsonl": "" }, /empty/], [{ "br.jsonl": "{" }, /not valid JSON/],
      [{ "br.jsonl": jsonl([{ address: 9, text: "x" }]) }, /address/], [{ "br.jsonl": jsonl([{ address: 1, text: "x" }, { address: 1, text: "y" }]) }, /repeated/],
      [{ "br.jsonl": jsonl([{ address: 3, text: "x", from: "fr" }]) }, /"from" fr has no text there/], [{ "br.jsonl": jsonl([{ address: 1, text: " x" }]) }, /whitespace/], [{ "br.jsonl": "null" }, /not a JSON object/],
    ];
    for (const [f, message] of wrong) {
      const { status: code, json } = await files(f);
      assert.equal(code, 200);
      assert.deepEqual([json.written, message.test(json.errors[0] ?? "")], [false, true], `${message}: ${json.errors[0]}`);
    }

    // Written: a new language, counted, linked, played, and kept by an import that does not have it.
    assert.deepEqual((await files(br)).json, { errors: [], languages: [one], written: true });
    const counts = async () => (await edition("br", "more")).counts;
    assert.deepEqual(await counts(), { translated: 1, toVerify: 1, toTranslate: 1 });
    const cat = await sentence("br", 1, "&with=fr", "more");
    assert.deepEqual([cat.text, cat.source?.text], ["Ur c’hazh.", "A cat."]);
    assert.ok((await new LearningService(db).next(learner, "br", "en"))?.hint?.text);
    const all = async () => canonical(await Promise.all(["editions", "segments", "translations"].map(async (c) =>
      (await db.query(aql`FOR x IN ${db.collection(c)} FILTER x.corpus == "more" OR x.origin.corpus == "more" SORT x._key RETURN UNSET(x, "_rev", "_id", "updatedAt", "createdAt", "completion")`)).all())));
    const before = await all();
    await files(br);
    assert.equal(await all(), before, "the same file again changes nothing");
    await load(base());
    assert.equal(await all(), before, "nor does the plugin again");

    // Somebody wrote in it: their text stays, the file's goes beside it. A file with some sentences leaves the others alone.
    await write(ANA, "br", "Kazh.", ref("more", 1, "en", "A cat."));
    await vote(BOB, "br", "Kazh.", ref("more", 1, "en", "A cat."));
    assert.equal((await sentence("br", 1, "", "more")).text, "Kazh.");
    const next = { "br.jsonl": jsonl([{ address: 1, text: "Ur c’hazh bihan." }, { address: 3, text: "Ur pemoc’h." }]) };
    assert.deepEqual((await files(next, true)).json.languages, [{ language: "br", new: false, added: 1, changed: 1, same: 0, contributed: 1, missing: 0 }]);
    await files(next);
    const written = await sentence("br", 1, "", "more");
    assert.deepEqual([written.text, written.versions.some((v) => v.text === "Ur c’hazh bihan.")], ["Kazh.", true]);
    assert.deepEqual([(await sentence("br", 2, "", "more")).text, (await sentence("br", 3, "", "more")).text], ["Ur vuoc’h.", "Ur pemoc’h."]);
    // A text changed: what was translated from it is to verify again, until it comes back.
    const welsh = async () => (await edition("cy", "more")).rows["1"]!.state;
    assert.equal(await welsh(), "translated");
    await files({ "fr.jsonl": jsonl([{ address: 1, text: "Le chat.", from: "en" }]) });
    assert.deepEqual([(await sentence("fr", 1, "", "more")).text, await welsh()], ["Le chat.", "to-verify"]);
    await files({ "fr.jsonl": jsonl([{ address: 1, text: "Un chat.", from: "en" }]) });
    assert.deepEqual([(await sentence("fr", 1, "", "more")).text, await welsh()], ["Un chat.", "translated"]);
    // Two at once, one made from the other.
    await files({ "ga.jsonl": jsonl([{ address: 1, text: "Cat.", from: "gd" }]), "gd.jsonl": jsonl([{ address: 1, text: "Cat beag.", from: "en" }]) });
    assert.equal((await edition("ga", "more")).rows["1"]!.from, "gd");

    // ---- deleted
    const drop = (path: string, check: boolean, who: string | null = OWNER) => ask<DeleteCorpusResponse & { error?: string }>(ACCOUNT_METHODS.deleteCorpus, `/corpora/${path}/delete`, { check }, who);
    const uri = `at://${CAT}/${LEKSIS_COMMENT_COLLECTION}/gone`;
    await send({ did: CAT, uri, record: commentRecord({ language: "br", about: ref("more", 1, "en", "A cat."), text: "Hm.", at: new Date(clock) }) });
    assert.deepEqual([(await drop("more", false, null)).status, (await drop("more", false, ANA)).status, (await drop("plugins/p-more", false, ANA)).status, (await drop("none", false)).status, (await drop("plugins/none", false)).status, (await drop("leksis-interface", false)).status, (await drop("plugins/p-leksis-interface", false)).status],
      [401, 403, 403, 404, 404, 403, 403]);
    // A course that stays practises on it.
    await db.query(aql`INSERT { _key: "p-inv", lessons: [{ key: "les" }] } INTO courses`);
    await db.query(aql`INSERT { _key: "les", plugin: "p-inv", practice: { corpus: "more", addresses: [1] } } INTO lessons`);
    assert.deepEqual([(await drop("more", true)).json.usedBy, (await drop("more", false)).status], [["inv"], 409]);
    await db.query(aql`REMOVE "les" IN lessons`);
    await db.query(aql`REMOVE "p-inv" IN courses`);

    const [exercise] = (await (await db.query(aql`FOR s IN segments FILTER s.origin.corpus == "more" AND s.current == true LIMIT 1 INSERT { _key: CONCAT("s:", s._key) } INTO exercises OPTIONS { overwriteMode: "ignore" } RETURN CONCAT("s:", s._key)`)).all()) as string[];
    const rest = async () => canonical(await Promise.all(["editions", "segments", "sentenceVersions", "contributions", "corpora", "plugins"].map(async (c) =>
      (await db.query(aql`FOR x IN ${db.collection(c)} FILTER x.corpus != "more" AND x.origin.corpus != "more" AND x._key NOT IN ["more", "p-more"] AND x.record.renders.corpus != "more" AND x.refused == null SORT x._key RETURN x`)).all())));
    const others = await rest();
    const figures = { corpora: ["more"], plugin: "more", course: null, sentences: 3, languages: 6, written: 1, votes: 1, comments: 1, usedBy: [], shipped: false };
    assert.deepEqual((await drop("more", true)).json, { ...figures, deleted: false });
    assert.equal((await app.request("/corpora/more")).status, 200);
    assert.deepEqual((await drop("more", false)).json, { ...figures, deleted: true });
    assert.deepEqual([(await app.request("/corpora/more")).status, (await app.request("/corpora/plugins/p-more")).status, await db.collection("exercises").documentExists(exercise!)], [404, 404, false]);
    for (const c of ["editions", "segments", "translations", "sentenceVersions", "contributions", "comments", "corpora", "plugins"])
      assert.deepEqual(await (await db.query(aql`FOR x IN ${db.collection(c)} FILTER x.corpus == "more" OR x.origin.corpus == "more" OR x._key IN ["more", "p-more"] OR x.record.renders.corpus == "more" RETURN x._key`)).all(), [], c);
    assert.equal(await rest(), others, "the other corpora are as they were");
    assert.equal(await ingestContribution(db, { ...events.at(-2)!, at: (clock += step), cid: "again" }), "unknown-sentence", "a record heard again brings nothing back");

    // The same name again: a new corpus, without what was written on the former one.
    await load(base());
    assert.deepEqual([(await sentence("fr", 1, "", "more")).text, (await edition("en", "more")).counts.translated, (await get<CorpusViewResponse>("/corpora/more?language=en")).corpus.languages], ["Un chat.", 3, ["cy", "en", "fr"]]);
    // Two corpora in a plugin: one goes, the plugin stays; then the whole plugin, with its course.
    const second = base();
    await load({ ...second, manifest: { ...second.manifest, id: "more-2", plugin: second.manifest.plugin } });
    assert.deepEqual([(await drop("more-2", true)).json.plugin, (await drop("more-2", false)).json.deleted], [null, true]);
    assert.deepEqual(((await db.collection("plugins").document("p-more")) as { corpora: string[] }).corpora, ["more"]);
    await db.query(aql`INSERT { _key: "p-more", lessons: [{ key: "l1" }] } INTO courses`);
    await db.query(aql`INSERT { _key: "l1", plugin: "p-more", practice: { corpus: "more", addresses: [1] } } INTO lessons`);
    await db.query(aql`INSERT { plugin: "p-more", revision: 1 } INTO courseRevisions`);
    assert.equal((await drop("more", false)).status, 409, "its own course practises on it");
    await send({ did: CAT, uri: `at://${CAT}/${LEKSIS_RATING_COLLECTION}/p-more`, record: ratingRecord("p-more", 4) });
    const whole = (await drop("plugins/p-more", false)).json;
    assert.deepEqual([whole.course, whole.corpora, whole.plugin, whole.deleted], [{ lessons: 1, learners: 0, ratings: 1 }, ["more"], "more", true]);
    for (const c of ["courses", "lessons", "courseRevisions", "courseDrafts", "ratings"]) assert.equal((await db.collection(c).count()).count, 0, c);
    assert.equal(await rest(), others);
  });

  await t.test("sentences its owner adds, takes out and puts back in the app, all left alone by an import", async () => {
    const own = (over: string[] = []): LoadedCorpus => ({
      manifest: manifest("add", ["en", "fr"]),
      lines: new Map([["en", lines(["A cat.", "A cow.", ...over])], ["fr", lines(["Un chat."], "en")]]),
    });
    await load(own());
    const ask = async <T>(who: string, method: AccountMethod, verb: string, path: string, body?: unknown): Promise<{ status: number; json: T }> => {
      const r = await app.request(path, { method: verb, headers: { "content-type": "application/json", authorization: await word(who, method) }, ...(body !== undefined && { body: JSON.stringify(body) }) });
      return { status: r.status, json: (await r.json()) as T };
    };
    const add = (body: unknown, who = OWNER, corpus = "add") => ask<AddSentenceResponse>(who, ACCOUNT_METHODS.addSentence, "POST", `/corpora/${corpus}/added`, body);
    const edit = async (query: string) => (await ask<EditSentencesResponse>(OWNER, ACCOUNT_METHODS.editSentences, "GET", `/corpora/add/edit?${query}`)).json;
    const listed = () => edit("view=added&with=fr,qtq");
    const seen = async (query: string) => (await edit(query)).sentences.map((s) => s.address);
    const counts = async (language: string) => (await edition(language, "add")).counts;
    // A service of its own: which corpora are played is kept for a minute.
    const fresh = new LearningService(db);
    const played = async () => (await fresh.next(learner, "qtq", "en"))?.hint?.text ?? null;

    const { corpora } = (await ask<OwnCorporaResponse>(OWNER, ACCOUNT_METHODS.getOwnCorpora, "GET", "/corpora/own")).json;
    assert.deepEqual(corpora.map((c) => c.key), ["add", "inv"], "not the app's own texts");
    assert.deepEqual((await ask<OwnCorporaResponse>(ANA, ACCOUNT_METHODS.getOwnCorpora, "GET", "/corpora/own")).json, { corpora: [] });
    assert.equal((await add({ text: "Mine." }, ANA)).status, 403);
    assert.equal((await add({ text: "Mine." }, OWNER, "leksis-interface")).status, 403);
    for (const bad of [{}, { text: " " }, { text: "a\nb" }, { text: "x", translations: { en: "x" } }, { text: "x", translations: { fr: "" } }, { text: "x", translations: { "not a tag": "x" } }, { text: "x", page: 3 }, { text: "x", page: "p".repeat(101) }])
      assert.equal((await add(bad)).status, 400, JSON.stringify(bad));
    assert.equal((await add({ text: "A cat." })).status, 409);
    assert.deepEqual(await counts("en"), { translated: 2, toVerify: 0, toTranslate: 0 }, "nothing was written");

    const first = await add({ text: " A dog. ", translations: { fr: "Un chien.", qtq: "Kiki." }, page: "p. 12" });
    assert.deepEqual([first.status, first.json.address], [201, 1_000_001]);
    assert.equal((await add({ text: "A hen." })).json.address, 1_000_002);
    assert.deepEqual(await listed(), {
      corpus: { key: "add", title: "add", sourceLanguage: "en", languages: ["en", "fr", "qtq"], owner: true }, total: 2,
      sentences: [{ address: 1_000_002, text: "A hen.", page: null, translations: {}, people: [] }, { address: 1_000_001, text: "A dog.", page: "p. 12", translations: { fr: "Un chien.", qtq: "Kiki." }, people: [] }],
    });
    const after = async () => [await counts("en"), await counts("fr"), await counts("qtq")];
    const expected = [{ translated: 4, toVerify: 0, toTranslate: 0 }, { translated: 2, toVerify: 0, toTranslate: 2 }, { translated: 1, toVerify: 0, toTranslate: 3 }];
    assert.deepEqual(await after(), expected);
    const shown = await sentence("fr", 1_000_001, "", "add");
    assert.deepEqual([shown.text, shown.source?.text, shown.label], ["Un chien.", "A dog.", "p. 12"]);
    assert.equal(await played(), "A dog.", "played, with its translation");

    // The same files again, then one sentence more.
    await load(own());
    assert.deepEqual(await after(), expected);
    await load(own(["A pig."]));
    assert.deepEqual(await counts("en"), { translated: 5, toVerify: 0, toTranslate: 0 });
    assert.equal((await listed()).total, 2);
    await load(own());

    // Finding one: without accents or capitals, in the translations shown and the pages too.
    assert.deepEqual(await seen(""), [1, 2, 1_000_001, 1_000_002]);
    assert.deepEqual([await seen("q=A COW"), await seen("q=chien&with=fr"), await seen("q=p.%2012"), await seen("q=nothing"), await seen("after=3")], [[2], [1_000_001], [1_000_001], [], [1_000_002]]);
    assert.equal((await ask(OWNER, ACCOUNT_METHODS.editSentences, "GET", "/corpora/add/edit?view=other")).status, 400);
    assert.equal((await ask(ANA, ACCOUNT_METHODS.editSentences, "GET", "/corpora/add/edit")).status, 403);

    const move = (method: AccountMethod, verb: string) => (address: number, who = OWNER, corpus = "add") => ask(who, method, verb, `/corpora/${corpus}/edit/${address}`).then((r) => r.status);
    const out = move(ACCOUNT_METHODS.removeSentence, "DELETE");
    const back = move(ACCOUNT_METHODS.putSentenceBack, "PUT");
    assert.deepEqual([await out(1, ANA), await out(1_000_009), await out(1, OWNER, "leksis-interface"), await back(1), await back(1, ANA)], [403, 404, 403, 404, 403]);

    // One added, taken out.
    assert.equal(await out(1_000_001), 200);
    assert.deepEqual(await seen("view=added"), [1_000_002]);
    const without = [{ translated: 3, toVerify: 0, toTranslate: 0 }, { translated: 1, toVerify: 0, toTranslate: 2 }, { translated: 0, toVerify: 0, toTranslate: 3 }];
    assert.deepEqual(await after(), without);
    assert.equal(await played(), null);
    await load(own());
    assert.deepEqual(await after(), without, "an import does not bring it back");
    assert.equal(await back(1_000_001), 200);
    assert.deepEqual(await after(), expected);
    assert.deepEqual(await listed(), {
      corpus: { key: "add", title: "add", sourceLanguage: "en", languages: ["en", "fr", "qtq"], owner: true }, total: 2,
      sentences: [{ address: 1_000_002, text: "A hen.", page: null, translations: {}, people: [] }, { address: 1_000_001, text: "A dog.", page: "p. 12", translations: { fr: "Un chien.", qtq: "Kiki." }, people: [] }],
    });
    assert.equal(await played(), "A dog.");

    // One of the files, which still have it: out of every language, and a lesson that names it is still good.
    assert.equal(await out(1), 200);
    const fewer = [{ translated: 3, toVerify: 0, toTranslate: 0 }, { translated: 1, toVerify: 0, toTranslate: 2 }, { translated: 1, toVerify: 0, toTranslate: 2 }];
    assert.deepEqual(await after(), fewer);
    await load(own());
    await load(own(["A pig."]));
    await load(own());
    assert.deepEqual(await after(), fewer);
    assert.deepEqual([await seen(""), await seen("view=removed")], [[2, 1_000_001, 1_000_002], [1]]);
    assert.deepEqual((await edit("view=removed&with=fr")).sentences[0], { address: 1, text: "A cat.", page: "x 1", translations: { fr: "Un chat." }, people: [] });
    const lesson = { teaches: "en", plugin: "add", lessons: [{ practice: { corpus: "add", addresses: [1, 2] } }] } as unknown as CourseContent;
    assert.ok((await practiceCorpora(db, lesson)).get("add")!.has(1));
    assert.equal(await back(1), 200);
    assert.deepEqual(await after(), expected);
    assert.equal((await sentence("fr", 1, "", "add")).text, "Un chat.");

    // One people wrote on: their records wait, and what they withdraw meanwhile is withdrawn.
    const hen = ref("add", 1_000_002, "en", "A hen.");
    const uri = await write(ANA, "fr", "Une poule.", hen);
    const other = await write(BOB, "fr", "La poule.", hen);
    assert.equal((await status(uri)).state, "indexed");
    await vote(BOB, "fr", "Une poule.", hen);
    assert.deepEqual((await listed()).sentences[0]!.people, [{ language: "fr", written: 2, for: 1, against: 0, comments: 0 }]);
    assert.deepEqual([(await edit("view=contributed&with=fr")).total, await seen("view=contributed")], [1, [1_000_002]]);
    assert.equal((await counts("fr")).disputed, 1);
    assert.equal(await out(1_000_002), 200);
    await load(own());
    await ingestContribution(db, { did: BOB, uri: other, cid: "gone", at: (clock += 1000) });
    assert.deepEqual([(await after())[1], await seen("view=added")], [{ translated: 2, toVerify: 0, toTranslate: 1 }, [1_000_001]]);
    assert.equal(await back(1_000_002), 200);
    assert.deepEqual(await counts("fr"), { translated: 3, toVerify: 0, toTranslate: 1 }, "one version is left, and somebody agreed with it");
    const again = await sentence("fr", 1_000_002, "", "add");
    assert.deepEqual([again.text, again.versions.map((v) => v.text)], ["Une poule.", ["Une poule."]]);

    assert.equal(await out(1_000_001), 200);
    assert.equal((await add({ text: "A dog." })).json.address, 1_000_003, "never the address of another");
  });

  await t.test("stars: one for each account, from those who follow the course, never its owner", async () => {
    const at = "2026-12-20T10:00:00.000Z";
    const uri = (who: string, plugin = "p-inv") => `at://${who}/${LEKSIS_RATING_COLLECTION}/${plugin}`;
    const rate = (who: string, stars: unknown, plugin = "p-inv") => send({ did: who, uri: uri(who, plugin), record: { ...ratingRecord("p-inv", 1), stars } });
    const rating = async () => {
      const one = await get<PluginSummary>("/corpora/plugins/p-inv");
      assert.deepEqual((await get<PluginsResponse>("/corpora/plugins")).plugins.find((p) => p.key === "p-inv"), { ...one, corpora: one.corpora.map(({ difficulties, ...c }) => (assert.ok(difficulties), c)) });
      return one.rating;
    };
    const follow = (did: string, course: Record<string, unknown>) =>
      db.query(aql`INSERT { secretHash: ${`stars ${did}`}, did: ${did}, known: [], languages: {}, courses: { "p-inv": ${course} } } INTO learners`);
    const done = { "1": { openedAt: at, listened: false, doneAt: at, played: [] } };

    assert.equal(await rate(ANA, 5), "invalid", "it carries no course");
    assert.equal((await db.collection("ratings").count()).count, 0);
    await db.query(aql`INSERT { _key: "p-inv", teaches: "en", lessons: [] } INTO courses`);
    assert.equal(await rating(), null);
    await follow(ANA, { addedAt: at, lessons: done });
    await follow(BOB, { addedAt: at, lessons: { "1": { openedAt: at, listened: false, doneAt: null, played: [] } } });
    // Removed since: it was added.
    await follow(CAT, { addedAt: null, changedAt: at, lessons: done });
    await follow(OWNER, { addedAt: at, lessons: done });
    for (const bad of [0, 6, 2.5, "4", null]) assert.equal(await rate(ANA, bad), "invalid");
    assert.equal(await rate(ANA, 4, "p-more"), "invalid", "another course's key");
    for (const [who, stars] of [[ANA, 4], [BOB, 1], [OWNER, 5]] as const) assert.equal(await rate(who, stars), null);
    assert.deepEqual(await rating(), { count: 1, mean: null }, "neither the owner nor somebody who finished no lesson");
    // The lesson is heard of after the stars.
    await db.query(aql`FOR l IN learners FILTER l.did == ${BOB} UPDATE l WITH { courses: { "p-inv": { lessons: ${done} } } } IN learners`);
    await rate(CAT, 5);
    assert.deepEqual(await rating(), { count: 3, mean: 3.3 });
    await rate(BOB, 5);
    assert.deepEqual(await rating(), { count: 3, mean: 4.7 }, "changed, not added");
    await ingestContribution(db, { did: BOB, uri: uri(BOB), cid: "old", at: 1, record: ratingRecord("p-inv", 1) });
    assert.deepEqual(await rating(), { count: 3, mean: 4.7 }, "an event heard late");
    await db.query(aql`INSERT { did: ${CAT}, inactive: true } INTO leaderboardMembers`);
    assert.deepEqual(await rating(), { count: 2, mean: null }, "an account no longer in use");
    await db.query(aql`FOR m IN leaderboardMembers FILTER m.did == ${CAT} REMOVE m IN leaderboardMembers`);
    await send({ did: BOB, uri: uri(BOB) });
    assert.deepEqual(await rating(), { count: 2, mean: null }, "taken back");
    await db.query(aql`REMOVE "p-inv" IN courses`);
  });
});
