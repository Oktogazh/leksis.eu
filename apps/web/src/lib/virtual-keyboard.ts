// The virtual keyboard hook of the play screen (ADR-0022 §14), ported from apps/elo-web.
//
// A layout is a list of rows, each a list of keys; a key may be several characters (Breton
// `c'h`). The plan gives languages a `keyboards[]` on their record; until the language record
// carries it, the built-in layouts below answer, and a language with none gets the device's
// own keyboard (or its IME, for scripts written without spaces such as Japanese and Chinese).

import { useCallback, type RefObject } from "react";
import { flushSync } from "react-dom";
import { graphemes } from "@leksis/types";

export type KeyboardLayout = string[][];

const BUILT_IN: Record<string, KeyboardLayout> = {
  uk: ["й ц у к е н г ш щ з х ї", "ф і в а п р о л д ж є", "ґ я ч с м и т ь б ю ' -"].map((r) => r.split(" ")),
  ru: ["й ц у к е н г ш щ з х ъ", "ф ы в а п р о л д ж э", "я ч с м и т ь б ю ё -"].map((r) => r.split(" ")),
  fr: ["é è ê ë à â ç î ï ô", "a z e r t y u i o p", "q s d f g h j k l m", "w x c v b n û ù œ ' -"].map((r) => r.split(" ")),
  br: ["c'h ch zh ñ ù ê é è ü ' -", "a z e r t y u i o p", "q s d f g h j k l m", "w x c v b n"].map((r) => r.split(" ")),
};

/** The layout for a language: the record's own keyboards first, then the built-in ones, by base subtag. */
export function keyboardFor(language: string, recordKeyboards?: KeyboardLayout[] | null): KeyboardLayout | null {
  if (recordKeyboards?.length) return recordKeyboards[0]!;
  return BUILT_IN[language] ?? BUILT_IN[language.split("-")[0] ?? ""] ?? null;
}

/**
 * Drive a text input from on-screen keys. The input keeps its caret (keys never take focus),
 * and while the virtual keyboard is shown the device keyboard stays closed (`inputMode="none"`).
 * A physical keyboard always works. The choice to show it is the caller's to keep.
 */
export function useVirtualKeyboard(
  language: string | null,
  input: RefObject<HTMLInputElement>,
  setValue: (v: string) => void,
  opts: { shown: boolean; onShownChange: (shown: boolean) => void; recordKeyboards?: KeyboardLayout[] | null },
) {
  const layout = language ? keyboardFor(language, opts.recordKeyboards) : null;
  const shown = opts.shown && layout !== null;
  const { onShownChange } = opts;

  const edit = useCallback(
    (text: string | null) => {
      const el = input.current;
      if (!el) return;
      const a = el.selectionStart ?? el.value.length;
      const b = el.selectionEnd ?? a;
      let head = el.value.slice(0, a);
      if (text === null) {
        // Delete one grapheme before the caret (or the selection).
        if (a === b) head = graphemes(head).slice(0, -1).join("");
      } else head += text;
      const value = head + el.value.slice(b);
      setValue(value);
      requestAnimationFrame(() => {
        el.focus({ preventScroll: true });
        el.setSelectionRange(head.length, head.length);
      });
    },
    [input, setValue],
  );

  /**
   * Swap the two keyboards, from a tap: the field takes its new `inputMode`, then the focus again,
   * within the tap, since a phone opens its keyboard only then. Leaving the field first also ends
   * a composition, whose letters are kept.
   */
  const setShown = useCallback(
    (v: boolean) => {
      input.current?.blur();
      flushSync(() => onShownChange(v));
      input.current?.focus({ preventScroll: true });
    },
    [input, onShownChange],
  );

  return {
    layout,
    shown,
    setShown,
    insert: (text: string) => edit(text),
    backspace: () => edit(null),
    /** For the input: keep the device keyboard closed while ours is shown. */
    inputMode: (shown ? "none" : "text") as "none" | "text",
  };
}
