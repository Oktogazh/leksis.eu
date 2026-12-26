// The sentences of a corpus, for its owner, who adds some in the app (ADR-0038) and takes some out (ADR-0041). Those added are
// stored like those of the files, at addresses no file may use, so that an import leaves them alone (`ADDED_AFTER`). Those taken
// out are remembered with the corpus (`removed`), so that an import does not bring them back.

import { aql, type Database } from "arangojs";
import {
  ADDED_AFTER,
  cleanSegmentText,
  INTERFACE_CORPUS,
  LEKSIS_SEGMENT_COLLECTION,
  isContributionLanguage,
  normalizeLanguageTag,
  PAGE_MAX_LENGTH,
  segmentTextProblem,
  EDIT_LIMIT,
  type AddSentenceRequest,
  type CorpusLine,
  type EditionRow,
  type EditSentence,
  type EditSentencesResponse,
  type EditView,
  type OwnCorpus,
  type SentencePeople,
} from "@leksis/types";
import { change, corpusSentences, direct, openEdition, recount, settleOne, type CorpusInfo, type Query } from "../contributions/settle";
import type { LoadedCorpus } from "./format";
import { keyIndex, planLanguage } from "./import";

export class AddedError extends Error {
  constructor(public status: 400 | 403 | 404 | 409, message: string) {
    super(message);
  }
}
/** Languages a sentence may be given in at once. */
const MAX_TRANSLATIONS = 20;

/** The corpora an account may edit, its own and those of the plugins it helps to maintain: not those the lessons of a course write, nor the app's own texts, which are its code. */
export async function ownCorpora(db: Database, did: string): Promise<OwnCorpus[]> {
  return direct(db)<OwnCorpus>(aql`
    FOR p IN plugins FILTER p.ownerDID == ${did} OR ${did} IN p.maintainers
      FOR c IN corpora
        FILTER c.plugin == p._key AND c.fromLessons != true AND c._key != ${INTERFACE_CORPUS}
        SORT c.title, c._key
        RETURN { key: c._key, title: c.title, sourceLanguage: c.sourceLanguage, languages: c.languages, owner: p.ownerDID == ${did} }`);
}

async function open(db: Database, did: string, corpus: string): Promise<OwnCorpus> {
  const found = (await ownCorpora(db, did)).find((c) => c.key === corpus);
  if (!found) throw new AddedError(403, "sentences cannot be added to this corpus");
  return found;
}

const text = (value: unknown, what: string): string => {
  const clean = typeof value === "string" ? cleanSegmentText(value) : "";
  const problem = segmentTextProblem(clean);
  if (problem) throw new AddedError(400, `${what}: ${problem}`);
  return clean;
};

/** What was asked, checked. */
function parse(b: Partial<AddSentenceRequest>, source: string): { text: string; page: string | null; translations: Map<string, string> } {
  const translations = new Map<string, string>();
  const given = b.translations ?? {};
  if (typeof given !== "object" || Array.isArray(given) || Object.keys(given).length > MAX_TRANSLATIONS) throw new AddedError(400, "invalid translations");
  for (const [tag, value] of Object.entries(given)) {
    const language = normalizeLanguageTag(tag);
    if (!isContributionLanguage(language) || language === source || translations.has(language)) throw new AddedError(400, `invalid language: ${tag}`);
    translations.set(language, text(value, language));
  }
  const page = b.page === undefined ? "" : typeof b.page === "string" ? cleanSegmentText(b.page) : null;
  if (page === null || page.length > PAGE_MAX_LENGTH || (page !== "" && segmentTextProblem(page))) throw new AddedError(400, "invalid page");
  return { text: text(b.text, "text"), page: page || null, translations };
}

