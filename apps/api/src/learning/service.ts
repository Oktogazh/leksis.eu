// Learning, server side (ADR-0022 §14–19): anonymous learners, the next-item draw, exercise
// documents (one per item, masks inside), the append-only attempts log and Glicko-2 ratings.
// Replaces apps/elo-api's service on the new data model; the front derives masks on the fly
// and the server checks them against the item's text.

import { createHash, randomBytes } from "node:crypto";
import { aql, type Database } from "arangojs";
import {
  GLICKO2,
  GLICKO2_VERSION,
  newLearnerRating,
  newMaskRating,
  playRound,
  rdAfterAbsence2,
} from "@leksis/glicko";
import {
  HISTORY_POINTS,
  isValidLanguageTag,
  easeOf,
  firstGap,
  roundTarget,
  CONTEST_REASONS,
  LEARNING_SETTINGS,
  UNFINISHED,
  gapStart,
  normalizeLanguageTag,
  ownEntry,
  rangeDifficulty,
  parseProgress,
  spellingOf,
  type AttemptDoc,
  type AttemptRequest,
  type AttemptResponse,
  type ChosenGap,
  type ContestRequest,
  type ContestResponse,
  type ExerciseDoc,
  type ItemExclusionDoc,
  type ItemRef,
  type LearnerCourse,
  type LearnerDoc,
  type LearnerLanguage,
  type LearnerSessionResponse,
  type LearnerView,
  type LearnItem,
  type LevelRange,
  type LessonPractice,
  type LessonSentence,
  type Mask,
  type MaskProposal,
  type NextItemResponse,
  type PlayedGap,
  type PluginDoc,
  type ProgressResponse,
  type Rating,
  type RatingHistoryResponse,
  type RatingPoint,
} from "@leksis/types";
import { courseGate, openToAll, practicePool, practiceSegments } from "../courses/read";
import { contestOutcome, contestReason, SENTENCE_KEPT } from "./contest";
import { type Playable, databaseSentences, drawSentence, latelyKey, ownRating, withDrafts, playedLately, recentLimit } from "./draw";
import { thinHistory } from "./history";
import { moveSessions } from "./linked";
import { newPart, progressOf, takeUp } from "./progress";
import { release, reserve, reservedByOthers } from "./reservations";
import { checkProposal, fitsRules, maskId, nextState, scoreAnswer, summarize } from "./masks";

export class LearnError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429 | 503,
    message: string,
  ) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const now = () => new Date().toISOString();

/** A level saved before any round is a starting level, perhaps of older rules: today's holds instead. */
const levelOf = (st: LearnerLanguage): Rating =>
  st.plays || st.lastPlayedAt || Object.keys(st.others ?? {}).length ? st.rating : newLearnerRating();
const lastOf = <T>(list: readonly T[], n: number): T[] => list.slice(Math.max(0, list.length - n));

/** Exercise key of an item: `s:{segment key}` or `e:{entryKey}`. */
export const exerciseKey = (item: ItemRef): string => `${item.kind === "segment" ? "s" : "e"}:${item.key}`;

const ITEM_KEY = /^[A-Za-z0-9_\-:.@()+,=;$!*'%]{1,254}$/;

/** A list of language tags as sent by a client, normalized and without repeats. */
function languageList(value: unknown, name: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max || !value.every((t) => typeof t === "string" && isValidLanguageTag(normalizeLanguageTag(t))))
    throw new LearnError(400, `${name} must be an array of at most ${max} language tags`);
  return [...new Set((value as string[]).map(normalizeLanguageTag))];
}

/** What is told of the gap to play: nothing of the others, nor of what people said of it. */
function playedGap(item: LearnItem, chosen: ChosenGap<Mask>): PlayedGap {
  if ("mask" in chosen) {
    const { kind, start, end, id, answers, rating } = chosen.mask;
    return { kind, start, end, id, answers, rating, stored: true };
  }
  const { kind, start, end } = chosen.gap;
  const check = checkProposal(item.text, item.language, chosen.gap);
  if (!check.ok) throw new Error(`a gap drawn against the rules: ${check.reason}`);
  return { kind, start, end, id: maskId(chosen.gap), answers: check.answers, rating: newMaskRating(gapStart(item.text, item.language, chosen.gap, item.difficulty)!), stored: false };
}

export class LearningService {
  private playableCache: { at: number; corpora: Playable } | null = null;

  constructor(private db: Database) {}

  // ---------------------------------------------------------------- learners

  async createLearner(): Promise<LearnerSessionResponse> {
    const learner = "l" + randomBytes(9).toString("base64url").replace(/[^A-Za-z0-9]/g, "x");
    const secret = randomBytes(24).toString("base64url");
    const doc: LearnerDoc = { _key: learner, secretHash: sha256(secret), did: null, languages: {}, known: [], createdAt: now() };
    await this.db.collection("learners").save(doc);
    return { learner, secret };
  }

