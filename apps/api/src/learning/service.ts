// Learning, server side (ADR-0022 §14–19): anonymous learners, the next-item draw, exercise
// documents (one per item, masks inside), the append-only attempts log and Glicko-2 ratings.
// Replaces apps/elo-api's service on the new data model; the front derives masks on the fly
// and the server checks them against the item's text.

import { createHash, randomBytes } from "node:crypto";
import { aql, type Database } from "arangojs";
import {
  choisir,
  GLICKO2,
  GLICKO2_VERSION,
  newLearnerRating,
  newMaskRating,
  playRound2,
  rdAfterAbsence2,
} from "@leksis/glicko";
import {
  HISTORY_POINTS,
  isValidLanguageTag,
  learnerTarget,
  LEARNING_SETTINGS,
  gapStart,
  gapStarts,
  normalizeLanguageTag,
  ownEntry,
  parseProgress,
  roundAim,
  type AttemptDoc,
  type AttemptRequest,
  type AttemptResponse,
  type ContestRequest,
  type ContestResponse,
  type ExerciseDoc,
  type ItemExclusionDoc,
  type ExerciseWriteResponse,
  type ItemRef,
  type LearnerCourse,
  type LearnerDoc,
  type LearnerLanguage,
  type LearnerSessionResponse,
  type LearnerView,
  type LearnItem,
  type Mask,
  type MaskProposal,
  type NextItemResponse,
  type ProgressResponse,
  type RatingHistoryResponse,
  type RatingPoint,
} from "@leksis/types";
import { courseAccess, practicePool } from "../courses/read";
import { contestOutcome, contestReason } from "./contest";
import { thinHistory } from "./history";
import { newPart, progressOf, takeUp } from "./progress";
import { checkProposal, fitsRules, maskId, nextState, scoreAnswer, summarize } from "./masks";

export class LearnError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const now = () => new Date().toISOString();
const lastOf = <T>(list: readonly T[], n: number): T[] => list.slice(Math.max(0, list.length - n));

/** Exercise key of an item: `s:{segment key}` or `e:{entryKey}`. */
export const exerciseKey = (item: ItemRef): string => `${item.kind === "segment" ? "s" : "e"}:${item.key}`;