/** The languages that did not get this sentence, or lose it, need one more or one less. */
const count = (query: Query, corpus: string, but: string[], by: 1 | -1) => query(aql`
  FOR e IN editions
    FILTER e.corpus == ${corpus} AND e.language NOT IN ${but}
    LET toTranslate = MAX([0, e.counts.toTranslate + ${by}])
    LET needed = e.counts.translated + e.counts.toVerify + toTranslate
    UPDATE e WITH { counts: { toTranslate }, completion: needed == 0 ? 0 : ROUND(e.counts.translated / needed * 1000) / 10 } IN editions OPTIONS { mergeObjects: true }`);

export async function addSentence(db: Database, did: string, info: CorpusInfo, body: Partial<AddSentenceRequest>): Promise<number> {
  const { key, sourceLanguage } = info;
  await open(db, did, key);
  const asked = parse(body, sourceLanguage);
  return change(db, async (query) => {
    const before = await corpusSentences(db, query, key, sourceLanguage);
    if (before.some((s) => s.text === asked.text)) throw new AddedError(409, "this corpus has this sentence already");
    // Also after those taken out: an address is never given to another sentence.
    const [last] = await query<number>(aql`
      RETURN MAX(FOR s IN segments
        FILTER s.origin.corpus == ${key} AND s.language == ${sourceLanguage} AND s.origin.address > ${ADDED_AFTER} RETURN s.origin.address)`);
    const address = (last ?? ADDED_AFTER) + 1;
    const line = (value: string, from?: string): CorpusLine => ({ address, text: value, ...(from && { from }), ...(asked.page && { label: asked.page }) });
    const corpus = {
      manifest: { id: key, version: info.version, sourceLanguage },
      lines: new Map([[sourceLanguage, [line(asked.text)]], ...[...asked.translations].map(([l, value]) => [l, [line(value, sourceLanguage)]] as const)]),
    } as unknown as LoadedCorpus;
    const context = { ownerDID: did, now: new Date().toISOString() };
    const index = keyIndex(corpus);
    const languages = [...corpus.lines.keys()];
    for (const language of languages) {
      if (language !== sourceLanguage) await openEdition(query, key, language, did, before);
      const { segments, edges, edition } = planLanguage(corpus, language, index, context);
      await query(aql`FOR s IN ${segments} INSERT s INTO segments`);
      await query(aql`FOR e IN ${edges} INSERT e INTO translations`);
      await query(aql`UPDATE ${edition._key} WITH { rows: ${edition.rows} } IN editions OPTIONS { mergeObjects: true }`);
    }
    for (const language of languages) await recount(db, query, key, language, sourceLanguage);
    await count(query, key, languages, 1);
    return address;
  });
}

/** The segments of these languages at an address, and the links between them, follow the lines shown: `shown`, or none. */
async function showOnly(query: Query, corpus: string, address: number, languages: string[], shown: string[]): Promise<void> {
  await query(aql`
    FOR l IN ${languages}
      FOR s IN segments
        FILTER s.origin.corpus == ${corpus} AND s.language == l AND s.origin.address == ${address}
        LET want = s._key IN ${shown}
        FILTER s.current != want
        UPDATE s WITH { current: want } IN segments`);
  await query(aql`
    FOR l IN ${languages}
      FOR s IN segments
        FILTER s.origin.corpus == ${corpus} AND s.language == l AND s.origin.address == ${address}
        FOR v, e IN 1..1 INBOUND s translations
          LET live = s.current == true AND v.current == true
          FILTER e.current != live
          UPDATE e WITH { current: live } IN translations`);
}

/**
 * Take a sentence out, in every language. Its texts are kept and no longer shown, as with an import that no longer holds it. What
 * people wrote and their votes stay as they are, and count again if it is put back.
 */
