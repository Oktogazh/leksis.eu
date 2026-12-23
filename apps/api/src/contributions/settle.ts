// From the records to what is shown (ADR-0026): reads what was said about some sentences, replays it
// (`consensus.ts`) and brings `sentenceVersions`, `standings`, `segments`, `translations` and
// `editions` in line. Running it again changes nothing, so it also repairs.
//
// The firehose and an import may run at once, in two processes: each change takes
// `sentenceVersions` for itself, and starts again when another one wrote first.

import { createHash } from "node:crypto";
import { aql, type Database } from "arangojs";
import {
  INTERFACE_CORPUS,
  interfaceTextProblem,
  neededIn,
  openVersions,
  openVotes,
  votesFor,
  type ContributionDoc,
  type ContributionRefusal,
  type Pair,
  type SegmentDoc,
  type SentenceChange,
  type SentenceResponse,
  type SentenceVersion,
} from "@leksis/types";
import { editionKey, segmentKey, translationKey } from "../corpus/keys";
import { replay, IMPORT, isWeighed, type Base, type Filed, type Outcome, type Ruling, type Sentence, type Vote } from "./consensus";

export type Query = <T>(q: ReturnType<typeof aql>) => Promise<T[]>;

export interface Place {
  corpus: string;
  language: string;
  address: number;
}
export const sentenceKey = (p: Place): string => `${p.corpus}.${p.language}.${p.address}`;
export const contributionKey = (uri: string): string => createHash("sha256").update(uri).digest("hex").slice(0, 32);

/** `sentenceVersions` document. `filed` and `rulings` are kept; the rest is computed. */
export interface SentenceDoc extends Place {
  _key: string;
  filed: Filed[];
  rulings: (Ruling & { by: string })[];
  weighed: boolean;
  versions: SentenceVersion[];
  history: SentenceChange[];
  refused: Record<string, ContributionRefusal>;
  updatedAt: string;
}

export const direct = (db: Database): Query => async <T>(q: ReturnType<typeof aql>) => (await db.query(q)).all() as Promise<T[]>;

const WRITTEN = ["contributions", "segments", "translations", "editions", "corpora", "standings"];

/** One change of the contributions at a time. Conflicts with other writers start it again. */
export async function change<T>(db: Database, f: (query: Query) => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    const trx = await db.beginTransaction({ exclusive: ["sentenceVersions"], write: WRITTEN, read: ["plugins"] }, { lockTimeout: 60 });
    try {
      const result = await f(async <R>(q: ReturnType<typeof aql>) => {
        const cursor = await trx.step(() => db.query(q));
        return trx.step(() => cursor.all()) as Promise<R[]>;
      });
      await trx.commit();
      return result;
    } catch (err) {
      await trx.abort().catch(() => undefined);
      // 1200: write conflict; 18: lock timeout.
      if (![1200, 18].includes((err as { errorNum?: number }).errorNum ?? 0) || i >= 9) throw err;
      await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (i + 1)));
    }
  }
}

/** What the corpus asks for: its own language's sentences, whatever the language translated to. */
export interface SourceSentence {
  address: number;
  segment: string;
  label: string | null;
  tags: string[] | null;
}
const sources = new WeakMap<Database, Map<string, { rev: string; sentences: SourceSentence[] }>>();

/** The sentences of a corpus, in order. Kept until its source edition is written again. */
export async function corpusSentences(db: Database, query: Query, corpus: string, sourceLanguage: string): Promise<SourceSentence[]> {
  const key = editionKey(corpus, sourceLanguage);
  const kept = sources.get(db) ?? new Map<string, { rev: string; sentences: SourceSentence[] }>();
  sources.set(db, kept);
  const [rev] = await query<string>(aql`FOR e IN editions FILTER e._key == ${key} RETURN e._rev`);
  if (rev === undefined) return [];
  const old = kept.get(corpus);
  if (old?.rev === rev) return old.sentences;
  const sentences = await query<SourceSentence>(aql`
    LET rows = DOCUMENT("editions", ${key}).rows
    FOR a IN ATTRIBUTES(rows)
      LET s = DOCUMENT("segments", rows[a].segment)
      SORT TO_NUMBER(a)
      RETURN { address: TO_NUMBER(a), segment: rows[a].segment, label: s.origin.label, tags: s.tags }`);
  kept.set(corpus, { rev, sentences });
  return sentences;
}

