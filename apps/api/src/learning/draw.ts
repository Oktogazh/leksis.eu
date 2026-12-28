// Which sentence comes next (ADR-0022, amendment "choosing the sentence"; docs "Which sentence comes
// next"). The order of the choice, whatever holds the sentences: the database (`databaseSentences`),
// or the arrays of the simulations.

import { aql, type Database } from "arangojs";
import { chooseGap, LEARNING_SETTINGS, sentenceTarget, UNFINISHED, type ChosenGap, type ExerciseDoc, type LearnItem, type LevelRange, type Mask } from "@leksis/types";

/**
 * The sentence `s`'s own rating (ADR-0027 §5, ADR-0028), null without one: from those who voted on the text shown, else from its
 * corpus. A sentence without one starts at the difficulty of its corpus's levels, if it has some (ADR-0050). The ratings of its gaps, which count before both, are read for themselves here.
 */
export const ownRating = aql`(s.current == true
  ? NOT_NULL(DOCUMENT("sentenceVersions", CONCAT_SEPARATOR(".", s.origin.corpus, s.language, s.origin.address)).difficulty, s.difficulty)
  : s.difficulty)`;

/** A sentence that may be drawn, with its exercise document when it has one. */
export interface Drawn {
  item: LearnItem;
  exercise: ExerciseDoc | null;
}

/** Who draws: the difficulty they aim at, and what they were given lately. */
export interface Draw {
  target: number;
  /** How much easier than usual the gap is to be (`easeOf`). */
  ease?: number;
  /** Exercise keys of the sentences not to give, oldest first. */
  recent: string[];
  /** The masks they played lately (`latelyKey`). */
  lately: string[];
  /** The gaps given to somebody else a moment ago, written the same way (`reservations.ts`). */
  reserved?: string[];
}

export const latelyKey = (exercise: string, mask: string): string => `${exercise}|${mask}`;

/** The sentences of a language, or of a course's lessons, in the orders the choice reads them. */
export interface Sentences {
  /** Those holding a relevant mask, reserved ones included, the most played mask first. */
  known(d: Draw): AsyncIterable<Drawn>;
  /** Those without a gap yet (rejected ones do not count) whose own rating suits the learner (`nearSentence`), the closest first. */
  rated(d: Draw): AsyncIterable<Drawn>;
  /** Those whose difficulty suits the learner, that of their corpus when nothing rates them, by how many masks in it they hold, never rejected: fewest first, then random. */
  open(d: Draw): AsyncIterable<Drawn>;
  /** All of them: the closest to the target first; then the recent ones, the one given longest ago first. */
  all(d: Draw): AsyncIterable<Drawn & { recent: boolean }>;
}

/** Sentences tried for a gap that suits the learner, and those compared when none has one. Each has to be cut into words. */
const TRIED = 200;
const COMPARED = 50;

/** The ids of the masks of this sentence that the learner played lately. */
export const latelyIn = (d: Pick<Draw, "lately">, item: LearnItem): string[] => of(item, d.lately);
const of = (item: LearnItem, keys: readonly string[]): string[] => {
  const prefix = latelyKey(`${item.kind === "segment" ? "s" : "e"}:${item.key}`, "");
  return keys.filter((k) => k.startsWith(prefix)).map((k) => k.slice(prefix.length));
};

/** How many sentences back one may not be given again, among `count`: half of them at most. */
export const recentLimit = (count: number): number => Math.min(LEARNING_SETTINGS.recentWindow, Math.floor(count / 2));

/** The sentence of a round, and its gap. */
export type DrawnRound = Drawn & { gap: ChosenGap<Mask> };

/**
 * The next sentence, and the gap to play in it (`chooseGap`): a sentence with a relevant gap, else one without a gap whose own
 * rating suits the learner (ADR-0028), else any that suits them, else the closest there is. A sentence that comes for a gap somebody
 * else is playing gives a new one: this is how gaps multiply where many people play (ADR-0047).
 */
export async function drawSentence(from: Sentences, d: Draw, rng: () => number = Math.random): Promise<DrawnRound | null> {
  const chosen = ({ item, exercise }: Drawn) => chooseGap(item, exercise?.masks ?? [], d.target, latelyIn(d, item), rng, of(item, d.reserved ?? []), d.ease);
  const known = from.known(d);
  const { nearMask, nearSentence } = LEARNING_SETTINGS;
  for (const s of [known, from.rated(d), from.open(d)]) {
    let tried = 0;
    for await (const x of s) {
      const gap = chosen(x);
      // The mask that put it among the known ones may be on a name, and then it is not the one played.
      if (gap && gap.far <= ("mask" in gap ? nearMask : nearSentence) && (s !== known || "mask" in gap || of(x.item, d.reserved ?? []).length)) return { ...x, gap };
      if (++tried >= TRIED) break;
    }
  }
  let best: DrawnRound | null = null;
  let seen = 0;
  for await (const { recent, ...x } of from.all(d)) {
    if (best && (recent || seen++ >= COMPARED)) break;
    const gap = chosen(x);
    if (gap && gap.far < (best?.gap.far ?? Infinity)) best = { ...x, gap };
    if (best && recent) break;
  }
  return best;
}

/** The corpora a draw reads, each with the difficulty of its sentences that nothing rates. */
export type Playable = ReadonlyMap<string, { levels: LevelRange | null; preset: number }>;

/**
 * The sentences of the database. `pool`: the exercise keys the draw is limited to, or null for
 * every corpus that is played (`corpora`). Every read is lazy: the choice mostly stops at the first.
 */
