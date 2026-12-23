// `eu.leksis.segment`, `eu.leksis.vote` and `eu.leksis.comment` records, from the firehose or read again from a PDS.
//
// The copy kept is one document per record, by address: hearing the same event twice changes nothing.
// Each carries the moment the network announced it, and an older event never undoes a newer one, so
// the order of arrival does not matter, deletions included.

import { aql, type Database } from "arangojs";
import {
  isContributionLanguage,
  LEKSIS_COMMENT_COLLECTION,
  LEKSIS_SEGMENT_COLLECTION,
  LEKSIS_VOTE_COLLECTION,
  neededIn,
  parseSegmentRecord,
  parseVoteRecord,
  type ContributionDoc,
  type ContributionRefusal,
} from "@leksis/types";
import { editionKey } from "../corpus/keys";
import { ingestComment } from "./comments";
import { change, contributionKey, corpusInfo, corpusSentences, isClosed, openEdition, sentenceKey, settleOne, type Place, type Query } from "./settle";

export const CONTRIBUTION_COLLECTIONS: readonly string[] = [LEKSIS_SEGMENT_COLLECTION, LEKSIS_VOTE_COLLECTION, LEKSIS_COMMENT_COLLECTION];

export interface ContributionEvent {
  did: string;
  uri: string;
  cid: string;
  /** Milliseconds. */
  at: number;
  /** Absent: the record was deleted. */
  record?: unknown;
}

const placeOf = (sentence: string): Place => {
  const [corpus, language, address] = sentence.split(".") as [string, string, string];
  return { corpus, language, address: Number(address) };
};

/** Whether a corpus has this sentence for this language, and may be given the language. */
async function refusalOf(db: Database, query: Query, p: Place, e: ContributionEvent): Promise<ContributionRefusal | null> {
  const info = await corpusInfo(query, p.corpus);
  if (!info) return "unknown-sentence";
  const sentence = (await corpusSentences(db, query, p.corpus, info.sourceLanguage)).find((s) => s.address === p.address);
  if (!sentence || !neededIn(p.language, sentence.tags ?? undefined)) return "unknown-sentence";
  if (!isClosed(info, e.at) || info.owner === e.did) return null;
  // Elsewhere the record is kept, and refused with its sentence.
  const [there] = await query<1>(aql`FOR x IN editions FILTER x._key == ${editionKey(p.corpus, p.language)} RETURN 1`);
  return there ? null : "closed";
}

/**
 * Take one event into account. Returns why it has no effect at all, null when it is kept. A record
 * kept may still be refused when its sentence is worked out (`sentenceVersions.refused`).
 */
export async function ingestContribution(db: Database, e: ContributionEvent): Promise<ContributionRefusal | null> {
  if (e.uri.split("/")[3] === LEKSIS_COMMENT_COLLECTION) return ingestComment(db, e);
  const _key = contributionKey(e.uri);
  const record = e.record === undefined ? null : (parseSegmentRecord(e.record) ?? parseVoteRecord(e.record));
  const place = record && { corpus: record.renders.corpus, language: record.language, address: record.renders.address };
  const wellFormed = !!record && e.uri.split("/")[3] === record.$type && isContributionLanguage(record.language);

  return change(db, async (query): Promise<ContributionRefusal | null> => {
    const [old] = await query<ContributionDoc>(aql`FOR c IN contributions FILTER c._key == ${_key} RETURN c`);
    if (old && (old.at > e.at || (!old.removed && old.cid === e.cid && e.record !== undefined))) return null;
    const refusal = e.record === undefined ? null : !wellFormed ? "invalid" : await refusalOf(db, query, place!, e);
    // A record refused withdraws what it said before, as a deletion does, and is remembered as one.
    const doc: ContributionDoc = refusal || !record || !place
      ? { _key, uri: e.uri, did: e.did, at: e.at, removed: true, ...(refusal && { refused: refusal }) }
      : { _key, uri: e.uri, did: e.did, at: e.at, cid: e.cid, sentence: sentenceKey(place), language: place.language, record };
    await query(aql`INSERT ${doc} INTO contributions OPTIONS { overwriteMode: "replace" }`);
    if (doc.sentence && place) {
      const info = (await corpusInfo(query, place.corpus))!;
      await openEdition(query, place.corpus, place.language, e.did, await corpusSentences(db, query, place.corpus, info.sourceLanguage));
      await settleOne(db, query, place);
    }
    if (old?.sentence && old.sentence !== doc.sentence) await settleOne(db, query, placeOf(old.sentence));
    return refusal;
  });
}

/** The same, waiting for the database when it cannot be reached: what somebody wrote must not be lost. */
export async function ingestContributionEvent(db: Database, e: ContributionEvent): Promise<void> {
  for (const wait of [500, 2_000, 5_000, 15_000, 30_000, null]) {
    try {
      const refusal = await ingestContribution(db, e);
      console.log(`firehose: ${e.record === undefined ? "withdrew" : refusal ? `refused (${refusal})` : "indexed"} ${e.uri}`);
      return;
    } catch (err) {
      // An error of the database itself carries a number: asking again would give the same answer.
      const num = (err as { errorNum?: number }).errorNum;
      if (wait === null || (num !== undefined && num !== 1200 && num !== 18)) throw err;
      console.warn(`firehose: ${e.uri} not written, trying again in ${wait} ms`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