export interface CorpusInfo {
  key: string;
  owner: string | null;
  version: string;
  sourceLanguage: string;
  licence: string | null;
  /** Of a private plugin: its owner alone writes there. */
  private: boolean;
  closures: { from: string; to: string | null }[];
}
export async function corpusInfo(query: Query, corpus: string): Promise<CorpusInfo | null> {
  const [c] = await query<CorpusInfo>(aql`
    LET c = DOCUMENT("corpora", ${corpus}) FILTER c != null
    LET p = DOCUMENT("plugins", c.plugin)
    RETURN { key: c._key, owner: p.ownerDID, private: p.visibility == "private", version: c.version,
      sourceLanguage: c.sourceLanguage, licence: c.licence, closures: c.closures || [] }`);
  return c ?? null;
}
export const isClosed = (c: Pick<CorpusInfo, "closures">, at = Date.now()): boolean =>
  c.closures.some(({ from, to }) => at >= Date.parse(from) && (to === null || at < Date.parse(to)));

/** What an import, or the edition it wrote, holds for a sentence nobody had touched. */
async function filedNow(query: Query, p: Place): Promise<Filed[]> {
  const [f] = await query<Omit<Filed, "at"> & { at: string }>(aql`
    LET row = DOCUMENT("editions", ${editionKey(p.corpus, p.language)}).rows[${String(p.address)}]
    FILTER row != null AND row.contributed != true
    LET s = DOCUMENT("segments", row.segment)
    LET source = FIRST(FOR e IN translations FILTER e._to == s._id AND e.outdated != true
      LET f = DOCUMENT(e._from) FILTER f.language == row.from
      SORT f.current DESC LIMIT 1 RETURN f.text)
    RETURN { text: s.text, state: row.was || row.state, at: s.createdAt,
      base: row.from == null ? null : { language: row.from, text: source || "" } }`);
  return f ? [{ ...f, at: Date.parse(f.at) }] : [];
}

const blank = async (query: Query, p: Place): Promise<SentenceDoc> => ({
  _key: sentenceKey(p), corpus: p.corpus, language: p.language, address: p.address, filed: await filedNow(query, p), rulings: [],
  weighed: false, versions: [], history: [], refused: {}, updatedAt: new Date().toISOString(),
});

/** The document of a sentence, begun from what the files hold when nobody had touched it. */
async function openSentence(query: Query, p: Place): Promise<void> {
  const [there] = await query<1>(aql`FOR v IN sentenceVersions FILTER v._key == ${sentenceKey(p)} RETURN 1`);
  if (!there) await query(aql`INSERT ${await blank(query, p)} INTO sentenceVersions`);
}

const baseOf = (language: string, renders: { language: string; text: string }): Base | null =>
  renders.language === language ? null : { language: renders.language, text: renders.text };