  async learnerFromSecret(secret: string | undefined): Promise<LearnerDoc> {
    if (!secret) throw new LearnError(401, "missing learner session (X-Learner-Session header)");
    const cursor = await this.db.query(aql`
      FOR l IN learners FILTER l.secretHash == ${sha256(secret)} LIMIT 1 RETURN l`);
    const doc = (await cursor.next()) as LearnerDoc | undefined;
    if (!doc) throw new LearnError(401, "unknown learner session");
    return doc;
  }

  view(l: LearnerDoc): LearnerView {
    const languages: LearnerView["languages"] = {};
    for (const [tag, v] of Object.entries(l.languages)) languages[tag] = { rating: levelOf(v), plays: v.plays, lastPlayedAt: v.lastPlayedAt };
    const courses = Object.fromEntries(
      Object.entries(l.courses ?? {}).map(([plugin, c]): [string, LearnerCourse] => [plugin, {
        addedAt: c.addedAt ?? null,
        dismissedOn: c.dismissedOn ?? null,
        lastLesson: c.lastLesson,
        lastOpenedAt: c.lastOpenedAt,
        lessons: Object.fromEntries(
          Object.entries(c.lessons).map(([id, { openedAt, listened, doneAt }]) => [id, { openedAt, listened, doneAt }]),
        ),
      }]),
    );
    return { learner: l._key, did: l.did, known: l.known, hidden: l.hidden ?? [], languages, courses };
  }

  /**
   * The session is this account's (`did` verified by the caller), and all that follows from it (ADR-0032). One that leaves an account
   * has its levels to confirm again before they weigh in votes: a strong session cannot be lent to several accounts.
   */
  async setAccount(l: LearnerDoc, did: string): Promise<LearnerView> {
    if (did === l.did) return this.view(l);
    const before = l.did ?? l.leftAccount;
    if (before && before !== did) await moveSessions(this.db, aql`x._key == ${l._key}`, did);
    else await this.db.collection("learners").update(l._key, { did, board: null, named: null, leftAccount: null }, { keepNull: false });
    return this.view({ ...l, did });
  }

  /** Replace the lists of languages sent: `known` (hint languages), `hidden` (progress and language bar). */
  async updateLearner(l: LearnerDoc, body: { known?: unknown; hidden?: unknown }): Promise<LearnerView> {
    const patch: Pick<Partial<LearnerDoc>, "known" | "hidden" | "hiddenAt"> = {};
    if (body.known !== undefined) patch.known = languageList(body.known, "known", 20);
    if (body.hidden !== undefined) {
      const [before, after] = [l.hidden ?? [], languageList(body.hidden, "hidden", 1000)];
      const at = now();
      const changed = [...before.filter((x) => !after.includes(x)), ...after.filter((x) => !before.includes(x))];
      patch.hidden = after;
      patch.hiddenAt = Object.fromEntries(changed.map((x) => [x, at]));
    }
    if (!Object.keys(patch).length) throw new LearnError(400, "send known or hidden");
    await this.db.collection("learners").update(l._key, patch);
    return this.view({ ...l, ...patch });
  }

  /**
   * Take up the progress an account's record holds, and give back what this session then knows, for
   * that record (`progress.ts`). Whose record it is is neither asked nor kept: sending someone
   * else's changes only the sender's own session.
   */
  async exchangeProgress(l: LearnerDoc, body: { progress?: unknown }): Promise<ProgressResponse> {
    const claim = body.progress == null ? null : parseProgress(body.progress);
    if (body.progress != null && !claim) throw new LearnError(400, "invalid progress");
    // As when adding one by hand, a private course cannot be added.
    const closed = new Set<string>();
    for (const { plugin } of claim?.courses ?? []) {
      if (!ownEntry(l.courses, plugin)?.addedAt && (await courseGate(this.db, plugin))?.private !== false) closed.add(plugin);
    }
    const learners = this.db.collection("learners");
    for (let i = 0; i < 10; i++) {
      const doc = (await learners.document(l._key)) as LearnerDoc & { _rev: string };
      const part = doc.part ?? newPart();
      const patch: Partial<LearnerDoc> = { ...(claim ? takeUp(doc, part, claim, closed) : {}), ...(doc.part ? {} : { part }) };
      if (!Object.keys(patch).length) return { me: this.view(doc), progress: progressOf(doc, part) };
      try {
        const saved = (await learners.update(l._key, patch, { ifMatch: doc._rev, mergeObjects: true, returnNew: true })).new as LearnerDoc;
        return { me: this.view(saved), progress: progressOf(saved, part) };
      } catch (err) {
        // 1200: the document changed meanwhile (an answer, another tab). Recompute.
        if ((err as { errorNum?: number }).errorNum !== 1200) throw err;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
      }
    }
    throw new LearnError(409, "learner is busy, try again");
  }

