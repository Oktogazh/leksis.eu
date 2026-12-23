import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { LanguageView } from "@leksis/types";
import { touchScreen } from "../lib/device";
import { useLanguageName } from "../lib/language-names";
import { nameIn } from "../lib/language-search";
import { LanguageSearchBar } from "./LanguageSearchBar";

/** Rows for `LanguageSearchBar`, by code: each language named in itself, then in `locale` when that says more. */
export function languageRows(tags: readonly string[], locale: string, name: (tag: string) => string): LanguageView[] {
  return [...new Set(tags)].sort((a, b) => (a < b ? -1 : 1)).map((tag) => {
    const endonym = name(tag);
    const translated = nameIn(locale, tag);
    return { tag, endonym, ...(translated && translated.toLowerCase() !== endonym.toLowerCase() && { name: translated }) };
  });
}

/**
 * The dictionary's language search, opened from `button` on Play. Escape closes it; the caller gives
 * the focus back to `button`. `children`: choices that are not languages, above the search.
 */
export function LanguageChooser({ tags, button, onSelect, onClose, children }: {
  tags: readonly string[];
  button: RefObject<HTMLButtonElement>;
  onSelect: (tag: string) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  const { i18n } = useTranslation();
  const name = useLanguageName();
  const box = useRef<HTMLDivElement>(null);

  // On a touch screen the keyboard would cover the list: it opens when the field is touched.
  useEffect(() => {
    if (!touchScreen()) box.current?.querySelector("input")?.focus();
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.isComposing) return;
      // A menu or a window opened over the page has the focus, and its own Escape.
      const here = document.activeElement;
      if (here && here !== document.body && here !== button.current && !box.current?.contains(here)) return;
      e.preventDefault();
      onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [button, onClose]);

  return (
    // 16 px in the field: under that, iOS zooms into the page. Enter there must not send a form around it.
    <div
      ref={box}
      aria-live="off"
      onKeyDown={(e) => e.key === "Enter" && (e.target as Element).tagName === "INPUT" && e.preventDefault()}
      className="space-y-2 [&_input]:text-base [&_ul]:max-h-[55dvh]"
    >
      {children}
      <LanguageSearchBar languages={languageRows(tags, i18n.language, name)} onSelect={onSelect} limit={tags.length} />
    </div>
  );
}