export async function removeSentence(db: Database, did: string, info: CorpusInfo, address: number): Promise<void> {
  const { key, sourceLanguage } = info;
  await open(db, did, key);
  await change(db, async (query) => {
    const found = await query<{ language: string; row: EditionRow }>(aql`
      FOR e IN editions FILTER e.corpus == ${key} AND e.rows[${String(address)}] != null RETURN { language: e.language, row: e.rows[${String(address)}] }`);
    if (!found.some((f) => f.language === sourceLanguage)) throw new AddedError(404, "this corpus has no such sentence");
    const languages = found.map((f) => f.language);
    const removed = { [String(address)]: { at: new Date().toISOString(), rows: Object.fromEntries(found.map((f) => [f.language, f.row])) } };
    await query(aql`UPDATE ${key} WITH { removed: ${removed} } IN corpora OPTIONS { mergeObjects: true }`);
    await showOnly(query, key, address, languages, []);
    await query(aql`
      FOR l IN ${languages}
        LET e = DOCUMENT("editions", CONCAT(${key}, ":", l))
        UPDATE e WITH { rows: UNSET(e.rows, ${String(address)}) } IN editions OPTIONS { mergeObjects: false }`);
    for (const language of languages) await recount(db, query, key, language, sourceLanguage);
    await count(query, key, languages, -1);
  });
}

/** Put one back as it was, then work out again what people said about it, meanwhile too. */
export async function putSentenceBack(db: Database, did: string, info: CorpusInfo, address: number): Promise<void> {
  const { key, sourceLanguage } = info;
  await open(db, did, key);
  await change(db, async (query) => {
    const [rows] = await query<Record<string, EditionRow> | null>(aql`RETURN DOCUMENT("corpora", ${key}).removed[${String(address)}].rows`);
    if (!rows) throw new AddedError(404, "this sentence was not taken out");
    const languages = Object.keys(rows);
    await query(aql`
      LET c = DOCUMENT("corpora", ${key})
      UPDATE c WITH { removed: UNSET(c.removed, ${String(address)}) } IN corpora OPTIONS { mergeObjects: false }`);
    await query(aql`
      FOR l IN ${languages}
        UPDATE CONCAT(${key}, ":", l) WITH { rows: { [${String(address)}]: ${rows}[l] } } IN editions OPTIONS { mergeObjects: true }`);
    await showOnly(query, key, address, languages, Object.values(rows).flatMap((r) => (r.rejected ? [] : [r.segment])));
    for (const language of languages) await recount(db, query, key, language, sourceLanguage);
    await count(query, key, languages, 1);
    const said = await query<string>(aql`
      FOR e IN editions
        FILTER e.corpus == ${key}
        LET sentence = CONCAT(${key}, ".", e.language, ".", ${address})
        FILTER DOCUMENT("sentenceVersions", sentence) != null OR LENGTH(FOR c IN contributions FILTER c.sentence == sentence LIMIT 1 RETURN 1) > 0
        SORT e.language != ${sourceLanguage}, e.language RETURN e.language`);
    for (const language of said) await settleOne(db, query, { corpus: key, language, address });
  });
}

/** For searching: without accents, capitals or the shape of an apostrophe. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[’ʼ]/g, "'");

/** What people did with these sentences of a corpus, or with all of them (null): address → by language. */
async function peopleOn(db: Database, corpus: string, addresses: number[] | null): Promise<Map<number, SentencePeople[]>> {
  if (addresses && !addresses.length) return new Map();
  const languages = await direct(db)<string>(aql`FOR e IN editions FILTER e.corpus == ${corpus} RETURN e.language`);
  const sentences = addresses
    ? aql`(FOR l IN ${languages} FOR a IN ${addresses} RETURN CONCAT(${corpus}, ".", l, ".", a))`
    : aql`UNION_DISTINCT(
        (FOR l IN ${languages} FOR v IN sentenceVersions FILTER v.corpus == ${corpus} AND v.language == l RETURN v._key),
        (FOR c IN comments FILTER c.corpus == ${corpus} AND c.removed != true RETURN c.sentence))`;
  const found = await direct(db)<SentencePeople & { address: number }>(aql`
    LET sentences = ${sentences}
    FOR key IN sentences
      LET refused = DOCUMENT("sentenceVersions", key).refused || {}
      LET records = (FOR c IN contributions
        FILTER c.sentence == key AND c.removed != true AND !HAS(refused, c._key)
        RETURN c.record["$type"] == ${LEKSIS_SEGMENT_COLLECTION} ? "written" : c.record.vote == "against" ? "against" : "for")
      LET comments = LENGTH(FOR c IN comments FILTER c.sentence == key AND c.removed != true RETURN 1)
      FILTER LENGTH(records) + comments > 0
      LET place = SPLIT(key, ".")
      RETURN { address: TO_NUMBER(place[2]), language: place[1], comments,
        written: LENGTH(records[* FILTER CURRENT == "written" RETURN 1]),
        "for": LENGTH(records[* FILTER CURRENT == "for" RETURN 1]), against: LENGTH(records[* FILTER CURRENT == "against" RETURN 1]) }`);
  const sum = (p: SentencePeople) => p.written + p.for + p.against + p.comments;
  const out = new Map<number, SentencePeople[]>();
  for (const { address, ...p } of found.sort((a, b) => sum(b) - sum(a) || (a.language < b.language ? -1 : 1))) out.set(address, [...(out.get(address) ?? []), p]);
  return out;
}