  /** The learner's rating in a language after each rated round, read from the attempts log. */
  async history(l: LearnerDoc, language: string): Promise<RatingHistoryResponse> {
    // The rating of a round taken back by a contest never stood.
    const cursor = await this.db.query(aql`
      FOR a IN attempts
        FILTER a.learner == ${l._key} AND a.language == ${language} AND a.score != null AND (a.contested == null OR a.contested.stands == true)
        SORT a.receivedAt
        RETURN { at: a.receivedAt, r: a.learnerAfter.r, rd: a.learnerAfter.rd }`);
    const points = (await cursor.all()) as RatingPoint[];
    const st = l.languages[language];
    const elsewhere = Object.values(st?.others ?? {}).reduce((sum, p) => sum + p.rounds, 0);
    const rounds = points.length;
    // Rounds played on another device are not in this log: the curve ends at the level they led to.
    if (st?.lastPlayedAt && elsewhere && (rounds === 0 || points[rounds - 1]!.r !== st.rating.r))
      points.push({ at: rounds ? [st.lastPlayedAt, points[rounds - 1]!.at].sort()[1]! : st.lastPlayedAt, r: st.rating.r, rd: st.rating.rd });
    return { language, rounds, elsewhere, points: thinHistory(points, HISTORY_POINTS) };
  }

  /** The learner's state in one language, its RD grown by the time since the last round. */
  private languageState(l: LearnerDoc, language: string): LearnerLanguage {
    const st = l.languages[language] ?? { rating: newLearnerRating(), plays: 0, lastPlayedAt: null, recent: [] };
    if (!st.lastPlayedAt) return { ...st, rating: levelOf(st) };
    const days = (Date.now() - Date.parse(st.lastPlayedAt)) / 86_400_000;
    return { ...st, rating: { ...st.rating, rd: rdAfterAbsence2(st.rating, days) } };
  }

  // ---------------------------------------------------------------- items

  private async playableCorpora(): Promise<Playable> {
    if (this.playableCache && Date.now() - this.playableCache.at < 60_000) return this.playableCache.corpora;
    const cursor = await this.db.query(aql`FOR c IN corpora FILTER c.purpose != "reference" RETURN [c._key, c.levels]`);
    const corpora = new Map(((await cursor.all()) as [string, LevelRange | null][]).map(([k, levels]) => [k, { levels, preset: levels ? rangeDifficulty(levels) : LEARNING_SETTINGS.ungraded }]));
    this.playableCache = { at: Date.now(), corpora };
    return corpora;
  }

  /**
   * Load a playable item: a current segment of a corpus that is played, or a current entry's headword.
   * `replaced`: also a sentence corrected since, for the round of someone who was playing it.
   */
  async item(ref: ItemRef, { replaced = false } = {}): Promise<LearnItem> {
    if (!ref || (ref.kind !== "segment" && ref.kind !== "entry") || typeof ref.key !== "string" || !ITEM_KEY.test(ref.key))
      throw new LearnError(400, "invalid item");
    if (ref.kind === "segment") {
      const cursor = await this.db.query(aql`
        LET s = DOCUMENT("segments", ${ref.key}) FILTER s != null
        RETURN { text: s.text, language: s.language, current: s.current, origin: s.origin, difficulty: ${ownRating} }`);
      const playable = await this.playableCorpora();
      const s = (await cursor.next()) as {
        text: string; language: string; current: boolean; origin: { corpus: string; address: number }; difficulty: number | null;
      } | undefined;
      if (!s || (!s.current && !replaced)) throw new LearnError(404, "segment not found");
      const corpus = playable.get(s.origin.corpus);
      if (!corpus) throw new LearnError(403, "segment is not in a corpus that is played");
      return { kind: "segment", key: ref.key, language: s.language, text: s.text, origin: { corpus: s.origin.corpus, address: s.origin.address }, difficulty: s.difficulty ?? corpus.preset };
    }
    const cursor = await this.db.query(aql`
      FOR e IN entries FILTER e.entryKey == ${ref.key} AND e.current == true LIMIT 1
      RETURN { language: e.languageID, text: FIRST(e.orthography) }`);
    const e = (await cursor.next()) as { language: string; text: string | null } | undefined;
    if (!e || !e.text) throw new LearnError(404, "entry not found");
    return { kind: "entry", key: ref.key, language: e.language, text: e.text, origin: null };
  }

  /**
   * A translation of a segment: one or two `translations` hops, either way. Into the language given;
   * with a list, into its first language that has one, otherwise into any, the nearest first.
   */
  private async hint(item: LearnItem, wanted: string | string[] | undefined): Promise<NextItemResponse["hint"]> {
    if (!wanted || wanted === item.language || item.kind !== "segment") return null;
    const any = Array.isArray(wanted);
    const order = any ? wanted : [wanted];
    const cursor = await this.db.query(aql`
      FOR v, e, p IN 1..2 ANY ${"segments/" + item.key} translations
        OPTIONS { uniqueVertices: "path" }
        FILTER v.language != ${item.language} AND v.current == true
        LET rank = POSITION(${order}, v.language, true)
        FILTER ${any} OR rank >= 0
        FILTER p.edges[*].current ALL == true
        SORT rank < 0, rank, LENGTH(p.edges), SUM(p.edges[*].preference) DESC, v.language
        LIMIT 1
        RETURN { language: v.language, text: v.text }`);
    return ((await cursor.next()) as NonNullable<NextItemResponse["hint"]> | undefined) ?? null;
  }

