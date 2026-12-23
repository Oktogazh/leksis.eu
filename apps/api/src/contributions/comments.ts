// Comments on a sentence (`eu.leksis.comment`, ADR-0026 §8): indexed like the other records, served
// oldest first, hidden by the corpus's owner. Nothing is computed from them, so they stay out of the
// transactions that decide which version is shown, and no import touches them.

import { aql, type Database } from "arangojs";
import {
  COMMENTS_LIMIT,
  neededIn,
  parseCommentRecord,
  type CommentDoc,
  type CommentsResponse,
  type ContributionRefusal,
  type ContributionStatus,
} from "@leksis/types";
import type { ContributionEvent } from "./ingest";
import { contributionKey, corpusInfo, corpusSentences, direct, sentenceKey, type Place } from "./settle";

/** Comments one account may write around the same moment. */
export const COMMENTS_PER_WINDOW = 20;
const WINDOW_MS = 10 * 60_000;

async function refusalOf(db: Database, p: Place, e: ContributionEvent, known: boolean): Promise<ContributionRefusal | null> {
  const query = direct(db);
  const info = await corpusInfo(query, p.corpus);
  const sentence = info && (await corpusSentences(db, query, p.corpus, info.sourceLanguage)).find((s) => s.address === p.address);
  if (!sentence || !neededIn(p.language, sentence.tags ?? undefined)) return "unknown-sentence";
  if (info.private && info.owner !== e.did) return "closed";
  if (known) return null;
  // On both sides of the moment: reading an account again gives its latest records first. Deleted ones
  // count, those refused do not.
  const [near] = await query<number>(aql`
    RETURN LENGTH(FOR c IN comments
      FILTER c.did == ${e.did} AND c.first > ${e.at - WINDOW_MS} AND c.first < ${e.at + WINDOW_MS} AND c._key != ${contributionKey(e.uri)}
      LIMIT ${COMMENTS_PER_WINDOW} RETURN 1)`);
  return near! >= COMMENTS_PER_WINDOW ? "too-many" : null;
}

/** Take one event about a comment into account. Returns why it is refused, null when it is kept. */
export async function ingestComment(db: Database, e: ContributionEvent): Promise<ContributionRefusal | null> {
  const _key = contributionKey(e.uri);
  const [old] = await direct(db)<CommentDoc>(aql`FOR c IN comments FILTER c._key == ${_key} RETURN c`);
  if (old && (old.at > e.at || (!old.removed && old.cid === e.cid && e.record !== undefined))) return null;

  const record = e.record === undefined ? null : parseCommentRecord(e.record);
  const place = record && { corpus: record.about.corpus, language: record.language, address: record.about.address };
  const refusal = e.record === undefined ? null : !place ? "invalid" : await refusalOf(db, place, e, old?.first !== undefined);
  const first = old?.first ?? (refusal || !record ? undefined : e.at);
  const doc: CommentDoc = {
    _key, uri: e.uri, did: e.did, at: e.at, ...(first !== undefined && { first }),
    ...(refusal || !record || !place
      ? { removed: true as const, ...(refusal && { refused: refusal }) }
      : { cid: e.cid, corpus: place.corpus, sentence: sentenceKey(place), text: record.text }),
  };
  // The owner may hide it at this very moment: `hidden` is read where it is written.
  await direct(db)(aql`
    UPSERT { _key: ${_key} } INSERT ${doc}
      REPLACE OLD.at > ${e.at} ? OLD : (OLD.hidden == null ? ${doc} : MERGE(${doc}, { hidden: OLD.hidden })) INTO comments`);
  return refusal;
}

/** The comments on a sentence. `all`: for the corpus's owner, those hidden too. */
export async function getComments(db: Database, place: Place, all: boolean): Promise<CommentsResponse> {
  const [found] = await direct(db)<CommentsResponse>(aql`
    LET found = (FOR c IN comments
      FILTER c.sentence == ${sentenceKey(place)} AND (${all} OR c.hidden == null)
      SORT c.first DESC, c._key DESC
      RETURN MERGE({ uri: c.uri, author: c.did, text: c.text, createdAt: DATE_ISO8601(c.first) }, c.hidden == null ? {} : { hidden: true }))
    RETURN { comments: REVERSE(SLICE(found, 0, ${COMMENTS_LIMIT})), total: LENGTH(found) }`);
  return found!;
}

/** Hide a comment of this corpus, or show it again. False: there is no such comment. */
export async function hideComment(db: Database, corpus: string, uri: string, hidden: boolean, by: string): Promise<boolean> {
  const mark = hidden ? { by, at: new Date().toISOString() } : null;
  const done = await direct(db)<1>(aql`
    FOR c IN comments FILTER c._key == ${contributionKey(uri)} AND c.corpus == ${corpus}
      UPDATE c WITH { hidden: ${mark} } IN comments OPTIONS { keepNull: false } RETURN 1`);
  return done.length > 0;
}

/** What became of these comments, for the app that wrote them. */
export async function commentStatuses(db: Database, uris: string[]): Promise<Map<string, ContributionStatus>> {
  if (!uris.length) return new Map();
  const found = await direct(db)<CommentDoc>(aql`FOR c IN comments FILTER c._key IN ${uris.map(contributionKey)} RETURN c`);
  return new Map(found.map((c) => [c.uri, {
    uri: c.uri, state: c.refused ? "refused" : c.removed ? "removed" : "indexed", ...(c.refused && { reason: c.refused }), ...(c.cid && { cid: c.cid }),
  }]));
}
