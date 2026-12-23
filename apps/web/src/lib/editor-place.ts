// Where the owner of a course was in the editor when they opened the learners' view, to find it again
// on the way back. In the memory of the page: a reload starts from the top.

import { useLayoutEffect, useState, type RefObject } from "react";
import { fieldsKey, lessonKey } from "./editor-client";

interface Place {
  /** The text language being edited. */
  language: string;
  /** What a narrow screen shows of a lesson. */
  pane?: "write" | "preview";
  scroll: number;
  text?: { scroll: number; from: number; to: number };
}
const places = new Map<string, Place>();

export const placeKey = (did: string, plugin: string, lesson: string | null): string => (lesson === null ? fieldsKey(did, plugin) : lessonKey(did, plugin, lesson));

/** `back`: the place left, once. `leave`: note the present one. */
export function useEditorPlace(key: string, area?: RefObject<HTMLTextAreaElement>): { back: Place | undefined; leave: (language: string, pane?: Place["pane"]) => void } {
  const [back] = useState(() => places.get(key));
  useLayoutEffect(() => {
    if (!back) return;
    places.delete(key);
    window.scrollTo(0, back.scroll);
    const el = area?.current;
    if (!el || !back.text) return;
    el.setSelectionRange(back.text.from, back.text.to);
    el.scrollTop = back.text.scroll;
  }, [back, key, area]);
  return {
    back,
    leave: (language, pane) => {
      const el = area?.current;
      places.set(key, { language, pane, scroll: window.scrollY, ...(el ? { text: { scroll: el.scrollTop, from: el.selectionStart, to: el.selectionEnd } } : {}) });
    },
  };
}