const ITEM_KEY = /^[A-Za-z0-9_\-:.@()+,=;$!*'%]{1,254}$/;

/** A drawn sentence, with its exercise document when it has one. */
interface Drawn {
  item: LearnItem;
  exercise: ExerciseDoc | null;
}

/** The exercise keys a draw is limited to; null for every certified corpus. */
type Pool = string[] | null;

/** A list of language tags as sent by a client, normalized and without repeats. */
function languageList(value: unknown, name: string, max: number): string[] {
  if (!Array.isArray(value) || value.length > max || !value.every((t) => typeof t === "string" && isValidLanguageTag(normalizeLanguageTag(t))))
    throw new LearnError(400, `${name} must be an array of at most ${max} language tags`);
  return [...new Set((value as string[]).map(normalizeLanguageTag))];
}

export class LearningService {
  private certifiedCache: { at: number; corpora: string[] } | null = null;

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
    for (const [tag, v] of Object.entries(l.languages)) languages[tag] = { rating: v.rating, plays: v.plays, lastPlayedAt: v.lastPlayedAt };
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
      if (!ownEntry(l.courses, plugin)?.addedAt && (await courseAccess(this.db, plugin)) !== "open") closed.add(plugin);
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
    // A contested round was taken back: its rating never stood.
    const cursor = await this.db.query(aql`
      FOR a IN attempts
        FILTER a.learner == ${l._key} AND a.language == ${language} AND a.score != null AND a.contested == null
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
    if (!st.lastPlayedAt) return st;
    const days = (Date.now() - Date.parse(st.lastPlayedAt)) / 86_400_000;
    return { ...st, rating: { ...st.rating, rd: rdAfterAbsence2(st.rating, days) } };
  }

  // ---------------------------------------------------------------- items

  private async certifiedCorpora(): Promise<string[]> {
    if (this.certifiedCache && Date.now() - this.certifiedCache.at < 60_000) return this.certifiedCache.corpora;
    const cursor = await this.db.query(aql`FOR c IN corpora FILTER c.certified == true AND c.purpose != "reference" RETURN c._key`);
    const corpora = (await cursor.all()) as string[];
    this.certifiedCache = { at: Date.now(), corpora };
    return corpora;
  }

  /**
   * Load a playable item: a current segment of a certified corpus, or a current entry's headword.
   * `replaced`: also a sentence corrected since, for the round of someone who was playing it.
   */
  async item(ref: ItemRef, { replaced = false } = {}): Promise<LearnItem> {
    if (!ref || (ref.kind !== "segment" && ref.kind !== "entry") || typeof ref.key !== "string" || !ITEM_KEY.test(ref.key))
      throw new LearnError(400, "invalid item");
    if (ref.kind === "segment") {
      const s = (await this.db.collection("segments").document(ref.key, { graceful: true })) as {
        text: string; language: string; current: boolean; origin: { corpus: string; address: number }; difficulty?: number;
      } | null;
      if (!s || (!s.current && !replaced)) throw new LearnError(404, "segment not found");
      if (!(await this.certifiedCorpora()).includes(s.origin.corpus)) throw new LearnError(403, "segment is not in a certified corpus");
      return { kind: "segment", key: ref.key, language: s.language, text: s.text, origin: { corpus: s.origin.corpus, address: s.origin.address }, difficulty: s.difficulty };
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

  /**
   * An exercise holding a playable mask of this state near the target, drawn by the bell curve
   * of `choisir` on that mask's own rating (an exercise's mean says little about any one gap).
   */
  private async drawNear(state: "proven" | "trial", st: LearnerLanguage, language: string, target: number, pool: Pool, rng: () => number): Promise<Drawn | null> {
    const cursor = await this.db.query(aql`
      FOR e IN exercises
        FILTER e.language == ${language} AND e.rating != null AND e.excluded != true AND e._key NOT IN ${st.recent}
        FILTER ${pool} == null OR e._key IN ${pool}
        LET near = (FOR m IN e.masks
          FILTER m.state == ${state} AND ABS(m.rating.r - ${target}) <= ${LEARNING_SETTINGS.nearMask}
          SORT ABS(m.rating.r - ${target}) RETURN KEEP(m, "start", "end", "rating"))
        FILTER LENGTH(near) > 0
        SORT RAND() LIMIT 300
        RETURN { id: e._key, text: e.text, near }`);
    let candidates = ((await cursor.all()) as { id: string; text: string; near: Pick<Mask, "start" | "end" | "rating">[] }[]).map((c) => ({
      ...c, type: "segment", score: c.near[0]!.rating.r, rd: c.near[0]!.rating.rd,
    }));
    while (candidates.length) {
      const pick = choisir({ x: st.rating.r, rd: st.rating.rd, vues: st.recent }, candidates, () => "segment", rng, target);
      if (!pick) return null;
      // Masks made under an older rule are never played; an item may have left the corpora.
      const drawn = pick.near.some((m) => fitsRules(pick.text, language, m)) ? await this.drawn(pick.id) : null;
      if (drawn) return drawn;
      candidates = candidates.filter((c) => c !== pick);
    }
    return null;
  }

  /** Load a drawn exercise with its item; null when either is gone or no longer playable. */
  private async drawn(key: string): Promise<Drawn | null> {
    const exercise = (await this.db.collection("exercises").document(key, { graceful: true })) as ExerciseDoc | null;
    const item = exercise && (await this.item(exercise.item).catch(() => null));
    return item ? { item, exercise } : null;
  }

  /** A sentence with no exercise yet, preferring those whose new gaps would start near the target. */
  private async drawFresh(st: LearnerLanguage, language: string, target: number, pool: Pool): Promise<Drawn | null> {
    const ungraded = LEARNING_SETTINGS.ungraded;
    const { low, high } = gapStarts(0);
    const corpora = await this.certifiedCorpora();
    const cursor = await this.db.query(aql`
      FOR s IN segments
        FILTER s.language == ${language} AND s.current == true AND s.origin.corpus IN ${corpora}
        FILTER ${pool} == null OR (CONCAT("s:", s._key) IN ${pool} AND CONCAT("s:", s._key) NOT IN ${st.recent})
        FILTER DOCUMENT("exercises", CONCAT("s:", s._key)) == null
        LET low = NOT_NULL(s.difficulty, ${ungraded}) + ${low}
        LET high = NOT_NULL(s.difficulty, ${ungraded}) + ${high}
        SORT MAX([0, low - ${target}, ${target} - high]) + RAND() * 300
        LIMIT 1
        RETURN { kind: "segment", key: s._key, language: s.language, text: s.text, difficulty: s.difficulty,
                 origin: { corpus: s.origin.corpus, address: s.origin.address } }`);
    const item = (await cursor.next()) as LearnItem | undefined;
    return item ? { item, exercise: null } : null;
  }

  /**
   * Last resort, when no mask is near and every sentence has been opened: any exercise, played
   * with a new gap or its closest mask. Recent ones come back only when nothing else is left,
   * the one given longest ago first, so a small corpus never runs out.
   */
  private async drawAny(st: LearnerLanguage, language: string, target: number, pool: Pool, rng: () => number): Promise<Drawn | null> {
    const cursor = await this.db.query(aql`
      FOR e IN exercises
        FILTER e.language == ${language} AND e.rating != null AND e.excluded != true
        FILTER ${pool} == null OR e._key IN ${pool}
        LET seen = POSITION(${st.recent}, e._key, true)
        SORT seen, ABS(e.rating - ${target}) LIMIT 200
        RETURN { id: e._key, seen }`);
    const all = (await cursor.all()) as { id: string; seen: number }[];
    const unseen = all.filter((c) => c.seen < 0);
    if (unseen.length) unseen.unshift(...unseen.splice(Math.floor(rng() * unseen.length), 1));
    for (const c of [...unseen, ...all.filter((c) => c.seen >= 0)]) {
      const drawn = await this.drawn(c.id);
      if (drawn) return drawn;
    }
    return null;
  }

  /** The exercise keys of the sentences of the lessons this learner has done in a course they added. */
  private async coursePool(l: LearnerDoc, plugin: string, language: string): Promise<string[]> {
    const course = ownEntry(l.courses, plugin);
    if (!course?.addedAt) throw new LearnError(403, "add this course to practise its lessons");
    const done = Object.keys(course.lessons).filter((id) => course.lessons[id]!.doneAt !== null);
    if (!done.length) throw new LearnError(409, "no lesson of this course is finished yet");
    const found = await practicePool(this.db, plugin, done, await this.certifiedCorpora());
    if (!found) throw new LearnError(404, "course not found");
    if (found.teaches !== language) throw new LearnError(400, `this course teaches ${found.teaches}`);
    return found.segments.map((key) => exerciseKey({ kind: "segment", key }));
  }

  /**
   * The next sentence (docs "Which gap you play"). `measure`: a proven mask near the target,
   * else a trial one, else a fresh sentence. `calibrate` (a settled learner): a trial mask or a
   * fresh sentence. The browser then picks the gap with the same rules (`chooseGap`).
   * With `course`, among the sentences of the lessons done in it (ADR-0023 §5).
   */
  async next(l: LearnerDoc, language: string, hintLanguage: string | string[] | undefined, course?: string, rng: () => number = Math.random): Promise<NextItemResponse | null> {
    const st = this.languageState(l, language);
    const pool = course === undefined ? null : await this.coursePool(l, course, language);
    if (pool?.length === 0) return null;
    // Every sentence of a small pool comes round before any comes back, the near ones first: were
    // a choice left, those far from the learner's target would never be given.
    const among = pool ? { ...st, recent: lastOf(st.recent.filter((k) => pool.includes(k)), pool.length - 1) } : st;
    const target = learnerTarget(st.rating.r);
    const aim = roundAim(st.rating, st.outcomes, rng);
    const near = (state: "proven" | "trial") => () => this.drawNear(state, among, language, target, pool, rng);
    const fresh = () => this.drawFresh(among, language, target, pool);
    const order =
      aim === "measure" ? [near("proven"), near("trial"), fresh]
      : rng() < LEARNING_SETTINGS.freshShare ? [fresh, near("trial")]
      : [near("trial"), fresh];
    let found: Drawn | null = null;
    for (const draw of [...order, () => this.drawAny(among, language, target, pool, rng)]) {
      found = await draw();
      if (found) break;
    }
    if (!found) return null;
    const { item, exercise } = found;

    const key = exerciseKey(item);
    const nextRecent = [...st.recent.filter((k) => k !== key), key].slice(-LEARNING_SETTINGS.recentWindow);
    // Only `recent` is written here: the rating's absence growth is derived on read, never
    // stored, and a concurrent attempt's rating update must not be overwritten.
    const known = l.languages[language];
    await this.db.collection("learners").update(l._key, {
      languages: { [language]: known ? { recent: nextRecent } : { ...st, recent: nextRecent } },
    }, { mergeObjects: true });

    return {
      item,
      exercise,
      hint: await this.hint(item, hintLanguage),
      learner: { rating: st.rating, plays: st.plays },
      aim,
    };
  }

  // ---------------------------------------------------------------- exercises

  async getExercise(key: string): Promise<ExerciseDoc> {
    if (!ITEM_KEY.test(key)) throw new LearnError(400, "invalid exercise key");
    const doc = (await this.db.collection("exercises").document(key, { graceful: true })) as ExerciseDoc | null;
    if (!doc) throw new LearnError(404, "exercise not found");
    return doc;
  }

  /** Build the masks a proposal list adds to an exercise; never re-creates a present or failed mask. */
  private buildMasks(item: LearnItem, existing: Mask[], proposals: unknown): Pick<ExerciseWriteResponse, "skipped"> & { masks: Mask[] } {
    if (!Array.isArray(proposals) || proposals.length > 20) throw new LearnError(400, "masks must be an array of at most 20 proposals");
    const present = new Map(existing.map((m) => [m.id, m]));
    const masks: Mask[] = [];
    const skipped: ExerciseWriteResponse["skipped"] = [];
    for (const raw of proposals as MaskProposal[]) {
      const p: MaskProposal = { kind: raw?.kind, start: raw?.start, end: raw?.end };
      const id = maskId(p);
      const old = present.get(id);
      if (old) {
        skipped.push({ mask: p, reason: old.state === "failed" ? "failed before: not retried" : "already present" });
        continue;
      }
      if (existing.length + masks.length >= LEARNING_SETTINGS.maxMasks) {
        skipped.push({ mask: p, reason: "exercise is full" });
        continue;
      }
      const check = checkProposal(item.text, item.language, p);
      if (!check.ok) {
        skipped.push({ mask: p, reason: check.reason });
        continue;
      }
      const m: Mask = {
        ...p, id, answers: check.answers, rating: newMaskRating(gapStart(item.text, item.language, p, item.difficulty)!),
        plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: now(),
      };
      present.set(id, m);
      masks.push(m);
    }
    return { masks, skipped };
  }

  /** Create the item's exercise document, or add masks to it when it already exists. */
  async createExercise(ref: ItemRef, proposals: unknown): Promise<ExerciseWriteResponse & { created: boolean }> {
    const item = await this.item(ref);
    const key = exerciseKey(item);
    const { masks, skipped } = this.buildMasks(item, [], proposals);
    // An exercise with no mask would be out of the draw and block its item for good.
    const existing = (await this.db.collection("exercises").document(key, { graceful: true })) as ExerciseDoc | null;
    if (existing?.excluded) throw new LearnError(409, "this item was contested and is no longer played");
    if (!existing && !masks.length) {
      throw new LearnError(400, `no valid mask: ${skipped.map((x) => x.reason).join("; ") || "none proposed"}`);
    }
    const at = now();
    const doc: ExerciseDoc = {
      _key: key, item: { kind: item.kind, key: item.key }, language: item.language, text: item.text, masks,
      ...summarize(masks), plays: 0, createdAt: at, updatedAt: at,
    };
    try {
      await this.db.collection("exercises").save(doc);
      return { exercise: doc, added: masks.map((m) => m.id), skipped, created: true };
    } catch (err) {
      if ((err as { errorNum?: number }).errorNum !== 1210) throw err; // unique constraint: it exists
      return { ...(await this.addMasks(key, proposals)), created: false };
    }
  }

  async addMasks(key: string, proposals: unknown): Promise<ExerciseWriteResponse> {
    return this.withExercise(key, async (doc) => {
      if (doc.excluded) throw new LearnError(409, "this item was contested and is no longer played");
      const item = await this.item(doc.item);
      const { masks, skipped } = this.buildMasks({ ...item, text: doc.text }, doc.masks, proposals);
      const all = [...doc.masks, ...masks];
      return { patch: { masks: all, ...summarize(all) }, result: { added: masks.map((m) => m.id), skipped } };
    }).then(({ doc, result }) => ({ exercise: doc, ...result }));
  }

  /** Read-modify-write of one exercise document, guarded by its revision (retried on a race). */
  private async withExercise<T>(
    key: string,
    f: (doc: ExerciseDoc) => Promise<{ patch: Partial<ExerciseDoc>; result: T }>,
  ): Promise<{ doc: ExerciseDoc; result: T }> {
    const col = this.db.collection("exercises");
    for (let i = 0; i < 5; i++) {
      const doc = (await this.getExercise(key)) as ExerciseDoc & { _rev: string };
      const { patch, result } = await f(doc);
      const next = { ...doc, ...patch, updatedAt: now() };
      try {
        await col.update(key, { ...patch, updatedAt: next.updatedAt }, { ifMatch: doc._rev, mergeObjects: false });
        return { doc: next, result };
      } catch (err) {
        if ((err as { errorNum?: number }).errorNum !== 1200) throw err; // conflict: someone else wrote
      }
    }
    throw new LearnError(409, "exercise is busy, try again");
  }

  // ---------------------------------------------------------------- attempts

  /**
   * Score one answer and apply the round. The round is played on a stored mask (`exercise` +
   * `mask`) or on a new gap the browser drew (`item` + `proposal`, docs "Which gap you play"):
   * a new gap is checked here and stored only when the round is rated, so a gap found only with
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
            plays: 0, correct: 0, draws: 0, relevance: 0, state: "trial", createdAt: now(),
          };
          created = true;
        }
      } else {
        ex = (await this.getExercise(exerciseKeyIn)) as ExerciseDoc & { _rev: string };
        mask = ex.masks.find((m) => m.id === maskIdIn);
        if (!mask) throw new LearnError(404, "mask not found");
      }
      if (ex?.excluded) throw new LearnError(409, "this item was contested and is no longer played");
      if (mask.state === "failed") throw new LearnError(409, "mask has failed and is no longer played");
      const language = ex?.language ?? source!.language;
      const key = ex?._key ?? exerciseKey(source!);
      const learner = (await this.db.collection("learners").document(l._key)) as LearnerDoc & { _rev: string };
      const st = this.languageState(learner, language);

      const s = scoreAnswer(mask, answer, language, attemptNo, hintShown);
      let learnerAfter = st.rating;
      let maskAfter = mask.rating;
      let weight = 0;
      if (s.score !== null) {
        const round = playRound2(st.rating, mask.rating, s.score, st.outcomes);
        learnerAfter = round.learner.after;
        // A level taken up from an account is a claim: it moves no gap until some rounds confirm it.
        if (!st.unconfirmed) maskAfter = round.mask.after;
        weight = round.learner.weight;
      }
      const counted = s.verdict !== "almost";
      const updated: Mask = {
        ...mask,
        rating: maskAfter,
        plays: mask.plays + (s.score !== null ? 1 : 0),
        correct: mask.correct + (s.score === 1 ? 1 : 0),
        draws: mask.draws + (counted && s.score === null ? 1 : 0),
        relevance: mask.relevance + s.relevance,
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
        return {
          attempt: saved._key,
          exercise: key,
          maskId: mask.id,
          stored: store,
          verdict: s.verdict,
          score: s.score,
          solution: s.verdict === "almost" ? null : mask.answers[0] ?? null,
          learner: { before: st.rating, after: learnerAfter, weight },
          mask: { before: mask.rating, after: maskAfter, state: updated.state },
        };
      } catch (err) {
        await trx.abort().catch(() => undefined);
        const num = (err as { errorNum?: number }).errorNum;
        // 1200: revision or write-write conflict; 1210: the exercise was created meanwhile. Recompute.
        if (num !== 1200 && num !== 1210) throw err;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
      }
    }
    throw new LearnError(409, "exercise is busy, try again");
  }

  /**
   * Contest a round the learner lost (docs: "Contesting an exercise"). The round's rating change
   * is taken back for the learner, and the mask fails at once: it is never played or re-created.
   * When the reason is `unfit` and another mask of the item was contested as unfit before, the
   * item itself is excluded: an `itemExclusions` document, and the exercise leaves the draw. The
   * right to contest is earned and counted in the front only (CHANGELOG, "Learning, first field
   * report"; a decision the user took, 2026-12-21): a scripted client can bypass it and exclude
   * items for everyone, a risk accepted because a contest can only remove exercises. Undoing an
   * exclusion is a database edit for now.
   */
  async contest(l: LearnerDoc, attemptKey: string, body: ContestRequest): Promise<ContestResponse> {
    const reason = contestReason(body);
    if (!reason) throw new LearnError(400, "reason must be alternative or unfit");
    if (!/^[0-9A-Za-z_-]{1,64}$/.test(attemptKey)) throw new LearnError(400, "invalid attempt key");
    const attempts = this.db.collection("attempts");
    for (let i = 0; i < 10; i++) {
      const a = (await attempts.document(attemptKey, { graceful: true })) as (AttemptDoc & { _rev: string }) | null;
      if (!a || a.learner !== l._key) throw new LearnError(404, "attempt not found");
      if (a.verdict !== "wrong") throw new LearnError(409, "only a lost round can be contested");
      if (a.contested) throw new LearnError(409, "this round was already contested");
      const ex = (await this.getExercise(a.exercise)) as ExerciseDoc & { _rev: string };
      const learner = (await this.db.collection("learners").document(l._key)) as LearnerDoc & { _rev: string };
      const st = learner.languages[a.language];
      const at = now();

      // Read after `ex`: a contest of another mask committed since then changes the exercise's
      // revision, so the write below fails and this is read again.
      const { scope, rating, outcomes, exercise } = contestOutcome(a, ex, st, reason, reason === "unfit" && (await this.otherMaskUnfit(a)));
      const exPatch = { ...exercise, updatedAt: at };

      const write = ["exercises", "learners", "attempts", ...(scope === "item" ? ["itemExclusions"] : [])];
      const trx = await this.db.beginTransaction({ write });
      try {
        await trx.step(() => this.db.collection("exercises").update(ex._key, exPatch, { ifMatch: ex._rev, mergeObjects: false }));
        if (st && a.score !== null) {
          await trx.step(() =>
            this.db.collection("learners").update(l._key, { languages: { [a.language]: { ...st, rating, undone: (st.undone ?? 0) + 1, ...(outcomes ? { outcomes } : {}) } } }, { ifMatch: learner._rev, mergeObjects: true }),
          );
        }
        await trx.step(() => attempts.update(a._key, { contested: { scope, reason, at } }, { ifMatch: a._rev }));
        if (scope === "item") {
          const doc: ItemExclusionDoc = { _key: ex._key, item: ex.item, language: ex.language, attempt: a._key, learner: l._key, createdAt: at };
          await trx.step(() => this.db.collection("itemExclusions").save(doc, { overwriteMode: "ignore" }));
        }
        await trx.commit();
        return { scope, learner: rating };
      } catch (err) {
        await trx.abort().catch(() => undefined);
        if ((err as { errorNum?: number }).errorNum !== 1200) throw err;
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 40 * (i + 1)));
      }
    }
    throw new LearnError(409, "exercise is busy, try again");
  }

  /** Whether another mask of the attempt's exercise was contested as unfit, old values included. */
  private async otherMaskUnfit(a: AttemptDoc): Promise<boolean> {
    const cur = await this.db.query(aql`
      FOR t IN attempts
        FILTER t.exercise == ${a.exercise} AND t.mask != ${a.mask}
        FILTER t.contested != null AND t.contested.reason != "alternative"
        LIMIT 1
        RETURN 1`);
    return (await cur.all()).length > 0;
  }

  /** The settings the front and the docs show. */
  static settings() {
    return { algorithm: GLICKO2_VERSION, glicko2: GLICKO2, learning: LEARNING_SETTINGS };
  }
}