/** Everything said about these sentences, ready to replay. */
async function gather(query: Query, docs: SentenceDoc[], infos: Map<string, CorpusInfo>): Promise<Sentence[]> {
  const records = await query<Required<Pick<ContributionDoc, "uri" | "did" | "at" | "sentence" | "record">>>(aql`
    FOR c IN contributions FILTER c.sentence IN ${docs.map((d) => d._key)}
      RETURN KEEP(c, "uri", "did", "at", "sentence", "record")`);
  const by = groups(records, (r) => r.sentence);

  // The app's own texts: a translation must keep the marks the code fills in.
  let interfaceTexts: { labels: Map<number, string>; english: Record<string, string> } | null = null;
  if (docs.some((d) => d.corpus === INTERFACE_CORPUS)) {
    const lines = await query<[number, string, string]>(aql`
      LET c = DOCUMENT("corpora", ${INTERFACE_CORPUS})
      LET rows = DOCUMENT("editions", CONCAT(c._key, ":", c.sourceLanguage)).rows
      FOR a IN ATTRIBUTES(rows) LET s = DOCUMENT("segments", rows[a].segment)
        FILTER s.origin.label != null RETURN [TO_NUMBER(a), s.origin.label, s.text]`);
    interfaceTexts = { labels: new Map(lines.map(([a, l]) => [a, l])), english: Object.fromEntries(lines.map(([, l, t]) => [l, t])) };
  }
  // Two texts can share the short key of a segment, on purpose: the second is not taken.
  const held = await query<{ key: string; text: string }>(aql`
    FOR d IN ${docs.map(({ _key, corpus, language, address }) => ({ _key, corpus, language, address }))}
      FOR s IN segments
        FILTER s.origin.corpus == d.corpus AND s.language == d.language AND s.origin.address == d.address
        RETURN { key: s._key, text: s.text }`);
  const texts = new Map(held.map((h) => [h.key, h.text]));

  return docs.map((d) => {
    const info = infos.get(d.corpus)!;
    return {
      key: d._key,
      owner: info.owner,
      closed: (at) => isClosed(info, at),
      refuse: (text) => {
        if ((texts.get(segmentKey(d.corpus, d.language, d.address, text)) ?? text) !== text) return "invalid";
        if (d.corpus !== INTERFACE_CORPUS || !interfaceTexts) return null;
        if (d.language === info.sourceLanguage) return "source-in-code";
        const label = interfaceTexts.labels.get(d.address);
        return label !== undefined && interfaceTextProblem(interfaceTexts.english, label, text, d.language) ? "placeholders" : null;
      },
      filed: d.filed,
      rulings: d.rulings,
      records: (by.get(d._key) ?? []).map(({ uri, did, at, record: r }) =>
        "preferred" in r
          ? { kind: "vote", uri, did, at, preferred: r.preferred, over: r.over ?? null, base: baseOf(d.language, r.renders), source: r.renders.text }
          : { kind: "segment", uri, did, at, text: r.text, replaces: r.replaces ?? null, base: baseOf(d.language, r.renders) }),
    };
  });
}

/**
 * What an account said about a sentence, and what each of its possible choices would do: they are
 * tried with the rules themselves, on this sentence alone, everyone keeping their present standing.
 * Without an account, for a newcomer. `source`: the sentence as it is read. Writes nothing.
 */
export async function foresee(db: Database, info: CorpusInfo, p: Place, source: Base, voter: string | null): Promise<Pick<SentenceResponse, "votes" | "effects">> {
  const query = direct(db);
  const [doc] = await query<SentenceDoc>(aql`FOR v IN sentenceVersions FILTER v._key == ${sentenceKey(p)} RETURN v`);
  // Nothing to say about a sentence without a text.
  const [sentence] = await gather(query, [doc ?? (await blank(query, p))], new Map([[p.corpus, info]]));
  const did = voter ?? "did:none";
  const mine = sentence!.records
    .flatMap((r) => (r.kind === "vote" && r.did === did ? [{ uri: r.uri, at: r.at, preferred: r.preferred, ...(r.over !== null && { over: r.over }), source: r.source }] : []))
    .sort((a, b) => a.at - b.at || (a.uri < b.uri ? -1 : 1));
  const votes = mine.map(({ preferred, over, source }) => ({ preferred, ...(over !== undefined && { over }), source: source ?? "" }));
  if (isClosed(info) && info.owner !== did) return { votes, effects: [] };

  const people = [...new Set([did, ...sentence!.records.map((r) => r.did)])];
  const known = new Map((await query<[string, number]>(aql`
    FOR s IN standings FILTER s._key IN ${people.map((d) => contributionKey(`${p.language}:${d}`))} RETURN [s.did, s.rating]`)));
  const now = replay([sentence!], known).outcomes.get(sentence!.key)!;
  const at = Math.max(Date.now(), ...sentence!.records.map((r) => r.at + 1), ...sentence!.rulings.map((r) => r.at + 1));
  // Each is worked out anew, so only for the first ones: the current version, and those nearest to it.
  const effects = openVersions(now.versions).slice(0, MAX_EFFECTS).filter((v) => !v.authors.includes(did)).map(({ text }) => {
    const chosen = votesFor(now.versions, text);
    const dropped = new Set([...openVotes(now.versions, mine), ...mine.filter((m) => chosen.some((c) => samePair(c, m)))].map((m) => m.uri));
    const records = [
      ...sentence!.records.filter((r) => !dropped.has(r.uri)),
      ...chosen.map((c, i): Vote => ({ kind: "vote", uri: `at://new/${i}`, did, at, preferred: c.preferred, over: c.over ?? null, base: baseOf(p.language, source), source: source.text })),
    ];
    const then = replay([{ ...sentence!, records }], known).outcomes.get(sentence!.key)!;
    return { text, shown: then.current?.text === text, settled: !then.disputed };
  });
  return { votes, effects };
}
const MAX_EFFECTS = 10;
const samePair = (a: Pair, b: Pair) => [a.preferred, a.over ?? ""].sort().join("\n") === [b.preferred, b.over ?? ""].sort().join("\n");

