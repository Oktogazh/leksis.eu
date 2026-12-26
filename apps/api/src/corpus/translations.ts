// Translations of a corpus that is there, brought in by its owner from files, one for each language (ADR-0046). The lines are those
// of the corpus format and are written as an import writes them, with two differences: the sentences a file does not name keep the
// translation they have, and those added in the app may be translated too.

import { aql, type Database } from "arangojs";
import {
  isContributionLanguage,
  neededIn,
  normalizeLanguageTag,
  type CorpusLine,
  type EditionRow,
  type ImportedLanguage,
  type ImportTranslationsRequest,
  type ImportTranslationsResponse,
} from "@leksis/types";
import { carryOver, change, corpusSentences, direct, openEdition, recount, settleCorpus, settleOne, type CorpusInfo, type Query } from "../contributions/settle";
import { AddedError, ownCorpora } from "./added";
import { lineErrors, parseJsonl, type LoadedCorpus } from "./format";
import { filedLines, keyIndex, planLanguage, syncDifficulties } from "./import";
import { editionKey } from "./keys";

/** Problems told at once. */
const TOLD = 30;

interface Read {
  /** The lines of the files, and those of the languages they were made from. */
  corpus: LoadedCorpus;
  /** The languages of the files. */
  given: string[];
  errors: string[];
}

/** The files, checked against the corpus. */
async function read(db: Database, query: Query, info: CorpusInfo, files: Map<string, string>): Promise<Read> {
  const { key, sourceLanguage } = info;
  const errors: string[] = [];
  const lines = new Map<string, CorpusLine[]>();
  const sentences = await corpusSentences(db, query, key, sourceLanguage);
  const known = new Set(sentences.map((s) => s.address));
  const out = new Set(info.removed);
  const last = Math.max(0, ...known, ...out);
  for (const [name, content] of files) {
    const tag = /^(.+)\.jsonl$/i.exec(name)?.[1] ?? "";
    const language = normalizeLanguageTag(tag);
    if (!isContributionLanguage(language)) errors.push(`${name}: name the file after its language, as in br.jsonl`);
    else if (language === sourceLanguage) errors.push(`${name}: the sentences themselves are in this language: edit them in the app, or add the whole plugin again`);
    else if (lines.has(language)) errors.push(`${name}: two files for the same language`);
    else {
      const parsed = parseJsonl(content.replace(/^\uFEFF/, ""), name);
      errors.push(...parsed.errors);
      const seen = new Set<number>();
      const good: CorpusLine[] = [];
      for (const l of parsed.lines) {
        const at = `${name}: address ${String(l?.address)}`;
        const wrong = lineErrors(l, last);
        if (wrong.length) errors.push(...wrong.map((e) => `${at}: ${e}`));
        else if (seen.has(l.address)) errors.push(`${at}: repeated`);
        else if (out.has(l.address)) continue;
        else if (!known.has(l.address)) errors.push(`${at}: the corpus has no such sentence`);
        else good.push({ ...l, from: l.from ?? sourceLanguage });
        seen.add(l?.address);
      }
      if (!parsed.lines.length && !parsed.errors.length) errors.push(`${name}: this file is empty`);
      lines.set(language, good);
    }
  }
  const given = [...lines.keys()].sort();
  lines.set(sourceLanguage, sentences.map((s) => ({ address: s.address, text: s.text, ...(s.tags && { tags: s.tags }) })));
  for (const other of new Set(given.flatMap((l) => lines.get(l)!.map((x) => x.from!)))) {
    if (lines.has(other)) continue;
    lines.set(other, await query<CorpusLine>(aql`
      LET rows = DOCUMENT("editions", ${editionKey(key, other)}).rows || {}
      FOR a IN ATTRIBUTES(rows) RETURN { address: TO_NUMBER(a), text: DOCUMENT("segments", rows[a].segment).text }`));
  }
  const has = new Map([...lines].map(([l, list]) => [l, new Set(list.map((x) => x.address))]));
  for (const language of given) {
    for (const l of lines.get(language)!) {
      if (l.from === language) errors.push(`${language}.jsonl: address ${l.address}: "from" is its own language`);
      else if (!has.get(l.from!)!.has(l.address)) errors.push(`${language}.jsonl: address ${l.address}: "from" ${l.from} has no text there`);
    }
  }
  return { corpus: { manifest: { id: key, version: info.version, sourceLanguage }, lines } as unknown as LoadedCorpus, given, errors };
}

interface Now {
  there: boolean;
  /** Address → the text shown. */
  texts: Map<number, string>;
  /** Addresses people wrote or voted on. */
  people: Set<number>;
}
async function now(query: Query, corpus: string, language: string): Promise<Now> {
  const [found] = await query<{ there: boolean; texts: [number, string][]; people: number[] }>(aql`
    LET e = DOCUMENT("editions", ${editionKey(corpus, language)})
    LET rows = e.rows || {}
    RETURN {
      there: e != null,
      texts: (FOR a IN ATTRIBUTES(rows) RETURN [TO_NUMBER(a), DOCUMENT("segments", rows[a].segment).text]),
      people: (FOR v IN sentenceVersions FILTER v.corpus == ${corpus} AND v.language == ${language} RETURN v.address)
    }`);
  return { there: found!.there, texts: new Map(found!.texts), people: new Set(found!.people) };
}