export function databaseSentences(db: Database, language: string, corpora: Playable, pool: string[] | null): Sentences & { count(): Promise<number> } {
  const { nearMask, nearSentence, recentWindow } = LEARNING_SETTINGS;
  const presets = Object.fromEntries([...corpora].map(([k, c]) => [k, c.preset]));
  /** Every playable sentence, as `s`, with its exercise `e` (null when it has none) and its key `k`. */
  const sentences = aql`
    FOR s IN segments
      FILTER s.language == ${language} AND s.current == true AND s.origin.corpus IN ${[...corpora.keys()]}
      LET k = CONCAT("s:", s._key)
      FILTER ${pool} == null OR k IN ${pool}
      LET e = DOCUMENT("exercises", k)
      FILTER e == null OR e.excluded != true
      LET own = ${ownRating}
      LET start = NOT_NULL(own, ${presets}[s.origin.corpus])`;
  const live = aql`(FOR m IN (e.masks || []) FILTER m.state != "failed" AND !(m.contested > 0) RETURN m)`;
  const item = aql`{ kind: "segment", key: s._key, language: s.language, text: s.text, difficulty: start,
                     origin: { corpus: s.origin.corpus, address: s.origin.address } }`;
  /** How far a new gap is from the target on average (`sentenceFar`). */
  const away = (target: number) => aql`ABS(start - ${sentenceTarget(target)})`;
  // Few sentences at a time: a language may hold thousands, and one is wanted.
  async function* read<T>(query: ReturnType<typeof aql>): AsyncGenerator<T> {
    const cursor = await db.query(query, { batchSize: 20 });
    try {
      while (cursor.hasNext) yield (await cursor.next()) as T;
    } finally {
      await cursor.kill().catch(() => undefined);
    }
  }
  return {
    async count() {
      const cursor = await db.query(aql`RETURN LENGTH(${sentences} LIMIT ${2 * recentWindow} RETURN 1)`);
      return ((await cursor.next()) as number | undefined) ?? 0;
    },
    known: ({ target, recent, lately }) => read(aql`${sentences}
      FILTER e != null AND k NOT IN ${recent}
      LET plays = MAX(FOR m IN ${live}
        FILTER ABS(m.rating.r - ${target}) <= ${nearMask} AND CONCAT(k, "|", m.id) NOT IN ${lately}
        RETURN m.plays)
      FILTER plays != null
      SORT plays DESC, RAND()
      RETURN { item: ${item}, exercise: e }`),
    rated: ({ target, recent }) => read(aql`${sentences}
      FILTER own != null AND ${away(target)} <= ${nearSentence} AND k NOT IN ${recent} AND LENGTH(${live}) == 0
      SORT ${away(target)}, RAND()
      RETURN { item: ${item}, exercise: e }`),
    open: ({ target, recent }) => read(aql`${sentences}
      FILTER k NOT IN ${recent}
      FILTER ${away(target)} <= ${nearSentence}
      LET near = LENGTH(FOR m IN ${live} FILTER ABS(m.rating.r - ${target}) <= ${nearMask} RETURN 1)
      SORT near, RAND()
      RETURN { item: ${item}, exercise: e }`),
    all: ({ target, recent, lately }) => read(aql`${sentences}
      LET seen = POSITION(${recent}, k, true)
      LET mask = MIN(FOR m IN ${live} FILTER CONCAT(k, "|", m.id) NOT IN ${lately} RETURN ABS(m.rating.r - ${target}))
      SORT seen, MIN([mask, ${away(target)}]), RAND()
      RETURN { item: ${item}, exercise: e, recent: seen >= 0 }`),
  };
}

/** The same with sentences not stored yet (the preview of a draft): nobody ever played them, so they have no exercise. */
export function withDrafts(from: Sentences, drafts: readonly LearnItem[]): Sentences {
  const fresh = drafts.map((item) => ({ item, exercise: null }));
  const seen = (d: Draw, { item }: Drawn) => d.recent.indexOf(`s:${item.key}`);
  const unseen = (d: Draw) => fresh.filter((x) => seen(d, x) < 0).sort(() => Math.random() - 0.5);
  return {
    known: (d) => from.known(d),
    // The drafts first: they are what the preview is for.
    async *rated(d) {
      yield* unseen(d);
      yield* from.rated(d);
    },
    async *open(d) {
      yield* unseen(d);
      yield* from.open(d);
    },
    async *all(d) {
      const all: Drawn[] = [...fresh];
      for await (const x of from.all(d)) all.push(x);
      yield* all.map((x) => ({ ...x, at: seen(d, x) })).sort((a, b) => a.at - b.at).map(({ at, ...x }) => ({ ...x, recent: at >= 0 }));
    },
  };
}

/** The masks a learner played lately in a language, from the attempts log. */
export async function playedLately(db: Database, learner: string, language: string): Promise<string[]> {
  const cursor = await db.query(aql`
    FOR a IN attempts
      FILTER a.learner == ${learner} AND a.language == ${language} AND a.verdict NOT IN ${UNFINISHED}
      SORT a.receivedAt DESC
      LIMIT ${LEARNING_SETTINGS.maskWindow}
      RETURN DISTINCT { exercise: a.exercise, mask: a.mask }`);
  return ((await cursor.all()) as { exercise: string; mask: Mask["id"] }[]).map((a) => latelyKey(a.exercise, a.mask));
}