/** The texts shown now at some addresses of a corpus: `language:address` → the segment. */
async function shownTexts(query: Query, corpus: string, languages: string[], addresses: number[]): Promise<Map<string, { key: string; text: string }>> {
  const found = await query<{ at: string; key: string; text: string }>(aql`
    FOR l IN ${languages}
      LET rows = DOCUMENT("editions", CONCAT(${corpus}, ":", l)).rows
      FILTER rows != null
      FOR a IN ${addresses.map(String)}
        FILTER rows[a] != null
        RETURN { at: CONCAT(l, ":", a), key: rows[a].segment, text: DOCUMENT("segments", rows[a].segment).text }`);
  return new Map(found.map((f) => [f.at, f]));
}

const iso = (at: number) => new Date(at).toISOString();

/** Write what one sentence comes to, and say what became of the text shown. */
async function apply(query: Query, info: CorpusInfo, d: SentenceDoc, sentence: Sentence, out: Outcome): Promise<"same" | "first" | "changed"> {
  const { corpus, language, address } = d;
  const cur = out.current;
  const curKey = cur && segmentKey(corpus, language, address, cur.text);
  const baseLanguages = [...new Set([info.sourceLanguage, ...out.versions.flatMap((v) => (v.base ? [v.base.language] : []))])].filter((l) => l !== language);
  const shown = await shownTexts(query, corpus, [language, ...baseLanguages], [address]);
  const before = shown.get(`${language}:${address}`)?.key ?? null;
  const outdated = (base: Base | null) => base !== null && shown.get(`${base.language}:${address}`)?.text !== base.text;
  /** A language the corpus does not have at this address is no source. */
  const from = (base: Base | null) => base && (shown.has(`${base.language}:${address}`) ? base.language : info.sourceLanguage);

  // The segments: one document per version, whatever it comes from.
  const [model] = await query<{ label: string | null; difficulty: number | null; tags: string[] | null }>(aql`
    LET own = FIRST(FOR s IN segments
      FILTER s.origin.corpus == ${corpus} AND s.language == ${language} AND s.origin.address == ${address} AND s.author == ${IMPORT}
      SORT s.current DESC, s.createdAt DESC LIMIT 1 RETURN s)
    LET source = DOCUMENT("segments", ${shown.get(`${info.sourceLanguage}:${address}`)?.key ?? ""})
    RETURN { label: own.origin.label || source.origin.label, difficulty: own.difficulty, tags: own.tags }`);
  const segments: SegmentDoc[] = out.versions.filter((v) => v.authors[0] !== IMPORT).map((v) => ({
    _key: segmentKey(corpus, language, address, v.text),
    text: v.text,
    language,
    author: v.authors[0]!,
    version: info.version,
    current: false,
    origin: { corpus, address, ...(model?.label && { label: model.label }), ...(v.uri && { record: v.uri }) },
    ...(typeof model?.difficulty === "number" && { difficulty: model.difficulty }),
    ...(model?.tags?.length && { tags: model.tags }),
    createdAt: iso(v.at),
  }));
  await query(aql`FOR s IN ${segments} INSERT s INTO segments OPTIONS { overwriteMode: "ignore" }`);
  await query(aql`
    FOR s IN segments
      FILTER s.origin.corpus == ${corpus} AND s.language == ${language} AND s.origin.address == ${address}
      FILTER s.current != (s._key == ${curKey})
      UPDATE s WITH { current: s._key == ${curKey} } IN segments`);

  // Its links to what it renders. Always one to the corpus's own language too: that is how a
  // sentence translated from French finds its hint in Welsh.
  if (cur && curKey) {
    const edges = baseLanguages
      .filter((l) => l === info.sourceLanguage || l === cur.base?.language)
      .flatMap((l) => {
        const source = shown.get(`${l}:${address}`);
        const old = outdated(cur.base);
        return source ? [{
          _key: translationKey(source.key, curKey), _from: `segments/${source.key}`, _to: `segments/${curKey}`,
          preference: old ? 0 : 1, corpus, current: true, outdated: old, createdAt: new Date().toISOString(),
        }] : [];
      });
    await query(aql`
      FOR e IN ${edges} UPSERT { _key: e._key } INSERT e
        UPDATE { current: true, outdated: e.outdated, preference: e.preference } IN translations`);
  }
  await query(aql`
    FOR s IN segments
      FILTER s.origin.corpus == ${corpus} AND s.language == ${language} AND s.origin.address == ${address}
      FOR v, e IN 1..1 ANY s translations
        LET live = s.current == true AND v.current == true
        FILTER e.current != live
        UPDATE e WITH { current: live } IN translations`);

  // The edition's line.
  const untouched = !sentence.records.length && !sentence.rulings.length;
  const old = cur ? outdated(cur.base) : false;
  const row = cur && curKey ? {
    state: out.verified && !old ? "translated" : "to-verify",
    segment: curKey,
    from: from(cur.base),
    ...(old && { outdated: true }),
    ...(untouched && old && cur.filedVerified && { was: "translated" }),
    ...(!untouched && { contributed: true }),
    ...(out.disputed && { disputed: true }),
  } : null;
  await query(aql`
    LET e = DOCUMENT("editions", ${editionKey(corpus, language)})
    LET rows = UNSET(e.rows, ${String(address)})
    UPDATE e WITH { rows: ${row} == null ? rows : MERGE(rows, { [${String(address)}]: ${row} }) }
      IN editions OPTIONS { mergeObjects: false }`);

  if (untouched) await query(aql`REMOVE ${d._key} IN sentenceVersions`);
  else {
    const doc: SentenceDoc = {
      ...d,
      weighed: isWeighed(sentence),
      versions: out.versions.map((v) => ({
        text: v.text, authors: v.authors, uri: v.uri, createdAt: iso(v.at), status: v.status, rating: Math.round(v.rating * 10) / 10,
        agreements: v.agreed.size, from: from(v.base), outdated: outdated(v.base),
      })),
      history: out.history.map((h) => ({ ...h, at: iso(h.at) })),
      refused: Object.fromEntries([...out.refused].map(([uri, reason]) => [contributionKey(uri), reason])),
      updatedAt: new Date().toISOString(),
    };
    await query(aql`REPLACE ${d._key} WITH ${doc} IN sentenceVersions`);
  }
  return before === curKey ? "same" : before === null ? "first" : "changed";
}

