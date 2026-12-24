// The on-screen keyboards a language's record declares (ADR-0022 §14), for Play. The AppView says
// which record is current; the record itself comes from its author's account.

import { useEffect, useState } from "react";
import { isValidKeyboards } from "@leksis/types";
import { fetchCurrentLanguageRecord } from "./api";
import { fetchLanguageRecord } from "./atproto-record";
import type { KeyboardLayout } from "./virtual-keyboard";

/** One read per language and visit. A failure is not kept, so that the next round tries again. */
const cache = new Map<string, Promise<KeyboardLayout[]>>();

/** Never rejects: without them the built-in keyboard serves, or the device's. */
export function fetchLanguageKeyboards(tag: string): Promise<KeyboardLayout[]> {
  const cached = cache.get(tag);
  if (cached) return cached;
  const pending = (async () => {
    const reference = await fetchCurrentLanguageRecord(tag);
    const keyboards = reference && (await fetchLanguageRecord(reference.recordURI))?.keyboards;
    return isValidKeyboards(keyboards) ? keyboards.map((k) => k.rows.map((row) => row.split(" "))) : [];
  })().catch((err: unknown) => {
    console.warn(`the keyboards of "${tag}" could not be read:`, err);
    cache.delete(tag);
    return [];
  });
  cache.set(tag, pending);
  return pending;
}

/** The keyboards declared for the language being typed; null until they are known. */
export function useLanguageKeyboards(language: string | null): KeyboardLayout[] | null {
  const [found, setFound] = useState<{ language: string; keyboards: KeyboardLayout[] } | null>(null);
  useEffect(() => {
    if (!language) return;
    let stale = false;
    void fetchLanguageKeyboards(language).then((keyboards) => !stale && setFound({ language, keyboards }));
    return () => {
      stale = true;
    };
  }, [language]);
  return found?.language === language ? found.keyboards : null;
}