function compare(language: string, lines: readonly CorpusLine[], sentences: readonly CorpusLine[], { there, texts, people }: Now): ImportedLanguage {
  const named = new Set(lines.map((l) => l.address));
  const old = lines.filter((l) => texts.has(l.address));
  const same = old.filter((l) => texts.get(l.address) === l.text).length;
  return {
    language, new: !there, added: lines.length - old.length, changed: old.length - same, same,
    contributed: lines.filter((l) => people.has(l.address)).length,
    missing: sentences.filter((s) => neededIn(language, s.tags) && !named.has(s.address) && !texts.has(s.address)).length,
  };
}

/** One language, in a change of its own. What people wrote on is left as it is: `settleCorpus` works it out again after. */
async function write(db: Database, info: CorpusInfo, did: string, corpus: LoadedCorpus, language: string): Promise<void> {
  const { key, sourceLanguage } = info;
  const plan = planLanguage(corpus, language, keyIndex(corpus), { ownerDID: did, certified: true, now: new Date().toISOString() });
  await change(db, async (query) => {
    await openEdition(query, key, language, did, await corpusSentences(db, query, key, sourceLanguage));
    const { texts, people } = await now(query, key, language);
    const free = plan.segments.filter((s) => !people.has(s.origin.address));
    const addresses = free.map((s) => s.origin.address);
    await query(aql`FOR s IN ${plan.segments} INSERT s INTO segments OPTIONS { overwriteMode: "ignore" }`);
    await query(aql`
      LET keys = ${free.map((s) => s._key)}
      FOR s IN segments
        FILTER s.origin.corpus == ${key} AND s.language == ${language} AND s.origin.address IN ${addresses}
        LET want = s._key IN keys
        FILTER s.current != want
        UPDATE s WITH { current: want } IN segments`);
    const rows: Record<string, EditionRow> = Object.fromEntries(addresses.map((a) => [String(a), plan.edition.rows[String(a)]!]));
    await query(aql`
      LET e = DOCUMENT("editions", ${plan.edition._key})
      UPDATE e WITH { rows: MERGE(e.rows, ${rows}) } IN editions OPTIONS { mergeObjects: false }`);
    await query(aql`
      FOR e IN ${plan.edges} UPSERT { _key: e._key } INSERT e
        UPDATE (OLD.outdated == true OR OLD.carried == true ? { current: true, outdated: false, preference: 1, carried: false } : { current: true }) IN translations`);
    await query(aql`
      FOR s IN segments
        FILTER s.origin.corpus == ${key} AND s.language == ${language} AND s.origin.address IN ${addresses}
        FOR v, e IN 1..1 ANY s translations
          LET live = s.current == true AND v.current == true
          FILTER e.current != live
          UPDATE e WITH { current: live } IN translations`);
    await recount(db, query, key, language, sourceLanguage);
    // What was translated from a text this file changed.
    const moved = free.filter((s) => texts.has(s.origin.address) && texts.get(s.origin.address) !== s.text).map((s) => s.origin.address);
    if (moved.length) await carryOver(query, key, language, moved);
    // Votes that waited for the language, or for the sentence to have a text.
    const waiting = await query<number>(aql`
      FOR a IN ${addresses}
        FILTER LENGTH(FOR c IN contributions FILTER c.sentence == CONCAT(${key}, ".", ${language}, ".", a) LIMIT 1 RETURN 1) > 0
        RETURN a`);
    for (const address of waiting) await settleOne(db, query, { corpus: key, language, address });
  });
  await syncDifficulties(db, plan.segments);
}

export async function bringTranslations(db: Database, did: string, info: CorpusInfo, body: Partial<ImportTranslationsRequest>): Promise<ImportTranslationsResponse> {
  const { files, check } = body;
  if (typeof files !== "object" || files === null || Array.isArray(files) || !Object.values(files).every((f) => typeof f === "string")) throw new AddedError(400, "invalid files");
  if (!Object.keys(files).length) throw new AddedError(400, "send one file at least");
  if (!(await ownCorpora(db, did)).some((c) => c.key === info.key)) throw new AddedError(403, "sentences cannot be added to this corpus");
  const query = direct(db);
  const { corpus, given, errors } = await read(db, query, info, new Map(Object.entries(files)));
  const sentences = corpus.lines.get(info.sourceLanguage)!;
  const languages: ImportedLanguage[] = [];
  for (const l of given) languages.push(compare(l, corpus.lines.get(l)!, sentences, await now(query, info.key, l)));
  if (errors.length || check !== false) return { errors: errors.slice(0, TOLD), languages, written: false };
  // A language made from another one of the files comes after it: its links need the texts of both.
  const left = new Set(given);
  while (left.size) {
    const next = [...left].find((l) => !corpus.lines.get(l)!.some((x) => x.from !== l && left.has(x.from!))) ?? [...left][0]!;
    left.delete(next);
    await write(db, info, did, corpus, next);
  }
  const filed = filedLines(corpus);
  await settleCorpus(db, info.key, new Map(given.map((l) => [l, filed.get(l)!])));
  return { errors: [], languages, written: true };
}