/** Count an edition again: what is translated, among what this language needs. */
export async function recount(db: Database, query: Query, corpus: string, language: string, sourceLanguage: string): Promise<void> {
  const needed = (await corpusSentences(db, query, corpus, sourceLanguage)).filter((s) => neededIn(language, s.tags ?? undefined)).map((s) => String(s.address));
  await query(aql`
    LET e = DOCUMENT("editions", ${editionKey(corpus, language)}) FILTER e != null
    LET rows = (FOR a IN ${needed} FILTER e.rows[a] != null RETURN e.rows[a])
    LET translated = LENGTH(rows[* FILTER CURRENT.state == "translated" RETURN 1])
    LET counts = { translated, toVerify: LENGTH(rows) - translated, toTranslate: ${needed.length} - LENGTH(rows),
      disputed: LENGTH(rows[* FILTER CURRENT.disputed == true RETURN 1]) || null }
    LET completion = ${needed.length} == 0 ? 0 : ROUND(translated / ${Math.max(1, needed.length)} * 1000) / 10
    FILTER MERGE({ disputed: null }, e.counts) != counts OR e.completion != completion
    UPDATE e WITH { counts, completion, updatedAt: DATE_ISO8601(DATE_NOW()) } IN editions OPTIONS { keepNull: false, mergeObjects: true }`);
}

