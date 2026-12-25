// The sentences the owner of a corpus adds in the app (ADR-0038). Stored like those of the files, at addresses no
// file may use, so that an import leaves them alone (`ADDED_AFTER`).

import { aql, type Database } from "arangojs";
import {
  ADDED_AFTER,
  cleanSegmentText,
  INTERFACE_CORPUS,
  isContributionLanguage,
  normalizeLanguageTag,
  PAGE_MAX_LENGTH,
  segmentTextProblem,
  type AddedSentence,
  type AddedSentencesResponse,
  type AddSentenceRequest,
  type CorpusLine,
  type OwnCorpus,
} from "@leksis/types";
import { change, corpusSentences, direct, openEdition, recount, type CorpusInfo, type Query } from "../contributions/settle";
import type { LoadedCorpus } from "./format";
import { keyIndex, planLanguage } from "./import";

export class AddedError extends Error {
  constructor(public status: 400 | 403 | 404 | 409, message: string) {
    super(message);
  }
}
/** Languages a sentence may be given in at once. */
const MAX_TRANSLATIONS = 20;
const LISTED = 50;

/** The corpora an account may add to: not those the lessons of a course write, nor the app's own texts, which are its code. */
export async function ownCorpora(db: Database, did: string): Promise<OwnCorpus[]> {
  return direct(db)<OwnCorpus>(aql`
    FOR p IN plugins FILTER p.ownerDID == ${did}
      FOR c IN corpora
        FILTER c.plugin == p._key AND c.fromLessons != true AND c._key != ${INTERFACE_CORPUS}
        SORT c.title, c._key
        RETURN { key: c._key, title: c.title, sourceLanguage: c.sourceLanguage, languages: c.languages }`);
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
    const context = { ownerDID: did, certified: true, now: new Date().toISOString() };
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

/** Take one out. As with an import that no longer holds it, its texts are kept and no longer shown. */
export async function removeSentence(db: Database, did: string, info: CorpusInfo, address: number): Promise<void> {
  const { key, sourceLanguage } = info;
  await open(db, did, key);
  await change(db, async (query) => {
    const [found] = await query<{ there: boolean; written: boolean; languages: string[] }>(aql`
      LET tags = DOCUMENT("corpora", ${key}).languages
      RETURN {
        there: DOCUMENT("editions", CONCAT(${key}, ":", ${sourceLanguage})).rows[${String(address)}] != null,
        written: LENGTH(FOR l IN tags FOR v IN sentenceVersions FILTER v.corpus == ${key} AND v.language == l AND v.address == ${address} LIMIT 1 RETURN 1) > 0,
        languages: (FOR l IN tags FILTER DOCUMENT("editions", CONCAT(${key}, ":", l)).rows[${String(address)}] != null RETURN l) }`);
    if (address <= ADDED_AFTER || !found!.there) throw new AddedError(404, "no such sentence was added here");
    if (found!.written) throw new AddedError(409, "somebody has written or voted on this sentence");
    await query(aql`
      FOR l IN ${found!.languages}
        FOR s IN segments
          FILTER s.origin.corpus == ${key} AND s.language == l AND s.origin.address == ${address} AND s.current == true
          UPDATE s WITH { current: false } IN segments`);
    await query(aql`
      FOR l IN ${found!.languages}
        FOR s IN segments
          FILTER s.origin.corpus == ${key} AND s.language == l AND s.origin.address == ${address}
          FOR v, e IN 1..1 INBOUND s translations
            FILTER e.current == true
            UPDATE e WITH { current: false } IN translations`);
    await query(aql`
      FOR l IN ${found!.languages}
        LET e = DOCUMENT("editions", CONCAT(${key}, ":", l))
        UPDATE e WITH { rows: UNSET(e.rows, ${String(address)}) } IN editions OPTIONS { mergeObjects: false }`);
    for (const language of found!.languages) await recount(db, query, key, language, sourceLanguage);
    await count(query, key, found!.languages, -1);
  });
}

export async function addedSentences(db: Database, did: string, corpus: string): Promise<AddedSentencesResponse> {
  const own = await open(db, did, corpus);
  const [found] = await direct(db)<{ total: number; sentences: AddedSentence[] }>(aql`
    LET listed = (FOR s IN segments
      FILTER s.origin.corpus == ${corpus} AND s.language == ${own.sourceLanguage} AND s.origin.address > ${ADDED_AFTER} AND s.current == true
      SORT s.origin.address DESC RETURN { address: s.origin.address, text: s.text, page: s.origin.label })
    RETURN { total: LENGTH(listed), sentences: (FOR a IN SLICE(listed, 0, ${LISTED})
      LET others = (FOR l IN ${own.languages} FILTER l != ${own.sourceLanguage}
        FOR s IN segments FILTER s.origin.corpus == ${corpus} AND s.language == l AND s.origin.address == a.address AND s.current == true
        RETURN [l, s.text])
      LET written = LENGTH(FOR l IN ${own.languages}
        FOR v IN sentenceVersions FILTER v.corpus == ${corpus} AND v.language == l AND v.address == a.address LIMIT 1 RETURN 1)
      RETURN MERGE(a, { translations: ZIP(others[*][0], others[*][1]), removable: written == 0 })) }`);
  return { corpus: own, ...found! };
}