  // ---------------------------------------------------------------- next item

  /** The exercise keys of the sentences of the lessons this learner has done in a course: all of them once it is added, else those of the lessons open to everybody. */
  private async coursePool(l: LearnerDoc, plugin: string, language: string): Promise<string[]> {
    const course = ownEntry(l.courses, plugin);
    const open = course?.addedAt ? null : await openToAll(this.db, plugin);
    const done = Object.entries(course?.lessons ?? {}).filter(([id, p]) => p.doneAt !== null && (!open || open.includes(id))).map(([id]) => id);
    if (open && !done.length) throw new LearnError(403, "add this course to practise its lessons");
    if (!done.length) throw new LearnError(409, "no lesson of this course is finished yet");
    const found = await practicePool(this.db, plugin, done, [...(await this.playableCorpora()).keys()]);
    if (!found) throw new LearnError(404, "course not found");
    if (found.teaches !== language) throw new LearnError(400, `this course teaches ${found.teaches}`);
    return found.segments.map((key) => exerciseKey({ kind: "segment", key }));
  }

  /** The corpora of a plugin that can be played. */
  private async pluginCorpora(plugin: string): Promise<Playable> {
    const doc = (await this.db.collection("plugins").document(plugin, { graceful: true })) as PluginDoc | null;
    if (!doc || doc.visibility === "private") throw new LearnError(404, "plugin not found");
    let playable = await this.playableCorpora();
    // One just added: the answers will be checked against the same list.
    if (doc.corpora.some((c) => !playable.has(c))) {
      this.playableCache = null;
      playable = await this.playableCorpora();
    }
    return new Map([...playable].filter(([c]) => doc.corpora.includes(c)));
  }

  /**
   * The corpora somebody at this level plays, when they chose neither a plugin nor a course (ADR-0050): those whose levels start at
   * theirs or under. Where these have too few sentences in the language, those made for higher levels too, the lowest first.
   */
  private async corporaFor(language: string, level: number): Promise<Playable> {
    const all = await this.playableCorpora();
    const from = (k: string) => all.get(k)!.levels?.from ?? 0;
    const upTo = (limit: number): Playable => new Map([...all].filter(([k]) => from(k) <= limit));
    for (const next of [...new Set([...all.keys()].map(from))].filter((x) => x > level).sort((a, b) => a - b)) {
      const open = upTo(Math.max(level, next - 1));
      if ((await databaseSentences(this.db, language, open, null).count()) >= LEARNING_SETTINGS.levelSentences) return open;
    }
    return all;
  }

  /**
   * The next sentence (docs "Which sentence comes next", `draw.ts`): one with a relevant gap, else
   * one where a new gap can be made, and the gap itself (`chooseGap`). It is reserved for this learner for a
   * minute, unless the round is fetched `ahead` (ADR-0047). With `course`, among the sentences of the lessons done in it (ADR-0023 §5);
   * with `plugin`, among all those of that plugin, and never another one's (ADR-0045).
   */
  async next(l: LearnerDoc, language: string, hintLanguage: string | string[] | undefined, { course, plugin, ahead }: { course?: string; plugin?: string; ahead?: boolean } = {}, rng: () => number = Math.random): Promise<NextItemResponse | null> {
    const st = this.languageState(l, language);
    const pool = course === undefined ? null : await this.coursePool(l, course, language);
    const corpora = plugin === undefined || pool ? null : await this.pluginCorpora(plugin);
    const lately = await playedLately(this.db, l._key, language);
    let next: NextItemResponse | null;
    let key: string;
    for (let i = 0; ; i++) {
      const reserved = await reservedByOthers(this.db, l._key, language);
      next = await this.draw(language, pool, corpora, st, { lately, reserved }, hintLanguage, rng);
      if (!next) return null;
      key = exerciseKey(next.item);
      // Already somebody's: nothing else was left. Drawn again when another learner took it between the two reads.
      if (ahead || i >= 3 || reserved.includes(latelyKey(key, next.gap.id))) break;
      if (await reserve(this.db, { exercise: key, mask: next.gap.id, language, learner: l._key })) break;
    }
    const nextRecent = [...st.recent.filter((k) => k !== key), key].slice(-LEARNING_SETTINGS.recentWindow);
    // Only `recent` is written here: the rating's absence growth is derived on read, never
    // stored, and a concurrent attempt's rating update must not be overwritten.
    const known = l.languages[language];
    await this.db.collection("learners").update(l._key, {
      languages: { [language]: known ? { recent: nextRecent } : { ...st, recent: nextRecent } },
    }, { mergeObjects: true });
    return next;
  }