/** An edition for a language the corpus does not have yet. Empty: nothing is translated. */
export async function openEdition(query: Query, corpus: string, language: string, addedBy: string, sentences: readonly SourceSentence[], at = Date.now()): Promise<boolean> {
  const needed = sentences.filter((s) => neededIn(language, s.tags ?? undefined)).length;
  const doc = {
    _key: editionKey(corpus, language), corpus, language, rows: {},
    counts: { translated: 0, toVerify: 0, toTranslate: needed }, completion: 0, addedBy, addedAt: iso(at), updatedAt: new Date().toISOString(),
  };
  const [created] = await query<boolean>(aql`
    FILTER DOCUMENT("editions", ${doc._key}) == null
    INSERT ${doc} INTO editions RETURN true`);
  if (created) {
    await query(aql`
      LET c = DOCUMENT("corpora", ${corpus})
      UPDATE c WITH { languages: SORTED_UNIQUE(PUSH(c.languages, ${language})) } IN corpora`);
  }
  return created === true;
}

/**
 * The text of these sentences changed in `language`. What was translated from it is to verify again:
 * still shown, still a hint, linked to the new text as made from an earlier one. When the text it was
 * made from comes back, so does its state. Lines of the files only: those people wrote on are worked
 * out again from their records.
 */
async function carryOver(query: Query, corpus: string, language: string, addresses: number[]): Promise<void> {
  const list = addresses.map(String);
  await query(aql`
    LET rows = DOCUMENT("editions", ${editionKey(corpus, language)}).rows
    FOR a IN ${list}
      FILTER rows[a] != null
      LET fresh = rows[a].segment
      LET ends = UNIQUE(FOR s IN segments
        FILTER s.origin.corpus == ${corpus} AND s.language == ${language} AND s.origin.address == TO_NUMBER(a) AND s._key != fresh
        FOR e IN translations FILTER e._from == s._id
          LET t = DOCUMENT(e._to) FILTER t.current == true
          RETURN t._key)
      FOR t IN ends
        INSERT { _key: SUBSTRING(SHA256(CONCAT(fresh, ">", t)), 0, 24), _from: CONCAT("segments/", fresh), _to: CONCAT("segments/", t),
          preference: 0, corpus: ${corpus}, current: true, outdated: true, createdAt: DATE_ISO8601(DATE_NOW()) }
        INTO translations OPTIONS { overwriteMode: "ignore" }`);
  await query(aql`
    LET mine = DOCUMENT("editions", ${editionKey(corpus, language)}).rows
    FOR e IN editions
      FILTER e.corpus == ${corpus} AND e.language != ${language}
      LET moved = (FOR a IN ${list}
        LET r = e.rows[a]
        FILTER r != null AND r.from == ${language} AND r.contributed != true AND mine[a] != null
        LET link = DOCUMENT("translations", SUBSTRING(SHA256(CONCAT(mine[a].segment, ">", r.segment)), 0, 24))
        LET good = link != null AND link.outdated != true
        FILTER good ? r.was != null : r.outdated != true
        RETURN { a, row: good ? { state: r.was, outdated: null, was: null } : { state: "to-verify", outdated: true, was: r.state },
          lost: !good AND r.state == "translated" ? 1 : 0, won: good AND r.was == "translated" ? 1 : 0 })
      FILTER LENGTH(moved) > 0
      LET translated = e.counts.translated + SUM(moved[*].won) - SUM(moved[*].lost)
      LET toVerify = e.counts.toVerify - SUM(moved[*].won) + SUM(moved[*].lost)
      LET needed = translated + toVerify + e.counts.toTranslate
      UPDATE e WITH { rows: ZIP(moved[*].a, moved[*].row), counts: { translated, toVerify },
        completion: needed == 0 ? 0 : ROUND(translated / needed * 1000) / 10, updatedAt: DATE_ISO8601(DATE_NOW()) }
        IN editions OPTIONS { keepNull: false, mergeObjects: true }`);
}

