// `eu.leksis.segment`, `eu.leksis.vote` and `eu.leksis.comment` records, from the firehose or read again from a PDS.
//
// The copy kept is one document per record, by address: hearing the same event twice changes nothing.
// Each carries the moment the network announced it, and an older event never undoes a newer one, so
// the order of arrival does not matter, deletions included. It also carries the level its author had
// when it was received, which is never read again: a vote keeps its weight (ADR-0027 §3).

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
import { change, contributionKey, corpusInfo, corpusSentences, isClosed, levelOf, openEdition, sentenceKey, settleOne, type Place, type Query } from "./settle";
import { errorLine } from "../log";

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

/** Records one account may keep on one sentence in one language, votes included. */
export const RECORDS_PER_SENTENCE = 50;
/** Records one account may write around the same moment: far above what a person types, or sends after a day offline. */
const RECORDS_PER_WINDOW = 1_000;
const WINDOW_MS = 10 * 60_000;
/** Languages one account's sentences may add to corpora within a day. */
export const LANGUAGES_PER_DAY = 20;
const DAY_MS = 24 * 3_600_000;

const placeOf = (sentence: string): Place => {
  const [corpus, language, address] = sentence.split(".") as [string, string, string];
  return { corpus, language, address: Number(address) };
};

/** Whether a corpus has this sentence for this language, and may be given the language. */
async function refusalOf(db: Database, query: Query, p: Place, e: ContributionEvent, adds: boolean, known: boolean): Promise<ContributionRefusal | null> {
  const info = await corpusInfo(query, p.corpus);
  if (!info) return "unknown-sentence";
  if (info.private && info.owner !== e.did) return "closed";
  const sentence = (await corpusSentences(db, query, p.corpus, info.sourceLanguage)).find((s) => s.address === p.address);
  if (!sentence || !neededIn(p.language, sentence.tags ?? undefined)) return "unknown-sentence";
  // Where the language is there, the record is kept, and refused with its sentence.
  const [there] = await query<1>(aql`FOR x IN editions FILTER x._key == ${editionKey(p.corpus, p.language)} RETURN 1`);
  if (!there && isClosed(info, e.at) && info.owner !== e.did) return "closed";
  if (known) return null;
  // On both sides of the moment: reading an account again gives its latest records first.
  const iso = (at: number) => new Date(at).toISOString();
  const [many] = await query<boolean>(aql`
    LET here = LENGTH(FOR c IN contributions FILTER c.sentence == ${sentenceKey(p)} AND c.did == ${e.did} LIMIT ${RECORDS_PER_SENTENCE} RETURN 1)
    LET near = LENGTH(FOR c IN contributions
      FILTER c.did == ${e.did} AND c.at > ${e.at - WINDOW_MS} AND c.at < ${e.at + WINDOW_MS} AND c.refused == null
      LIMIT ${RECORDS_PER_WINDOW} RETURN 1)
    LET added = ${!!there || !adds} ? 0 : LENGTH(FOR x IN editions
      FILTER x.addedBy == ${e.did} AND x.addedAt > ${iso(e.at - DAY_MS)} AND x.addedAt < ${iso(e.at + DAY_MS)}
      LIMIT ${LANGUAGES_PER_DAY} RETURN 1)
    RETURN here >= ${RECORDS_PER_SENTENCE} OR near >= ${RECORDS_PER_WINDOW} OR added >= ${LANGUAGES_PER_DAY}`);
  return many ? "too-many" : null;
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
    const refusal = e.record === undefined ? null : !wellFormed ? "invalid" : await refusalOf(db, query, place!, e, record!.$type === LEKSIS_SEGMENT_COLLECTION, !!old?.sentence);
    // A record refused withdraws what it said before, as a deletion does, and is remembered as one.
    const doc: ContributionDoc = refusal || !record || !place
      ? { _key, uri: e.uri, did: e.did, at: e.at, removed: true, ...(refusal && { refused: refusal }) }
      : { _key, uri: e.uri, did: e.did, at: e.at, cid: e.cid, sentence: sentenceKey(place), language: place.language, level: await levelOf(query, e.did, place.language), record };
    await query(aql`INSERT ${doc} INTO contributions OPTIONS { overwriteMode: "replace" }`);
    if (doc.sentence && place) {
      const info = (await corpusInfo(query, place.corpus))!;
      // A sentence adds its language to the corpus. A vote does not: it waits for the text it names.
      if (record!.$type === LEKSIS_SEGMENT_COLLECTION) await openEdition(query, place.corpus, place.language, e.did, await corpusSentences(db, query, place.corpus, info.sourceLanguage), e.at);
      await settleOne(db, query, place);
    }
    if (old?.sentence && old.sentence !== doc.sentence) await settleOne(db, query, placeOf(old.sentence));
    return refusal;
  });
}

/** Conflicts, a lock not had in time, and a transaction the database forgot by starting again. */
const PASSING = new Set([18, 1200, 1650, 1651, 1652, 1653, 1654, 1655, 1656]);
const WAITS = [500, 2_000, 5_000, 15_000, 30_000];

/** The same, waiting for the database as long as it does not answer: what somebody wrote must not be lost. */
export async function ingestContributionEvent(db: Database, e: ContributionEvent, waits: readonly number[] = WAITS): Promise<void> {
  const answers = () => db.query(aql`FOR c IN contributions LIMIT 1 RETURN 1`).then(() => true, () => false);
  for (let tries = 0, down = 0; ; ) {
    try {
      const refusal = await ingestContribution(db, e);
      console.log(`firehose: ${e.record === undefined ? "withdrew" : refusal ? `refused (${refusal})` : "indexed"} ${e.uri}`);
      return;
    } catch (err) {
      let wait: number;
      if (await answers()) {
        // It answers, so the record itself may be the trouble: the others must not wait for ever.
        const num = (err as { errorNum?: number }).errorNum;
        const most = num === undefined || PASSING.has(num) ? waits.length : 2;
        if (tries >= most) throw err;
        wait = waits[tries++]!;
      } else wait = waits[Math.min(down++, waits.length - 1)]!;
      console.warn(`firehose: ${e.uri} not written, trying again in ${wait} ms: ${errorLine(err)}`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
}