  /**
   * The welcome (ADR-0052): the first sentence of a corpus that begins at level 0, with letters missing from its first word. The same
   * for everybody, and nothing is written: whoever answers has not begun. Null when the language has no such corpus.
   */
  async welcome(language: string, hintLanguage: string | string[] | undefined): Promise<NextItemResponse | null> {
    const corpora = [...(await this.playableCorpora())].filter(([, c]) => c.levels?.from === 0).map(([k]) => k);
    const cursor = await this.db.query(aql`
      FOR s IN segments
        FILTER s.language == ${language} AND s.current == true AND s.origin.corpus IN ${corpora}
        FILTER DOCUMENT("exercises", CONCAT("s:", s._key)).excluded != true
        SORT s.origin.address, s.origin.corpus LIMIT 1 RETURN s._key`);
    const key = (await cursor.next()) as string | undefined;
    if (!key) return null;
    const item = await this.item({ kind: "segment", key });
    const gap = firstGap(item.text, language);
    if (!gap) return null;
    return { item, gap: playedGap(item, { gap, far: 0 }), hint: await this.hint(item, hintLanguage), learner: { rating: newLearnerRating(), plays: 0 }, spelling: spellingOf(language) };
  }

  /**
   * An exercise on the sentences of lessons not published yet, for someone new to the language: what
   * the owner of a course sees in its preview (ADR-0025). It writes nothing.
   */
  async preview(teaches: string, practices: readonly LessonPractice[], seen: string[], hintLanguages: string[], written: readonly LessonSentence[] = []): Promise<NextItemResponse | null> {
    const items = new Map(written.map((s) => [`draft.${s.id}`, s]));
    const drafts = [...items].map(([key, s]): LearnItem => ({ kind: "segment", key, language: teaches, text: s.text, origin: null }));
    const pool = [...(await practiceSegments(this.db, practices, teaches, [...(await this.playableCorpora()).keys()])), ...items.keys()].map((key) => exerciseKey({ kind: "segment", key }));
    const newcomer = { rating: newLearnerRating(), plays: 0, recent: seen };
    const next = await this.draw(teaches, pool, null, newcomer, { lately: [], reserved: [] }, hintLanguages.length ? hintLanguages : undefined, undefined, drafts);
    const translations = next && items.get(next.item.key)?.translations;
    if (!translations || !hintLanguages.length) return next;
    const language = hintLanguages.find((l) => translations[l]) ?? Object.keys(translations)[0];
    return { ...next, hint: language ? { language, text: translations[language]! } : null };
  }

  /** Draw a sentence and its gap, among `pool` or in `only` these corpora if there is one, and its translation. It writes nothing. */
  private async draw(
    language: string,
    pool: string[] | null,
    only: Playable | null,
    st: Pick<LearnerLanguage, "rating" | "plays" | "recent">,
    others: { lately: string[]; reserved: string[] },
    hintLanguage: string | string[] | undefined,
    rng?: () => number,
    drafts: readonly LearnItem[] = [],
  ): Promise<NextItemResponse | null> {
    if (pool?.length === 0) return null;
    const corpora = only ?? (pool ? await this.playableCorpora() : await this.corporaFor(language, st.rating.r));
    const stored = databaseSentences(this.db, language, corpora, pool);
    const sentences = drafts.length ? { ...withDrafts(stored, drafts), count: stored.count } : stored;
    // Every sentence of a course comes round before any comes back. Elsewhere, half the sentences
    // of a small language: were fewer left to choose from, none might suit the learner's level.
    const recent = pool
      ? lastOf(st.recent.filter((k) => pool.includes(k)), pool.length - 1)
      // A segment's key begins with its corpus: what was played elsewhere does not count against a plugin.
      : lastOf(only ? st.recent.filter((k) => [...only.keys()].some((c) => k.startsWith(`s:${c}.`))) : st.recent, recentLimit(await sentences.count()));
    const found = await drawSentence(sentences, { target: roundTarget(st.rating.r, st.plays), ease: easeOf(st.plays), recent, ...others }, rng);
    if (!found) return null;
    const { item, gap } = found;
    return {
      item,
      gap: playedGap(item, gap),
      hint: await this.hint(item, hintLanguage),
      learner: { rating: st.rating, plays: st.plays },
      spelling: spellingOf(item.language),
    };
  }

  // ---------------------------------------------------------------- exercises

  private async getExercise(key: string): Promise<ExerciseDoc> {
    if (!ITEM_KEY.test(key)) throw new LearnError(400, "invalid exercise key");
    const doc = (await this.db.collection("exercises").document(key, { graceful: true })) as ExerciseDoc | null;
    if (!doc) throw new LearnError(404, "exercise not found");
    return doc;
  }

  // ---------------------------------------------------------------- attempts

