// Pure mask logic (ADR-0022 §14, §16): grapheme positions, word boundaries, validation of a
// proposed mask against its item's text, answer checking and the mask life cycle. No database.

import { comparer } from "@leksis/glicko";
import {
  LEARNING_SETTINGS,
  MASK_KINDS,
  type AttemptVerdict,
  type Mask,
  type MaskKind,
  type MaskProposal,
} from "@leksis/types";

const graphemeSegmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

/** The text's grapheme clusters with their UTF-16 offsets. */
export function graphemeSpans(text: string): { g: string; at: number }[] {
  return [...graphemeSegmenter.segment(text)].map((s) => ({ g: s.segment, at: s.index }));
}

/** Word-like runs of the text, as grapheme index ranges [start, end). Locale-aware (ICU), so
 *  scripts written without spaces (Japanese, Chinese) are segmented too. */
export function wordRanges(text: string, language: string): [number, number][] {
  const spans = graphemeSpans(text);
  const byOffset = new Map(spans.map((s, i) => [s.at, i]));
  let segmenter: Intl.Segmenter;
  try {
    segmenter = new Intl.Segmenter(language, { granularity: "word" });
  } catch {
    segmenter = new Intl.Segmenter(undefined, { granularity: "word" });
  }
  const out: [number, number][] = [];
  for (const w of segmenter.segment(text)) {
    if (!w.isWordLike) continue;
    const start = byOffset.get(w.index);
    const endOffset = w.index + w.segment.length;
    const end = endOffset >= text.length ? spans.length : byOffset.get(endOffset);
    // A word boundary that falls inside a grapheme cluster cannot be masked cleanly: skip it.
    if (start === undefined || end === undefined || end <= start) continue;
    out.push([start, end]);
  }
  return out;
}

export const maskId = (p: MaskProposal): string => `${p.kind}:${p.start}-${p.end}`;

export const isMaskKind = (v: unknown): v is MaskKind => typeof v === "string" && (MASK_KINDS as readonly string[]).includes(v);

/** Validate a proposal against the text; on success return the accepted answers. */
export function checkProposal(
  text: string,
  language: string,
  p: MaskProposal,
): { ok: true; answers: string[] } | { ok: false; reason: string } {
  if (!isMaskKind(p.kind)) return { ok: false, reason: "unknown mask kind" };
  if (!Number.isInteger(p.start) || !Number.isInteger(p.end)) return { ok: false, reason: "start and end must be integers" };
  const graphemes = graphemeSpans(text).map((s) => s.g);
  if (p.start < 0 || p.end > graphemes.length || p.start >= p.end) return { ok: false, reason: "range out of the text" };
  const word = wordRanges(text, language).find(([ws, we]) => ws <= p.start && p.end <= we);
  if (!word) return { ok: false, reason: "range is not inside one word" };
  const [ws, we] = word;
  const length = p.end - p.start;
  const wordLength = we - ws;
  if (wordLength < 2) return { ok: false, reason: "word too short to mask" };
  const hidden = graphemes.slice(p.start, p.end).join("");
  switch (p.kind) {
    case "word-minus-first":
      if (p.start !== ws + 1 || p.end !== we) return { ok: false, reason: "word-minus-first must hide a word after its first grapheme" };
      return { ok: true, answers: [hidden, graphemes.slice(ws, we).join("")] };
    case "word-part":
      if (length < 2) return { ok: false, reason: "word-part hides at least two graphemes" };
      // Strictly inside the word: a visible grapheme on each side, so the learner always knows
      // the hidden run neither starts nor ends the word.
      if (p.start <= ws || p.end >= we) return { ok: false, reason: "word-part must keep the word's first and last graphemes visible" };
      return { ok: true, answers: [hidden] };
    case "letter":
      if (length !== 1) return { ok: false, reason: "letter hides exactly one grapheme" };
      return { ok: true, answers: [hidden] };
  }
}

/** Starting difficulty of a new mask: the item's difficulty plus the kind's offset, or the kind's default. */
export function maskStart(kind: MaskKind, itemDifficulty: number | undefined): number {
  return typeof itemDifficulty === "number" && Number.isFinite(itemDifficulty)
    ? itemDifficulty + LEARNING_SETTINGS.maskOffset[kind]
    : LEARNING_SETTINGS.maskStart[kind];
}

/**
 * Score an answer (ADR-0021 "understand, not guess" scoring, kept):
 *  - right, first try, no translation shown → 1; right on the second try after "almost" → 0.5;
 *  - right only with the translation shown → a draw (null): ratings unchanged, relevance −1;
 *  - one grapheme off on the first try, no translation → "almost": nothing counted, try again;
 *  - otherwise wrong → 0, and relevance +1 if the translation was shown (it tested knowledge).
 */
export function scoreAnswer(
  mask: Pick<Mask, "kind" | "answers">,
  answer: string,
  language: string,
  attempt: 1 | 2,
  hintShown: boolean,
): { verdict: AttemptVerdict; score: 1 | 0.5 | 0 | null; relevance: -1 | 0 | 1 } {
  const base = language.split("-")[0] ?? language;
  const c = comparer(answer, mask.answers, base, mask.kind !== "word-minus-first");
  if (c.juste) {
    if (hintShown) return { verdict: "correct", score: null, relevance: -1 };
    return { verdict: "correct", score: attempt === 2 ? 0.5 : 1, relevance: 0 };
  }
  if (c.presque && attempt === 1 && !hintShown) return { verdict: "almost", score: null, relevance: 0 };
  return { verdict: "wrong", score: 0, relevance: hintShown ? 1 : 0 };
}

/** The mask's state after a round. A failed mask never comes back. */
export function nextState(m: Pick<Mask, "state" | "plays" | "draws" | "relevance" | "rating">): Mask["state"] {
  const S = LEARNING_SETTINGS;
  if (m.state === "failed") return "failed";
  if (m.plays + m.draws >= S.failMinRounds && m.relevance <= S.failRelevance) return "failed";
  if (m.state === "trial" && m.plays >= S.provenPlays && m.rating.rd <= S.provenRd) return "proven";
  return m.state;
}

/** Mean rating and RD of the playable masks, for the next-item draw. */
export function summarize(masks: Mask[]): { rating: number | null; rd: number | null } {
  const live = masks.filter((m) => m.state !== "failed");
  if (!live.length) return { rating: null, rd: null };
  const mean = (f: (m: Mask) => number) => live.reduce((a, m) => a + f(m), 0) / live.length;
  return { rating: mean((m) => m.rating.r), rd: mean((m) => m.rating.rd) };
}
