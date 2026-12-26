// The numbers of the docs: a `{{NAME.path}}` placeholder of a page is replaced by the value the code
// actually runs with, so the docs cannot drift from it. Also where a page holds LaTeX, which has double
// braces of its own.

import { GLICKO2, GLICKO2_VERSION } from "@leksis/glicko";
import { CHOICE, COURSE_FORMAT_VERSION, COURSE_LIMITS, DEFAULT_FREE_LESSONS, LEARNING_SETTINGS, LEADERBOARD, LESSON_NOTICE_HOUR, LISTENED_SHARE, MAX_MAINTAINERS, NOTICE_QUIET_DAYS, RATINGS, VOTES } from "@leksis/types";

/** Values a page may name; the draw settings keep their French names from `packages/glicko`. */
const SETTINGS: Record<string, unknown> = {
  CHOICE,
  GLICKO2,
  GLICKO2_VERSION,
  LEADERBOARD,
  LEARNING_SETTINGS,
  NOTICES: { hour: LESSON_NOTICE_HOUR, quietDays: NOTICE_QUIET_DAYS },
  PLUGINS: { maintainers: MAX_MAINTAINERS },
  RATINGS,
  VOTES,
  COURSE: { ...COURSE_LIMITS, free: DEFAULT_FREE_LESSONS, formatVersion: COURSE_FORMAT_VERSION, listenedPercent: Math.round(LISTENED_SHARE * 100) },
};

/** LaTeX within a line: `$…$`. */
export const INLINE_MATH = /\$([^$\n]+)\$/;
/** A block or a line of LaTeX (`math`), another block of code (`block`), or code within a line. */
const PARTS = new RegExp(`(?<math>^\`\`\`math\\n[\\s\\S]*?^\`\`\`$|${INLINE_MATH.source})|(?<block>^\`\`\`[\\s\\S]*?^\`\`\`$)|\`[^\`\\n]+\``, "gm");

export const hasEquations = (markdown: string): boolean => [...markdown.matchAll(PARTS)].some((m) => m.groups!.math !== undefined);

/** `0,06` in a French text; blocks of code keep their points. */
const written = (n: number, language: string): string =>
  language === "en" ? String(n) : n.toLocaleString(language, { useGrouping: false, maximumFractionDigits: 20 });
/** In LaTeX a comma is followed by a space unless it is in braces, and the braces around keep the number whole, after `^` say. */
const inMath = (n: number, language: string): string => `{${written(n, language).replace(",", "{,}")}}`;

const ANY = /\{\{([A-Za-z0-9_.-]+)\}\}/g;
/** In LaTeX, `{{a}}` is LaTeX: only a name in capitals with a path is a setting. */
const DOTTED = /\{\{([A-Z][A-Z0-9_]+\.[A-Za-z0-9_.-]+)\}\}/g;

/** Replace every `{{NAME.path}}` with its value; an unknown name is shown, loudly, as such. */
export function fillSettings(markdown: string, language = "en"): string {
  let out = "";
  let at = 0;
  for (const m of markdown.matchAll(PARTS)) {
    out += fill(markdown.slice(at, m.index), ANY, (n) => written(n, language));
    if (m.groups!.math !== undefined) out += fill(m[0], DOTTED, (n) => inMath(n, language));
    else out += fill(m[0], ANY, (n) => written(n, m.groups!.block === undefined ? language : "en"));
    at = m.index + m[0].length;
  }
  return out + fill(markdown.slice(at), ANY, (n) => written(n, language));
}

function fill(text: string, names: RegExp, write: (n: number) => string): string {
  return text.replace(names, (_, path: string) => {
    let v: unknown = SETTINGS;
    for (const k of path.split(".")) v = v !== null && typeof v === "object" ? (v as Record<string, unknown>)[k] : undefined;
    if (typeof v === "number") return write(v);
    if (typeof v === "string") return v;
    if (import.meta.env?.DEV) console.error(`docs: unknown setting {{${path}}}`);
    return names === DOTTED ? `\\text{unknown setting: ${path.replaceAll("_", "\\_")}}` : `⟨unknown setting: ${path}⟩`;
  });
}
