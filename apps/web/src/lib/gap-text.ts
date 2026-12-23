// The letters of a gap and of the word around it, as the sentence would write them.

import { graphemes } from "@leksis/types";

/** Asks the letter beside it for its joined form: a browser may not join letters across elements. */
export const ZWJ = "\u200D";

/** Scripts whose letters join and change shape with their neighbours. */
const JOINING = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Nko}\p{Script=Mongolian}\p{Script=Mandaic}\p{Script=Adlam}\p{Script=Hanifi_Rohingya}]/u;
export const joinsLetters = (text: string): boolean => JOINING.test(text);

/**
 * Arabic and N'Ko letters that join the one after them: all but these (Unicode's ArabicShaping,
 * joining types R and U: alef, dal, reh, waw, teh marbuta, hamza…). The other joining scripts are
 * left out: their letters join inside the gap, not across its edges.
 */
const JOINS_NEXT = /^(?![\u0621-\u0625\u0627\u0629\u062F-\u0632\u0648\u0671-\u0677\u0688-\u0699\u06C0\u06C3-\u06CB\u06CD\u06CF\u06D2\u06D3\u06D5\u06EE\u06EF\u0759-\u075B\u076B\u076C\u0771\u0773\u0774\u0778\u0779\u08AA-\u08AC\u08AE\u08B1\u08B2\u08B9])[\p{Script=Arabic}\p{Script=Nko}]/u;
/** Letters that join nothing before them. */
const ALONE = /^[\u0621\u0674]/u;

/** Whether two texts written one after the other join where they meet. */
export function joinAt(before: string, after: string): boolean {
  const last = graphemes(before).at(-1) ?? "";
  return JOINS_NEXT.test(last) && joinsLetters(after.slice(0, 1)) && !ALONE.test(after);
}

/** The letters in the gap (a space keeps its width), and how many places are left. */
export function gapPlaces(typed: string, slots: number): { letters: string[]; left: number } {
  const letters = graphemes(typed).map((g) => (/^\s$/u.test(g) ? "\u00A0" : g));
  return { letters, left: Math.max(0, slots - letters.length) };
}