export async function editSentences(
  db: Database, did: string, corpus: string, { view, search, after, help }: { view: EditView; search: string; after: number; help: string[] },
): Promise<EditSentencesResponse> {
  const own = await open(db, did, corpus);
  const query = direct(db);
  const found: { address: number; text: string; page: string | null }[] = view === "removed"
    ? await query(aql`
        LET removed = DOCUMENT("corpora", ${corpus}).removed || {}
        FOR a IN ATTRIBUTES(removed)
          LET s = DOCUMENT("segments", removed[a].rows[${own.sourceLanguage}].segment)
          SORT removed[a].at DESC, TO_NUMBER(a)
          RETURN { address: TO_NUMBER(a), text: s.text, page: s.origin.label }`)
    : (await corpusSentences(db, query, corpus, own.sourceLanguage)).map((s) => ({ address: s.address, text: s.text, page: s.label }));
  const people = await peopleOn(db, corpus, view === "contributed" ? null : []);
  const list = view === "added" ? found.filter((s) => s.address > ADDED_AFTER).reverse() : view === "contributed" ? found.filter((s) => people.has(s.address)) : found;

  const others = own.languages.filter((l) => l !== own.sourceLanguage);
  const asked = help.filter((l) => others.includes(l));
  const languages = asked.length ? asked : others.slice(0, 1);
  const texts = async (addresses: number[]): Promise<Map<number, Record<string, string>>> => {
    const rows = await query<[number, string, string]>(aql`
      FOR l IN ${languages}
        LET rows = ${view} == "removed" ? null : DOCUMENT("editions", CONCAT(${corpus}, ":", l)).rows
        LET removed = ${view} == "removed" ? DOCUMENT("corpora", ${corpus}).removed : null
        FOR a IN ${addresses}
          LET row = rows == null ? removed[TO_STRING(a)].rows[l] : rows[TO_STRING(a)]
          FILTER row != null
          RETURN [a, l, DOCUMENT("segments", row.segment).text]`);
    const out = new Map<number, Record<string, string>>();
    for (const [a, l, text] of rows) out.set(a, { ...out.get(a), [l]: text });
    return out;
  };

  const wanted = fold(cleanSegmentText(search));
  let kept = list;
  if (wanted) {
    const translated = await texts(list.map((s) => s.address));
    kept = list.filter((s) => [s.text, s.page ?? "", ...Object.values(translated.get(s.address) ?? {})].some((x) => fold(x).includes(wanted)));
  }
  const page = kept.slice(after, after + EDIT_LIMIT);
  const addresses = page.map((s) => s.address);
  const [translated, said] = await Promise.all([texts(addresses), view === "contributed" ? people : peopleOn(db, corpus, addresses)]);
  return {
    corpus: own, total: kept.length,
    sentences: page.map((s): EditSentence => ({ ...s, translations: translated.get(s.address) ?? {}, people: said.get(s.address) ?? [] })),
  };
}
