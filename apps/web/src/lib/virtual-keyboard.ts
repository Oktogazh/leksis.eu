// The virtual keyboard hook of the play screen (ADR-0022 §14), ported from apps/elo-web.
//
// A layout is a list of rows, each a list of keys; a key may be several characters (Breton
// `c'h`). A language declares its own on its record (`keyboards`, src/lib/language-keyboards.ts). One that
// declares none gets the device's own keyboard.

import { useCallback, type RefObject } from "react";
import { flushSync } from "react-dom";
import { graphemes } from "@leksis/types";

export type KeyboardLayout = string[][];

/** The keyboard Play shows for a language: the first one its record declares. Leksis brings none of its own. */
export const shownKeyboard = (recordKeyboards?: KeyboardLayout[] | null): KeyboardLayout | null => recordKeyboards?.[0] ?? null;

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
  const layout = language ? shownKeyboard(opts.recordKeyboards) : null;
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
