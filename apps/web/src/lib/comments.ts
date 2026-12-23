// The comments on a sentence (`eu.leksis.comment`, ADR-0026 §8), for one visit. Read when "More" is
// opened, never before. What the person writes shows at once, and stays while the API has not heard of
// it; what they delete goes at once.

import type { Agent } from "@atproto/api";
import { commentRecord, COMMENTS_LIMIT, LEKSIS_COMMENT_COLLECTION, type CommentView, type SentenceRef } from "@leksis/types";
import { fetchComments, fetchStatuses, setCommentHidden } from "./corpus-client";
import { newRecordKey, placeOf } from "./translations";

const ASK_MS = [1_500, 2_000, 3_000, 5_000, 15_000, 30_000];

/** The comments of one sentence, as one account sees them. */
export interface Thread {
  corpus: string;
  language: string;
  address: number;
  did: string | null;
  /** The agent of the corpus's owner, when that is who reads. */
  owner: Agent | null;
}
export interface ShownComment extends CommentView {
  /** Leksis will not show it to others: a `ContributionRefusal`. */
  refused?: string;
}
interface Kept {
  comments: CommentView[];
  total: number;
}

const keyOf = (t: Thread): string => `${t.did ?? ""} ${placeOf(t.corpus, t.language, t.address)}`;
const read = new Map<string, Kept | "failed">();
/** Written here, and not read back yet. */
const sent = new Map<string, ShownComment & { thread: string }>();
const gone = new Set<string>();
/** The key of a comment whose sending failed: sent again, it is still one comment. */
const tries = new Map<string, { text: string; rkey: string }>();

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((f) => f());
};
export const commentsVersion = (): number => version;
export function onCommentsChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Null: not read yet. */
export function commentsOf(t: Thread): { comments: ShownComment[]; total: number; failed: boolean } | null {
  const key = keyOf(t);
  const kept = read.get(key);
  const own = [...sent.values()].filter((c) => c.thread === key);
  if (!kept && !own.length) return null;
  const served = kept && kept !== "failed" ? kept : { comments: [], total: 0 };
  const known = new Set(served.comments.map((c) => c.uri));
  const comments = [...served.comments, ...own.filter((c) => !known.has(c.uri))].filter((c) => !gone.has(c.uri));
  return { comments, total: served.total > COMMENTS_LIMIT ? served.total : comments.length, failed: kept === "failed" };
}

export async function loadComments(t: Thread): Promise<void> {
  const ask = (owner: Agent | null) => fetchComments(t.corpus, t.language, t.address, owner);
  const key = keyOf(t);
  try {
    // Without an answer from the owner's own server, they still read what everybody reads.
    read.set(key, await (t.owner ? ask(t.owner).catch(() => ask(null)) : ask(null)));
  } catch {
    if (typeof read.get(key) !== "object") read.set(key, "failed");
  }
  changed();
}

/** Publish a comment on the author's PDS. Throws when it could not be written. */
export async function sendComment(agent: Agent, did: string, t: Thread, text: string, about: SentenceRef): Promise<void> {
  const thread = keyOf(t);
  const record = commentRecord({ text, language: t.language, about });
  const again = tries.get(thread);
  const rkey = again?.text === record.text ? again.rkey : newRecordKey();
  tries.set(thread, { text: record.text, rkey });
  await agent.com.atproto.repo.putRecord({ repo: did, collection: LEKSIS_COMMENT_COLLECTION, rkey, record: { ...record } });
  tries.delete(thread);
  const uri = `at://${did}/${LEKSIS_COMMENT_COLLECTION}/${rkey}`;
  sent.set(uri, { uri, author: did, text: record.text, createdAt: record.createdAt, thread });
  changed();
  void follow(uri, t);
}

/** Wait until the API has a comment; it then comes with the others. */
async function follow(uri: string, t: Thread): Promise<void> {
  for (const wait of ASK_MS) {
    await new Promise((r) => setTimeout(r, wait));
    const mine = sent.get(uri);
    if (!mine) return;
    const [status] = await fetchStatuses([uri]).catch(() => []);
    if (!status || status.state === "unknown") continue;
    if (status.state === "refused") sent.set(uri, { ...mine, refused: status.reason ?? "invalid" });
    else {
      await loadComments(t);
      sent.delete(uri);
    }
    return changed();
  }
}

export async function deleteComment(agent: Agent, did: string, uri: string): Promise<void> {
  await agent.com.atproto.repo.deleteRecord({ repo: did, collection: LEKSIS_COMMENT_COLLECTION, rkey: uri.split("/").at(-1)! });
  gone.add(uri);
  sent.delete(uri);
  changed();
}

/** For the corpus's owner: hide a comment from everyone else, or show it again. */
export async function hideComment(agent: Agent, t: Thread, uri: string, hidden: boolean): Promise<void> {
  await setCommentHidden(agent, t.corpus, uri, hidden);
  const kept = read.get(keyOf(t));
  if (typeof kept === "object") {
    read.set(keyOf(t), { ...kept, comments: kept.comments.map((c) => (c.uri === uri ? { uri: c.uri, author: c.author, text: c.text, createdAt: c.createdAt, ...(hidden && { hidden: true as const }) } : c)) });
  }
  changed();
}
