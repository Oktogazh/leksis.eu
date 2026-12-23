// Simulated players and sentences, for the tests. The choice of the sentence and of the gap
// (`drawSentence`, `chooseGap`), the starts and the ratings are the shipped code; only the reads of
// `databaseSentences` are replayed over arrays.

import { newLearnerRating, newMaskRating, playRound2 } from "@leksis/glicko";
import { chooseGap, gapStart, gapStarts, inRange, isRejected, learnerTarget, LEARNING_SETTINGS as S, type Mask, type Rating } from "@leksis/types";
import { drawSentence, latelyIn, latelyKey, recentLimit, type Draw, type Drawn, type Sentences } from "./draw";
import { maskId, nextState, summarize } from "./masks";

export const TEXTS = [
  "Le marché ouvre tôt chaque samedi matin", "Nous avons marché longtemps dans la forêt",
  "Elle apprend la musique depuis son enfance", "Il faut fermer les fenêtres avant la pluie",
  "Cette rivière traverse trois petits villages", "On trouve ici des champignons en automne",
];

/** A small seeded generator, so the simulations give the same figures on every run. */
export function mulberry(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const gauss = (rng: () => number) => Math.sqrt(-2 * Math.log(1 - rng())) * Math.cos(2 * Math.PI * rng());
export const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** A mask, and how hard it truly is. */
export interface SimMask extends Mask {
  truth: number;
}
export interface SimSentence {
  key: string;
  text: string;
  difficulty: number | null;
  masks: SimMask[];
}

export const simMask = (r: number, start = 0, over: Partial<SimMask> = {}): SimMask => ({
  kind: "letter", start, end: start + 1, id: `letter:${start}-${start + 1}`, answers: ["x"], rating: { r, rd: 80, vol: 0.06 },
  plays: 10, correct: 0, draws: 0, relevance: 0, state: "proven", createdAt: "", truth: r, ...over,
});

/** A sentence that holds two well-known masks, truly spread over [from, to]. */
export function knownSentence(i: number, difficulty: number | null, rng: () => number, from = -300, to = 1500): SimSentence {
  const masks = [0, 1].map((k) => {
    const truth = from + rng() * (to - from);
    return simMask(truth + gauss(rng) * 60, 4 + k, { truth });
  });
  return { key: `known-${i}`, text: TEXTS[i % TEXTS.length]!, difficulty, masks };
}
export const freshSentence = (i: number, difficulty: number | null): SimSentence => ({ key: `fresh-${i}`, text: TEXTS[i % TEXTS.length]!, difficulty, masks: [] });

const exerciseOf = (s: SimSentence) => `s:${s.key}`;
const drawnOf = (s: SimSentence): Drawn => ({
  item: { kind: "segment", key: s.key, language: "fr", text: s.text, origin: null, difficulty: s.difficulty },
  exercise: s.masks.length === 0 ? null : {
    _key: exerciseOf(s), item: { kind: "segment", key: s.key }, language: "fr", text: s.text, masks: s.masks, ...summarize(s.masks), plays: 0, createdAt: "", updatedAt: "",
  },
});

/** What `databaseSentences` reads, over an array. */
export function arraySentences(world: SimSentence[], rng: () => number): Sentences {
  async function* sorted<K>(rows: { s: SimSentence; by: K }[], compare: (a: K, b: K) => number): AsyncGenerator<Drawn> {
    const shuffled = rows.map((r) => ({ ...r, at: rng() })).sort((a, b) => compare(a.by, b.by) || a.at - b.at);
    for (const { s } of shuffled) yield drawnOf(s);
  }
  const live = (s: SimSentence) => s.masks.filter((m) => !isRejected(m));
  const unplayed = (s: SimSentence, d: Draw) => live(s).filter((m) => !d.lately.includes(latelyKey(exerciseOf(s), m.id)));
  const starts = (s: SimSentence) => gapStarts(s.difficulty);
  return {
    known: (d) => sorted(world.flatMap((s) => {
      if (d.recent.includes(exerciseOf(s))) return [];
      const plays = unplayed(s, d).filter((m) => inRange(m.rating.r, d.target)).map((m) => m.plays);
      return plays.length ? [{ s, by: Math.max(...plays) }] : [];
    }), (a, b) => b - a),
    open: (d) => sorted(world.flatMap((s) => {
      const { low, high } = starts(s);
      if (d.recent.includes(exerciseOf(s)) || low - S.nearMask > d.target || d.target > high + S.nearMask) return [];
      return [{ s, by: live(s).filter((m) => inRange(m.rating.r, d.target)).length }];
    }), (a, b) => a - b),
    async *all(d) {
      const rows = world.map((s) => {
        const { low, high } = starts(s);
        const far = Math.min(Math.max(0, low - d.target, d.target - high), ...unplayed(s, d).map((m) => Math.abs(m.rating.r - d.target)));
        return { s, by: [d.recent.indexOf(exerciseOf(s)), far] as const };
      });
      for await (const x of sorted(rows, (a, b) => a[0] - b[0] || a[1] - b[1])) yield { ...x, recent: d.recent.includes(`s:${x.item.key}`) };
    },
  };
}

export interface Round {
  score: 0 | 1;
  /** The player's level before the round, and what the round gave them. */
  before: number;
  gain: number;
  sentence: string;
  mask: string;
  /** The gap was made for this round. */
  fresh: boolean;
  /** Its rating before the round, and how uncertain that was. */
  rated: number;
  ratedRd: number;
  rejected: boolean;
}
export interface Player {
  level: number;
  rating: Rating;
  outcomes: number[];
  recent: string[];
  lately: string[];
  log: Round[];
}
export const newPlayer = (level: number, over: Partial<Player> = {}): Player => ({ level, rating: newLearnerRating(), outcomes: [], recent: [], lately: [], log: [], ...over });

/** Players taking turns in one world. `reject`: the share of the lost rounds whose gap the player rejects. */
export async function play(players: Player[], world: SimSentence[], rounds: number, rng: () => number, reject = 0): Promise<void> {
  const from = arraySentences(world, rng);
  const byKey = new Map(world.map((s) => [s.key, s]));
  const limit = recentLimit(world.length);
  for (let n = 0; n < rounds; n++) for (const p of players) {
    const d: Draw = { target: learnerTarget(p.rating.r), recent: limit ? p.recent.slice(-limit) : [], lately: p.lately };
    const drawn = await drawSentence(from, d, rng);
    if (!drawn) throw new Error("the simulated corpus ran out");
    const sentence = byKey.get(drawn.item.key)!;
    const chosen = chooseGap(drawn.item, sentence.masks, d.target, latelyIn(d, drawn.item), rng)!;
    let mask: SimMask;
    if ("mask" in chosen) mask = chosen.mask;
    else {
      const start = gapStart(sentence.text, "fr", chosen.gap, sentence.difficulty)!;
      // The start is a guess: the truth lies around it.
      mask = simMask(start, 0, { ...chosen.gap, id: maskId(chosen.gap), rating: newMaskRating(start), plays: 0, state: "trial", truth: start + gauss(rng) * 150 });
      sentence.masks.push(mask);
    }
    const score = rng() < 1 / (1 + 10 ** ((mask.truth - p.level) / 400)) ? 1 : 0;
    const round = playRound2(p.rating, mask.rating, score, p.outcomes);
    const rejected = score === 0 && reject > 0 && rng() < reject;
    p.log.push({ score, before: p.rating.r, gain: round.learner.after.r - p.rating.r, sentence: sentence.key, mask: mask.id, fresh: "gap" in chosen, rated: mask.rating.r, ratedRd: mask.rating.rd, rejected });
    mask.rating = round.mask.after;
    mask.plays++;
    mask.state = rejected ? "failed" : nextState(mask);
    // A contest takes the round back.
    if (!rejected) {
      p.rating = round.learner.after;
      p.outcomes = [...p.outcomes, score].slice(-S.successWindow);
    }
    const key = exerciseOf(sentence);
    p.recent = [...p.recent.filter((k) => k !== key), key].slice(-S.recentWindow);
    p.lately = [...p.lately, latelyKey(key, mask.id)].slice(-S.maskWindow);
  }
}
