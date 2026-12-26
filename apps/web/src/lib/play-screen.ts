// What the play screen decides from the round alone: its one button, and the size of the sentence.

import type { PluginSummary } from "@leksis/types";
import { graphemes } from "@leksis/types";

/** The button after the sentence: Check once every place of the gap is filled, Skip until then. */
export function roundAction(typed: string, slots: number): "check" | "skip" {
  return slots > 0 && graphemes(typed.replace(/\s/gu, "")).length >= slots ? "check" : "skip";
}

/** East Asian Width W/F ranges: glyphs drawn two columns wide. */
export const WIDE = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u;

/**
 * On a phone a long sentence is written smaller, so that it and its button stay above the
 * keyboard; so is one whose gap is long, to hold on one line of a 375 px screen. Every size stays at 18 px or more: under 16, iOS zooms into the field.
 */
export function sentenceSize(text: string, slots = 0): string {
  const columns = graphemes(text).reduce((n, g) => n + (WIDE.test(g) ? 2 : 1), 0);
  if (columns > 130 || slots > 20) return "text-lg leading-normal sm:text-2xl sm:leading-relaxed";
  if (columns > 70) return "text-xl leading-normal sm:text-2xl sm:leading-relaxed";
  return "text-2xl leading-relaxed";
}

/** Every language a plugin has something in. */
export function pluginLanguages(p: PluginSummary): string[] {
  return [...new Set([...p.corpora.flatMap((c) => c.languages), ...(p.course ? [p.course.teaches] : [])])];
}

/**
 * The language "Play" opens a plugin in: the one its course teaches; that of a corpus made for one language; else the one
 * practised now, or one played before, when the plugin has it. It can be changed there.
 */
export function languageToPlay(p: PluginSummary, study: string | null, played: readonly string[]): string | null {
  const has = new Set(p.corpora.flatMap((c) => c.languages));
  const source = p.corpora[0]?.sourceLanguage ?? null;
  const own = p.course?.teaches ?? (p.corpora.length === 1 && has.size <= 3 ? source : null);
  return [own, study, ...played, source].find((l): l is string => !!l && has.has(l)) ?? null;
}