const groups = <T>(list: readonly T[], by: (x: T) => string): Map<string, T[]> => {
  const out = new Map<string, T[]>();
  for (const x of list) out.set(by(x), [...(out.get(by(x)) ?? []), x]);
  return out;
};

/**
 * Work these sentences out again, all of one language, and all that depends on them. `imported`: an
 * import just wrote the lines of the files, and could not know what people changed in their sources.
 */
export async function settle(db: Database, query: Query, language: string, places: readonly Place[], { cascade = true, imported = false } = {}): Promise<void> {
  const keys = places.map(sentenceKey);
  // A vote moves standings, and those weigh on every other sentence of the language with votes.
  const docs = await query<SentenceDoc>(aql`
    LET asked = (FOR v IN sentenceVersions FILTER v._key IN ${keys} RETURN v)
    LET said = (FOR c IN contributions FILTER c.sentence IN ${keys}
      COLLECT s = c.sentence AGGREGATE people = COUNT_DISTINCT(c.did), votes = MAX(c.record.preferred != null) RETURN people > 1 OR votes)
    LET weighed = (true NOT IN said AND LENGTH(asked[* FILTER CURRENT.weighed]) == 0) ? [] : (FOR v IN sentenceVersions FILTER v.language == ${language} AND v.weighed == true AND v._key NOT IN ${keys} RETURN v)
    FOR v IN APPEND(asked, weighed) RETURN UNSET(v, "_id", "_rev")`);
  const infos = new Map<string, CorpusInfo>();
  for (const corpus of new Set(docs.map((d) => d.corpus))) {
    const info = await corpusInfo(query, corpus);
    if (info) infos.set(corpus, info);
  }
  const known = docs.filter((d) => infos.has(d.corpus));
  if (!known.length) return;
  const sentences = await gather(query, known, infos);
  const { outcomes, standings } = replay(sentences);

  const changed = new Map<string, { any: number[]; carried: number[] }>();
  for (const [i, d] of known.entries()) {
    const out = outcomes.get(d._key)!;
    // Only what this change touched: the others keep what they show, unless a standing moved it.
    const same = !keys.includes(d._key) &&
      JSON.stringify(d.versions.map((v) => [v.text, v.status, v.rating])) ===
      JSON.stringify(out.versions.map((v) => [v.text, v.status, Math.round(v.rating * 10) / 10]));
    if (same) continue;
    const moved = await apply(query, infos.get(d.corpus)!, d, sentences[i]!, out);
    const list = changed.get(d.corpus) ?? { any: [], carried: [] };
    changed.set(d.corpus, list);
    if (moved !== "same") list.any.push(d.address);
    if (moved === "changed" || (imported && out.current && !out.current.authors.includes(IMPORT))) list.carried.push(d.address);
  }
  if (sentences.some(isWeighed) || known.some((d) => d.weighed)) {
    const rows = [...standings].map(([did, rating]) => ({ _key: contributionKey(`${language}:${did}`), language, did, rating: Math.round(rating * 10) / 10 }));
    await query(aql`FOR s IN standings FILTER s.language == ${language} AND s._key NOT IN ${rows.map((r) => r._key)} REMOVE s IN standings`);
    await query(aql`FOR s IN ${rows} INSERT s INTO standings OPTIONS { overwriteMode: "replace" }`);
  }
  for (const [corpus, { any, carried }] of changed) {
    await recount(db, query, corpus, language, infos.get(corpus)!.sourceLanguage);
    if (!cascade) continue;
    if (carried.length) await carryOver(query, corpus, language, carried);
    if (!any.length) continue;
    // A translation's text does not change with its source's, so this goes one step and stops.
    const dependants = await query<Place>(aql`
      FOR v IN sentenceVersions
        FILTER v.corpus == ${corpus} AND v.language != ${language} AND v.address IN ${any}
        RETURN KEEP(v, "corpus", "language", "address")`);
    for (const [other, list] of groups(dependants, (p) => p.language)) await settle(db, query, other, list, { cascade: false });
  }
}