  /**
   * Score one answer and apply the round. The round is played on a stored mask (`exercise` +
   * `mask`) or on a new gap (`item` + `proposal`, docs "Which gap you play"):
   * a new gap is checked here and stored only when the round is rated, so a gap skipped, then found with
   * the translation (a draw) is not stored (the attempt is still logged, naming a mask that does
   * not exist); its first rating is the outcome of that round. The exercise, the learner and the attempt are written
   * in one stream transaction, each document guarded by the revision it was read at; on a
   * concurrent write the whole round is recomputed, so the log and the ratings never disagree.
   */
  async attempt(l: LearnerDoc, body: AttemptRequest): Promise<AttemptResponse> {
    const exerciseKeyIn = String(body?.exercise ?? "");
    const maskIdIn = String(body?.mask ?? "");
    const answer = String(body?.answer ?? "").slice(0, 200);
    const attemptNo: 1 | 2 = body?.try === 2 ? 2 : 1;
    const hintShown = body?.hintShown === true;
    const hintLanguage = typeof body?.hintLanguage === "string" && isValidLanguageTag(body.hintLanguage) ? body.hintLanguage : null;
    const playedAt = typeof body?.playedAt === "string" && !Number.isNaN(Date.parse(body.playedAt)) ? body.playedAt : null;
    if (!answer.trim()) throw new LearnError(400, "empty answer");
    const proposal = body?.proposal
      ? ({ kind: body.proposal.kind, start: body.proposal.start, end: body.proposal.end } as MaskProposal)
      : null;
    if (!proposal && (!exerciseKeyIn || !maskIdIn)) throw new LearnError(400, "send exercise and mask, or item and proposal");
    const source = proposal ? await this.item(body.item as ItemRef, { replaced: true }) : null;

    for (let i = 0; i < 10; i++) {
      let ex: (ExerciseDoc & { _rev?: string }) | null;
      let mask: Mask | undefined;
      let created = false;
      if (proposal && source) {
        ex = (await this.db.collection("exercises").document(exerciseKey(source), { graceful: true })) as (ExerciseDoc & { _rev: string }) | null;
        const id = maskId(proposal);
        mask = ex?.masks.find((m) => m.id === id);
        if (!mask) {
          const check = checkProposal(ex?.text ?? source.text, source.language, proposal);
          if (!check.ok) throw new LearnError(400, check.reason);
          // Masks made under an older rule are never played, so they do not hold a place.
          const live = (ex?.masks ?? []).filter((m) => fitsRules(ex!.text, source.language, m)).length;
          if (live >= LEARNING_SETTINGS.maxMasks) throw new LearnError(409, "exercise is full");
          mask = {
            ...proposal, id, answers: check.answers, rating: newMaskRating(gapStart(ex?.text ?? source.text, source.language, proposal, source.difficulty)!),
            plays: 0, correct: 0, draws: 0, state: "trial", createdAt: now(),
          };
          created = true;
        }
      } else {
        ex = (await this.getExercise(exerciseKeyIn)) as ExerciseDoc & { _rev: string };
        mask = ex.masks.find((m) => m.id === maskIdIn);
        if (!mask) throw new LearnError(404, "mask not found");
      }
      // Which of the two it is, and why, is not said (ADR-0047).
      if (ex?.excluded) throw new LearnError(409, "this gap is not played");
      if (mask.state === "failed") throw new LearnError(409, "this gap is not played");
      const language = ex?.language ?? source!.language;
      const key = ex?._key ?? exerciseKey(source!);
      const learner = (await this.db.collection("learners").document(l._key)) as LearnerDoc & { _rev: string };
      const st = this.languageState(learner, language);

      const s = scoreAnswer(mask, answer, language, attemptNo, hintShown, typeof body?.retry === "boolean" ? body.retry : undefined, body?.skipped !== false);
      let learnerAfter = st.rating;
      let maskAfter = mask.rating;
      let weight = 0;
      if (s.score !== null) {
        const round = playRound(st.rating, mask.rating, s.score, st.outcomes);
        learnerAfter = round.learner.after;
        // A level taken up from an account is a claim: it moves no gap until some rounds confirm it.
        if (!st.unconfirmed) maskAfter = round.mask.after;
        weight = round.learner.weight;
      }
      const counted = !UNFINISHED.includes(s.verdict);
      const updated: Mask = {
        ...mask,
        rating: maskAfter,
        plays: mask.plays + (s.score !== null ? 1 : 0),
        correct: mask.correct + (s.score === 1 ? 1 : 0),
        draws: mask.draws + (counted && s.score === null ? 1 : 0),
      };
      updated.state = nextState(updated);
      // A stored mask records every finished round; a new one only a rated round.
      const store = created ? s.score !== null : counted;
      const masks = created ? [...(ex?.masks ?? []), updated] : ex!.masks.map((m) => (m.id === mask.id ? updated : m));
      const at = now();
      const attempt: Omit<AttemptDoc, "_key"> = {
        exercise: key, mask: mask.id, learner: l._key, language, answer, verdict: s.verdict, try: attemptNo,
        hintShown, hintLanguage, score: s.score, learnerBefore: st.rating, maskBefore: mask.rating, learnerAfter,
        maskAfter, weight, algorithm: GLICKO2_VERSION, playedAt, receivedAt: at, ...(created && store ? { created: true } : {}),
      };

      const trx = await this.db.beginTransaction({ write: ["exercises", "learners", "attempts"] });
      try {
        if (store && ex) {
          await trx.step(() =>
            this.db.collection("exercises").update(key,
              { masks, ...summarize(masks), plays: ex.plays + (s.score !== null ? 1 : 0), updatedAt: at },
              { ifMatch: ex._rev, mergeObjects: false }),
          );
        } else if (store && source) {
          const doc: ExerciseDoc = {
            _key: key, item: { kind: source.kind, key: source.key }, language, text: source.text, masks,
            ...summarize(masks), plays: s.score !== null ? 1 : 0, createdAt: at, updatedAt: at,
          };
          await trx.step(() => this.db.collection("exercises").save(doc));
        }
        const patch: Partial<Pick<LearnerDoc, "languages" | "hidden" | "hiddenAt">> = {};
        if (s.score !== null) {
          const outcomes = [...(st.outcomes ?? []), s.score].slice(-LEARNING_SETTINGS.successWindow);
          patch.languages = { [language]: { ...st, rating: learnerAfter, plays: st.plays + 1, lastPlayedAt: at, outcomes, ...(st.unconfirmed ? { unconfirmed: st.unconfirmed - 1 } : {}) } };
        }
        // Answering in a hidden language shows it again, rated round or not.
        if (learner.hidden?.includes(language)) {
          patch.hidden = learner.hidden.filter((x) => x !== language);
          patch.hiddenAt = { [language]: at };
        }
        if (Object.keys(patch).length) {
          await trx.step(() =>
            this.db.collection("learners").update(l._key, patch, { ifMatch: learner._rev, mergeObjects: true }),
          );
        }
        const saved = await trx.step(() => this.db.collection("attempts").save(attempt));
        await trx.commit();
        if (counted) await release(this.db, l._key, key, mask.id).catch(() => undefined); // It would end by itself.
        return {
          attempt: saved._key,
          exercise: key,
          maskId: mask.id,
          stored: store,
          verdict: s.verdict,
          score: s.score,
          solution: counted ? mask.answers[0] ?? null : null,
          learner: { before: st.rating, after: learnerAfter, weight },
          mask: { before: mask.rating, after: maskAfter },
        };
      } catch (err) {
        await trx.abort().catch(() => undefined);
        const num = (err as { errorNum?: number }).errorNum;
        // 1200: revision or write-write conflict; 1210: the exercise was created meanwhile. Recompute.
        if (num !== 1200 && num !== 1210) throw err;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
      }
    }
    // Not 409, which says the gap is no longer played: on a 5xx the browser keeps the answer and sends it
    // again, pages opened before this release included.
    throw new LearnError(503, "exercise is busy, try again");
  }

