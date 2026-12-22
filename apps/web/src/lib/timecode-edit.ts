// Writing a moment of the recording into a lesson's Markdown: the phrase selected becomes
// `[phrase](#59.3)`; a phrase that already has a moment gets the new one.

export interface TextEdit {
  from: number;
  to: number;
  insert: string;
}
export type TimecodeProblem = "noSelection" | "severalLines" | "otherLink";

const LINK = /!?\[(?:\\.|[^[\]\\])*\]\(([^()\s]*)\)/g;

/** A tenth of a second is as fine as a finger can be. Never after the end. */
export const roundSecond = (second: number, duration: number): number =>
  Math.max(0, Math.min(Math.round(second * 10), Math.floor(duration * 10)) / 10);

export function setTimecode(text: string, start: number, end: number, second: number): TextEdit | TimecodeProblem {
  let [from, to] = start <= end ? [start, end] : [end, start];
  while (from < to && /\s/.test(text[from]!)) from++;
  while (to > from && /\s/.test(text[to - 1]!)) to--;

  const links = [...text.matchAll(LINK)].map((m) => ({ from: m.index, to: m.index + m[0].length, href: m[1]! }));
  // A caret touches the link it is in; a selection, those it overlaps.
  const touched = links.filter((l) => (from === to ? l.from < from && from < l.to : l.from < to && from < l.to));
  if (touched.length > 1) return "otherLink";
  const [link] = touched;
  if (link) {
    // The selection may not say more than the link: which phrase would the moment be of?
    if (!/^#\d+(?:\.\d+)?$/.test(link.href) || from < link.from || to > link.to) return "otherLink";
    return { from: link.to - link.href.length - 1, to: link.to - 1, insert: `#${second}` };
  }
  const phrase = text.slice(from, to);
  if (!phrase) return "noSelection";
  const line = text.slice(text.lastIndexOf("\n", from - 1) + 1, from);
  if (phrase.includes("\n") || (/^\s*\|/.test(line) && phrase.includes("|"))) return "severalLines";
  if (/[[\]]/.test(phrase)) return "otherLink";
  return { from, to, insert: `[${phrase}](#${second})` };
}
