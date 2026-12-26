// Deleting a corpus, or a plugin with all it holds, by its owner (ADR-0046). Unlike a sentence taken out, nothing of it is kept: its
// texts, what people wrote about them here, its gaps, its course and the stars it was given. What stays: the records people keep on their own servers, the
// exercises they did (`attempts`) and their levels, their progress in the lessons. The same name can be used again.

import { existsSync } from "node:fs";
import { aql, type Database } from "arangojs";
import { INTERFACE_CORPUS, LEKSIS_SEGMENT_COLLECTION, type DeleteCorpusResponse } from "@leksis/types";
import { change, direct, type Query } from "../contributions/settle";
import { countLearners } from "../courses/learners";
import { AddedError } from "./added";

/** What a deletion writes, besides what a change of the contributions does. */
const ALSO = ["plugins", "comments", "itemExclusions", "courses", "courseRevisions", "lessons", "courseDrafts", "ratings"];

interface Target {
  plugin: string;
  title: string;
  /** All it holds. */
  corpora: { key: string; title: string }[];
  /** A published course, or one being written. */
  course: boolean;
  draft: boolean;
}

async function target(query: Query, did: string, plugin: string): Promise<Target> {
  const [p] = await query<Target & { owner: string }>(aql`
    LET p = DOCUMENT("plugins", ${plugin}) FILTER p != null
    RETURN { plugin: p._key, title: p.title, owner: p.ownerDID,
      corpora: (FOR c IN corpora FILTER c.plugin == p._key SORT c.title RETURN { key: c._key, title: c.title }),
      course: DOCUMENT("courses", p._key) != null,
      draft: LENGTH(FOR d IN courseDrafts FILTER d.plugin == p._key LIMIT 1 RETURN 1) > 0 }`);
  if (!p) throw new AddedError(404, "plugin not found");
  if (p.owner !== did) throw new AddedError(403, "only the owner of this plugin can do this");
  return p;
}

/** Comes with the code: each new version imports it again. */
const shipped = (corpus: string): boolean => existsSync(new URL(`../../corpora/${corpus}/manifest.json`, import.meta.url));

/** `corpus`: this one only. Its plugin goes with it when nothing is left there. */
export async function deleteCorpora(db: Database, did: string, plugin: string, corpus: string | null, check: boolean): Promise<DeleteCorpusResponse> {
  const learners = (await countLearners(db, [plugin], { owner: did, session: undefined })).get(plugin) ?? 0;
  const work = async (query: Query): Promise<DeleteCorpusResponse> => {
    const t = await target(query, did, plugin);
    const gone = corpus === null ? t.corpora : t.corpora.filter((c) => c.key === corpus);
    if (corpus !== null && !gone.length) throw new AddedError(404, "corpus not found");
    const keys = gone.map((c) => c.key);
    if (keys.includes(INTERFACE_CORPUS)) throw new AddedError(403, "the texts of the app cannot be deleted");
    const [lessons] = await query<boolean>(aql`RETURN LENGTH(FOR k IN ${keys} FILTER DOCUMENT("corpora", k).fromLessons == true RETURN 1) > 0`);
    if (corpus !== null && lessons) throw new AddedError(409, "these sentences are written in the lessons of a course: edit the lessons");
    const whole = corpus === null || (gone.length === t.corpora.length && !t.course && !t.draft);

    const [found] = await query<Pick<DeleteCorpusResponse, "sentences" | "languages" | "written" | "votes" | "comments" | "usedBy"> & { lessons: number; ratings: number }>(aql`
      LET editions_ = (FOR e IN editions FILTER e.corpus IN ${keys} RETURN { corpus: e.corpus, language: e.language, n: LENGTH(ATTRIBUTES(e.rows)) })
      LET records = (FOR c IN contributions FILTER c.record.renders.corpus IN ${keys} RETURN c.record["$type"] == ${LEKSIS_SEGMENT_COLLECTION})
      RETURN {
        sentences: SUM(FOR k IN ${keys} LET c = DOCUMENT("corpora", k) FOR e IN editions_ FILTER e.corpus == k AND e.language == c.sourceLanguage RETURN e.n),
        languages: LENGTH(UNIQUE(editions_[*].language)),
        written: LENGTH(records[* FILTER CURRENT RETURN 1]),
        votes: LENGTH(records[* FILTER !CURRENT RETURN 1]),
        comments: LENGTH(FOR c IN comments FILTER c.corpus IN ${keys} AND c.removed != true RETURN 1),
        lessons: LENGTH(DOCUMENT("courses", ${plugin}).lessons || []),
        ratings: LENGTH(FOR r IN ratings FILTER r.plugin == ${plugin} AND r.stars != null RETURN 1),
        usedBy: UNIQUE(FOR c IN courses
          FILTER ${!whole} OR c._key != ${plugin}
          FOR ref IN c.lessons
            FILTER DOCUMENT("lessons", ref.key).practice.corpus IN ${keys}
            RETURN DOCUMENT("plugins", c._key).title)
      }`);
    const { lessons: count, ratings, ...figures } = found!;
    const answer: DeleteCorpusResponse = {
      ...figures, corpora: gone.map((c) => c.title), plugin: whole ? t.title : null, course: whole && t.course ? { lessons: count, learners, ratings } : null,
      shipped: keys.some(shipped), deleted: false,
    };
    if (check) return answer;
    if (figures.usedBy.length) throw new AddedError(409, `lessons practise on these sentences: ${figures.usedBy.join(", ")}`);

    await query(aql`
      FOR s IN segments FILTER s.origin.corpus IN ${keys}
        LET key = CONCAT("s:", s._key)
        REMOVE key IN exercises OPTIONS { ignoreErrors: true }`);
    await query(aql`
      FOR s IN segments FILTER s.origin.corpus IN ${keys}
        REMOVE CONCAT("s:", s._key) IN itemExclusions OPTIONS { ignoreErrors: true }`);
    await query(aql`FOR e IN translations FILTER e.corpus IN ${keys} REMOVE e IN translations`);
    await query(aql`FOR s IN segments FILTER s.origin.corpus IN ${keys} REMOVE s IN segments`);
    await query(aql`FOR v IN sentenceVersions FILTER v.corpus IN ${keys} REMOVE v IN sentenceVersions`);
    await query(aql`FOR c IN contributions FILTER c.record.renders.corpus IN ${keys} REMOVE c IN contributions`);
    await query(aql`FOR c IN comments FILTER c.corpus IN ${keys} REMOVE c IN comments`);
    await query(aql`FOR e IN editions FILTER e.corpus IN ${keys} REMOVE e IN editions`);
    await query(aql`FOR k IN ${keys} REMOVE k IN corpora`);
    if (whole) {
      await query(aql`FOR l IN lessons FILTER l.plugin == ${plugin} REMOVE l IN lessons`);
      await query(aql`FOR r IN courseRevisions FILTER r.plugin == ${plugin} REMOVE r IN courseRevisions`);
      await query(aql`FOR d IN courseDrafts FILTER d.plugin == ${plugin} REMOVE d IN courseDrafts`);
      await query(aql`FOR r IN ratings FILTER r.plugin == ${plugin} REMOVE r IN ratings`);
      await query(aql`REMOVE ${plugin} IN courses OPTIONS { ignoreErrors: true }`);
      await query(aql`REMOVE ${plugin} IN plugins`);
    } else await query(aql`LET p = DOCUMENT("plugins", ${plugin}) UPDATE p WITH { corpora: REMOVE_VALUES(p.corpora, ${keys}) } IN plugins`);
    return { ...answer, deleted: true };
  };
  return check ? work(direct(db)) : change(db, work, ALSO);
}