  /**
   * What a learner says is wrong with a round they finished (docs: "Saying what is wrong"). The reason
   * is kept with the attempt. A wrong translation changes nothing else. Any other reason fails the mask
   * at once: it is never played or re-created, even when the round had not stored it. When another learner
   * contested another mask of the item before, neither as `alternative`, the item itself is excluded: an
   * `itemExclusions` document, and the exercise leaves the draw. A lost round is taken back unless `keep`
   * is sent. The right to that is earned and counted in the front only (a decision the user took,
   * 2026-12-21): a scripted client can bypass it and exclude items for everyone, a risk accepted because
   * a contest can only remove exercises. Undoing an exclusion is a database edit for now.
   */
  async contest(l: LearnerDoc, attemptKey: string, body: ContestRequest): Promise<ContestResponse> {
    const reason = contestReason(body);
    if (!reason) throw new LearnError(400, `reason must be one of ${CONTEST_REASONS.join(", ")}`);
    if (!/^[0-9A-Za-z_-]{1,64}$/.test(attemptKey)) throw new LearnError(400, "invalid attempt key");
    const attempts = this.db.collection("attempts");
    for (let i = 0; i < 10; i++) {
      const a = (await attempts.document(attemptKey, { graceful: true })) as (AttemptDoc & { _rev: string }) | null;
      if (!a || a.learner !== l._key) throw new LearnError(404, "attempt not found");
      if (UNFINISHED.includes(a.verdict)) throw new LearnError(409, "only a finished round can be contested");
      if (a.verdict === "correct" && reason === "alternative") throw new LearnError(409, "the answer was accepted");
      if (a.contested) throw new LearnError(409, "this round was already contested");
      const learner = (await this.db.collection("learners").document(l._key)) as LearnerDoc & { _rev: string };
      const st = learner.languages[a.language];
      const at = now();
      try {
        if (reason === "translation") {
          await attempts.update(a._key, { contested: { scope: "none", reason, at, stands: true } }, { ifMatch: a._rev });
          return { scope: "none", learner: st?.rating ?? a.learnerAfter, takenBack: false };
        }
        const takenBack = a.verdict === "wrong" && a.score !== null && body.keep !== true;
        const ex = (await this.db.collection("exercises").document(a.exercise, { graceful: true })) as (ExerciseDoc & { _rev: string }) | null;
        const { item, text, masks } = await this.withMaskOf(a, ex);
        // Read after `ex`: a contest of another mask committed since then changes the exercise's
        // revision, so the write below fails and this is read again.
        const other = !SENTENCE_KEPT.includes(reason) && (await this.otherMaskUnfit(a));
        const { scope, rating, outcomes, exercise } = contestOutcome(a, { masks, excluded: ex?.excluded }, st, reason, other, takenBack);

        const write = ["exercises", "learners", "attempts", ...(scope === "item" ? ["itemExclusions"] : [])];
        const trx = await this.db.beginTransaction({ write });
        try {
          if (ex) {
            await trx.step(() => this.db.collection("exercises").update(ex._key, { ...exercise, updatedAt: at }, { ifMatch: ex._rev, mergeObjects: false }));
          } else {
            const doc: ExerciseDoc = { _key: a.exercise, item, language: a.language, text, ...exercise, plays: 0, createdAt: at, updatedAt: at };
            await trx.step(() => this.db.collection("exercises").save(doc));
          }
          if (st && takenBack) {
            await trx.step(() =>
              this.db.collection("learners").update(l._key, { languages: { [a.language]: { ...st, rating, undone: (st.undone ?? 0) + 1, ...(outcomes ? { outcomes } : {}) } } }, { ifMatch: learner._rev, mergeObjects: true }),
            );
          }
          await trx.step(() => attempts.update(a._key, { contested: { scope, reason, at, ...(takenBack ? {} : { stands: true }) } }, { ifMatch: a._rev }));
          if (scope === "item") {
            const doc: ItemExclusionDoc = { _key: a.exercise, item, language: a.language, attempt: a._key, learner: l._key, createdAt: at };
            await trx.step(() => this.db.collection("itemExclusions").save(doc, { overwriteMode: "ignore" }));
          }
          await trx.commit();
        } catch (err) {
          await trx.abort().catch(() => undefined);
          throw err;
        }
        return { scope, learner: rating, takenBack };
      } catch (err) {
        const num = (err as { errorNum?: number }).errorNum;
        // 1200: revision or write-write conflict; 1210: the exercise was created meanwhile. Recompute.
        if (num !== 1200 && num !== 1210) throw err;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
      }
    }
    throw new LearnError(409, "exercise is busy, try again");
  }

