// Pure mask logic (ADR-0022 §14, §16): grapheme positions, word boundaries, validation of a
// proposed mask against its item's text, answer checking and the mask life cycle. No database.

import { comparer } from "@leksis/glicko";
import {
  checkGap,
  gapStart,
  LEARNING_SETTINGS,
  MASK_KINDS,
  relevanceOf,
  type AttemptVerdict,
  type Mask,
  type MaskKind,
  type MaskProposal,
} from "@leksis/types";

export const maskId = (p: MaskProposal): string => `${p.kind}:${p.start}-${p.end}`;

export const isMaskKind = (v: unknown): v is MaskKind => typeof v === "string" && (MASK_KINDS as readonly string[]).includes(v);

/**
 * Validate a proposal against the text (the shared rule, `checkGap` in packages/types); on
 * success return the accepted answers. The kind must be the one the gap's shape gives.
 */
export function checkProposal(
  text: string,
  language: string,
  p: MaskProposal,
): { ok: true; answers: string[] } | { ok: false; reason: string } {
  if (!isMaskKind(p.kind)) return { ok: false, reason: "unknown mask kind" };
  const c = checkGap(text, language, p.start, p.end);
  if (!c.ok) return c;
  if (c.kind !== p.kind) return { ok: false, reason: `this gap is a ${c.kind}, not a ${p.kind}` };
  return { ok: true, answers: c.answers };
}

/** False for a stored mask the current rule no longer allows (it is then never played). */
export const fitsRules = (text: string, language: string, m: Pick<Mask, "start" | "end">): boolean =>
  checkGap(text, language, m.start, m.end).ok;

/**
 * Score an answer (ADR-0034; the steps since 2026-12-24, ADR-0022). `relevance` is what the round adds to the tally of
 * that name; a round won at once is counted in `correct` (`relevanceOf`):
 *  - right without the translation → 1;
 *  - missed or skipped without it, when there is one (`retry`) → "retry": nothing counted, it is shown and
 *    the learner tries again;
 *  - skipped, then right with the translation → a draw (null): ratings unchanged, relevance −1;
 *  - tried and wrong, then right with it → 0.5, half a win, relevance 0;
 *  - otherwise wrong → 0, and relevance +1 if the translation was shown (it tested knowledge).
 * `retry` undefined: a page opened before these steps. There, one grapheme off on the first try is "almost",
 * and right on the second one → 0.5.
 */
export function scoreAnswer(
  mask: Pick<Mask, "kind" | "answers">,
  answer: string,
  language: string,
  attempt: 1 | 2,
  hintShown: boolean,
  retry?: boolean,
  skipped = true,
): { verdict: AttemptVerdict; score: 1 | 0.5 | 0 | null; relevance: -1 | 0 | 1 } {
  const base = language.split("-")[0] ?? language;
  const c = comparer(answer, mask.answers, base, mask.kind !== "word-minus-first");
  if (c.juste) {
    if (hintShown) return attempt === 2 && !skipped ? { verdict: "correct", score: 0.5, relevance: 0 } : { verdict: "correct", score: null, relevance: -1 };
    return { verdict: "correct", score: attempt === 2 ? 0.5 : 1, relevance: 0 };
  }
  if (retry && attempt === 1 && !hintShown) return { verdict: "retry", score: null, relevance: 0 };
  if (retry === undefined && c.presque && attempt === 1 && !hintShown) return { verdict: "almost", score: null, relevance: 0 };
  return { verdict: "wrong", score: 0, relevance: hintShown ? 1 : 0 };
}

/** The mask's state after a round. A failed mask never comes back. */
export function nextState(m: Pick<Mask, "state" | "plays" | "draws" | "correct" | "relevance" | "rating">): Mask["state"] {
  const S = LEARNING_SETTINGS;
  if (m.state === "failed") return "failed";
  if (m.plays + m.draws >= S.failMinRounds && relevanceOf(m)! <= S.failRelevance) return "failed";
  if (m.state === "trial" && m.plays >= S.provenPlays && m.rating.rd <= S.provenRd) return "proven";
  return m.state;
}

/**
 * The masks with those nobody has played moved to the start their sentence's difficulty now gives;
 * null when none moves. A played mask keeps its rating: answers have moved it. So does one an older
 * rule made, never played any more.
 */
export function reseedUnplayed(text: string, language: string, masks: Mask[], difficulty: number): Mask[] | null {
  let moved = false;
  const out = masks.map((m) => {
    if (m.plays > 0 || m.state === "failed") return m;
    const r = gapStart(text, language, m, difficulty);
    if (r === null || m.rating.r === r) return m;
    moved = true;
    return { ...m, rating: { ...m.rating, r } };
  });
  return moved ? out : null;
}

/** Mean rating and RD of the playable masks, for the next-item draw. */
export function summarize(masks: Mask[]): { rating: number | null; rd: number | null } {
  const live = masks.filter((m) => m.state !== "failed");
  if (!live.length) return { rating: null, rd: null };
  const mean = (f: (m: Mask) => number) => live.reduce((a, m) => a + f(m), 0) / live.length;
  return { rating: mean((m) => m.rating.r), rd: mean((m) => m.rating.rd) };
}
