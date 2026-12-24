// The keyboards of a language while they are edited: each is a name and a text, one line per row and a
// space between two keys, as the record writes them (packages/types/src/language.ts).

import { graphemes, isValidKeyboards, KEYBOARD_LIMITS as L, type LanguageKeyboard } from "@leksis/types";

export interface KeyboardDraft {
  id: number;
  name: string;
  text: string;
  /** As the record has it, with what this form does not know of it. */
  from?: LanguageKeyboard;
}

let ids = 0;
export const newKeyboard = (rows: readonly string[] = []): KeyboardDraft => ({ id: ++ids, name: "", text: rows.join("\n") });

/** What can be read of a record's `keyboards`, whatever its shape. */
export function keyboardDrafts(value: unknown): KeyboardDraft[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((k): k is Record<string, unknown> => typeof k === "object" && k !== null)
    .map((k) => {
      const rows = Array.isArray(k.rows) ? k.rows.filter((r): r is string => typeof r === "string") : [];
      const name = typeof k.name === "string" ? k.name : "";
      const whole: unknown[] = [k];
      return { ...newKeyboard(rows), name, ...(isValidKeyboards(whole) ? { from: whole[0]! } : {}) };
    });
}

/** The rows of a text, without the empty ones. A row left as it was is not touched; elsewhere any spaces separate two keys. */
export function rowsOf(draft: KeyboardDraft): string[][] {
  return draft.text
    .split("\n")
    .map((line) => (draft.from?.rows.includes(line) ? line.split(" ") : line.split(/\s+/).filter(Boolean)))
    .filter((row) => row.length > 0);
}

/** As the record writes it: left as it was, it is written the same, fields in their order. */
export function keyboardOf(draft: KeyboardDraft): LanguageKeyboard {
  const out: LanguageKeyboard = { ...draft.from, rows: rowsOf(draft).map((row) => row.join(" ")) };
  const name = draft.name.trim();
  if (draft.name === (out.name ?? "")) return out;
  if (name) out.name = name;
  else delete out.name;
  return out;
}

export type KeyboardProblem =
  | { problem: "nameTooLong"; max: number }
  | { problem: "noKey" }
  | { problem: "tooManyRows"; n: number; max: number }
  | { problem: "tooManyKeys"; row: number; n: number; max: number }
  | { problem: "keyTwice"; row: number; key: string }
  | { problem: "rowTooLong"; row: number };

const tooLong = (text: string, characters: number) => graphemes(text).length > characters || new TextEncoder().encode(text).length > L.bytes;

/** What the lexicon would refuse, row by row. */
export function keyboardProblems(draft: KeyboardDraft): KeyboardProblem[] {
  const rows = rowsOf(draft);
  const out: KeyboardProblem[] = [];
  if (tooLong(keyboardOf(draft).name ?? "", L.nameCharacters)) out.push({ problem: "nameTooLong", max: L.nameCharacters });
  if (!rows.length) out.push({ problem: "noKey" });
  if (rows.length > L.rows) out.push({ problem: "tooManyRows", n: rows.length, max: L.rows });
  rows.forEach((keys, i) => {
    const row = i + 1;
    if (keys.length > L.keys) out.push({ problem: "tooManyKeys", row, n: keys.length, max: L.keys });
    else if (tooLong(keys.join(" "), L.rowCharacters)) out.push({ problem: "rowTooLong", row });
    const twice = keys.find((k, j) => keys.indexOf(k) < j);
    if (twice !== undefined) out.push({ problem: "keyTwice", row, key: twice });
  });
  return out;
}