  /**
   * The masks of an attempt's exercise, with the one played. A gap found with the translation is not
   * stored: contested, it must be, or it could be made again.
   */
  private async withMaskOf(a: AttemptDoc, ex: ExerciseDoc | null): Promise<Pick<ExerciseDoc, "item" | "text" | "masks">> {
    if (ex?.masks.some((m) => m.id === a.mask)) return ex;
    const ref: ItemRef = ex?.item ?? { kind: a.exercise.startsWith("s:") ? "segment" : "entry", key: a.exercise.slice(2) };
    const source = await this.item(ref, { replaced: true });
    const text = ex?.text ?? source.text;
    const [, kind, start, end] = /^(.+):(\d+)-(\d+)$/.exec(a.mask) ?? [];
    const gap = { kind, start: Number(start), end: Number(end) } as MaskProposal;
    const check = checkProposal(text, a.language, gap);
    if (!check.ok) throw new LearnError(409, check.reason);
    const mask: Mask = { ...gap, id: a.mask, answers: check.answers, rating: a.maskBefore, plays: 0, correct: 0, draws: 1, state: "trial", createdAt: now() };
    return { item: ref, text, masks: [...(ex?.masks ?? []), mask] };
  }

  /**
   * Whether another learner contested another mask of the attempt's exercise against the sentence, old
   * values included. One person's reports never remove a sentence for everybody.
   */
  private async otherMaskUnfit(a: AttemptDoc): Promise<boolean> {
    const cur = await this.db.query(aql`
      FOR t IN attempts
        FILTER t.exercise == ${a.exercise} AND t.mask != ${a.mask} AND t.learner != ${a.learner}
        FILTER t.contested != null AND t.contested.reason NOT IN ${SENTENCE_KEPT}
        LIMIT 1
        RETURN 1`);
    return (await cur.all()).length > 0;
  }

  /** The settings the front and the docs show. */
  static settings() {
    return { algorithm: GLICKO2_VERSION, glicko2: GLICKO2, learning: LEARNING_SETTINGS };
  }
}
