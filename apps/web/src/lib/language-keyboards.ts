// The on-screen keyboards a language's record declares (ADR-0022 §14), for Play. The AppView says
// which record is current; the record itself comes from its author's account. The last one Play had of
// each language stays on the device, for playing offline.

import { useEffect, useMemo, useState } from "react";
import { isValidKeyboards, type LanguageKeyboard } from "@leksis/types";
import { fetchCurrentLanguageRecord } from "./api";
import { fetchLanguageRecord } from "./atproto-record";
import type { KeyboardLayout } from "./virtual-keyboard";

const STORAGE_KEY = "leksis.keyboards.v1";
/** Languages whose keyboard is kept, the last ones played. */
const KEPT = 10;

const layouts = (keyboards: readonly LanguageKeyboard[]): KeyboardLayout[] => keyboards.map((k) => k.rows.map((row) => row.split(" ")));

/** The rows of the keyboard Play shows, by language, the last one played at the end. */
function readKept(): Record<string, string[]> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Record<string, string[]> | null) ?? {};
  } catch {
    return {};
  }
}

function keptKeyboards(tag: string): KeyboardLayout[] {
  const keyboards = [{ rows: readKept()[tag] }];
  return isValidKeyboards(keyboards) ? layouts(keyboards) : [];
}

/** Keep the first of `keyboards`, the one Play shows; without any, the one kept goes. */
function keep(tag: string, keyboards: readonly LanguageKeyboard[]): void {
  const { [tag]: before, ...others } = readKept();
  if (!before && !keyboards.length) return;
  const all = [...Object.entries(others), ...(keyboards[0] ? [[tag, keyboards[0].rows] as const] : [])];
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(all.slice(-KEPT))));
  } catch {
    // Storage full or unavailable: only offline play is without it.
  }
}

/** One read per language and visit. A failure is not kept, so that the next round tries again. */
const cache = new Map<string, Promise<KeyboardLayout[]>>();

/** Never rejects: when they cannot be read, the one kept on the device serves, then the built-in one, or the device's. */
export function fetchLanguageKeyboards(tag: string): Promise<KeyboardLayout[]> {
  const cached = cache.get(tag);
  if (cached) return cached;
  const own = (): boolean => cache.get(tag) === pending;
  const pending: Promise<KeyboardLayout[]> = (async () => {
    const reference = await fetchCurrentLanguageRecord(tag);
    const record = reference && (await fetchLanguageRecord(reference.recordURI));
    if (reference && !record) throw new Error("the record cannot be read");
    const keyboards = record?.keyboards ?? [];
    if (!isValidKeyboards(keyboards)) throw new Error("they are not well formed");
    // Published from here meanwhile: that one is newer.
    if (!own()) return cache.get(tag) ?? [];
    keep(tag, keyboards);
    return layouts(keyboards);
  })().catch((err: unknown) => {
    console.warn(`the keyboards of "${tag}" could not be read:`, err);
    if (own()) cache.delete(tag);
    return keptKeyboards(tag);
  });
  cache.set(tag, pending);
  return pending;
}

/** Published from this page: Play has them at once, before the AppView does. */
export function keyboardsPublished(tag: string, keyboards: readonly LanguageKeyboard[]): void {
  cache.set(tag, Promise.resolve(layouts(keyboards)));
  // Only a language already played has one kept.
  if (readKept()[tag]) keep(tag, keyboards);
}

/** The keyboards declared for the language being typed: the one kept until they are read. */
export function useLanguageKeyboards(language: string | null): KeyboardLayout[] | null {
  const [found, setFound] = useState<{ language: string; keyboards: KeyboardLayout[] } | null>(null);
  const kept = useMemo(() => (language ? keptKeyboards(language) : null), [language]);
  useEffect(() => {
    if (!language) return;
    let stale = false;
    const read = () => void fetchLanguageKeyboards(language).then((keyboards) => !stale && setFound({ language, keyboards }));
    read();
    // Back online: it may have changed since it was kept.
    window.addEventListener("online", read);
    return () => {
      stale = true;
      window.removeEventListener("online", read);
    };
  }, [language]);
  return found?.language === language ? found.keyboards : kept;
}