/** Start or keep the document of a sentence, then work it out again. Nothing to do in a language the corpus does not have. */
export async function settleOne(db: Database, query: Query, place: Place): Promise<void> {
  const [there] = await query<1>(aql`FOR e IN editions FILTER e._key == ${editionKey(place.corpus, place.language)} RETURN 1`);
  if (!there) return;
  await openSentence(query, place);
  await settle(db, query, place.language, [place]);
}

/** Add a ruling of the owner, or anything else kept with the sentence. */
export async function rule(db: Database, query: Query, place: Place, ruling: Ruling & { by: string }): Promise<void> {
  await openSentence(query, place);
  await query(aql`
    LET v = DOCUMENT("sentenceVersions", ${sentenceKey(place)})
    UPDATE v WITH { rulings: PUSH(v.rulings, ${ruling}) } IN sentenceVersions`);
  await settle(db, query, place.language, [place]);
}

/**
 * After an import, or when everything must be worked out again: what the files now hold for the
 * sentences people wrote on, then every one of them. `filed`: per language, the files' lines.
 */
export async function settleCorpus(db: Database, corpus: string, filed?: Map<string, Map<number, Omit<Filed, "at">>>): Promise<number> {
  const info = await corpusInfo(direct(db), corpus);
  if (!info) return 0;
  const languages = await direct(db)<string>(aql`
    FOR e IN editions FILTER e.corpus == ${corpus} AND (e.addedBy != null
      OR LENGTH(FOR v IN sentenceVersions FILTER v.corpus == ${corpus} AND v.language == e.language LIMIT 1 RETURN 1) > 0)
      SORT e.language != ${info.sourceLanguage}, e.language RETURN e.language`);
  let done = 0;
  for (const language of languages) {
    const lines = filed?.get(language);
    const addresses = await direct(db)<number>(aql`
      FOR v IN sentenceVersions FILTER v.corpus == ${corpus} AND v.language == ${language} SORT v.address RETURN v.address`);
    // A few at a time: records that arrive meanwhile wait for their turn.
    for (let i = 0; i < addresses.length; i += 100) {
      await change(db, async (query) => {
        const docs = await query<SentenceDoc>(aql`
          FOR v IN sentenceVersions
            FILTER v.corpus == ${corpus} AND v.language == ${language} AND v.address IN ${addresses.slice(i, i + 100)}
            RETURN v`);
        const at = Date.now();
        const renewed = docs.flatMap((d) => {
          const line = lines?.get(d.address);
          const last = d.filed.at(-1);
          if (!line) return [];
          if (last?.text !== line.text) return [{ _key: d._key, filed: [...d.filed, { ...line, at }] }];
          const same = last.state === line.state && JSON.stringify(last.base) === JSON.stringify(line.base);
          return same ? [] : [{ _key: d._key, filed: [...d.filed.slice(0, -1), { ...last, ...line }] }];
        });
        await query(aql`FOR r IN ${renewed} UPDATE r._key WITH { filed: r.filed } IN sentenceVersions`);
        await settle(db, query, language, docs, { imported: true });
      });
    }
    await change(db, (query) => recount(db, query, corpus, language, info.sourceLanguage));
    done += addresses.length;
  }
  return done;
}
