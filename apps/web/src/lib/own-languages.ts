import { useMemo, useSyncExternalStore } from "react";
import { normalizeLanguageTag, type EditionSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { localState, onLocalChange, playedLanguages } from "./learn-client";
import { onTranslationsChange, translations, translatedLanguages } from "./translations";

const MAX = 6;

/**
 * The person's languages, to show them first where a corpus has two hundred: those they translate
 * into, those of their settings, those they practise, those of their browser.
 */
export function useOwnLanguages(): string[] {
  const { profile } = useSession();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  useSyncExternalStore(onTranslationsChange, translations);
  const list = [
    ...translatedLanguages(),
    ...(profile?.languages ?? []),
    ...(me ? playedLanguages(me).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")).map((x) => x.language) : []),
    ...navigator.languages.map((l) => l.split("-")[0]!),
  ].map(normalizeLanguageTag);
  const key = [...new Set(list)].slice(0, MAX).join(" ");
  return useMemo(() => key.split(" ").filter(Boolean), [key]);
}

/** How far a language is: the sentences that have a text, to verify included. */
export function progressOf(e: EditionSummary): { done: number; total: number; share: number } {
  const done = e.counts.translated + e.counts.toVerify;
  const total = done + e.counts.toTranslate;
  // Never 100 % while a sentence is missing.
  return { done, total, share: total ? Math.min(done / total, done < total ? 0.999 : 1) : 1 };
}

/** What a corpus's page offers to do in a language, its own included: write what is missing, else judge what is to verify. */
export function workIn(e: EditionSummary | undefined): "write" | "judge" | null {
  if (!e || e.counts.toTranslate > 0) return "write";
  return e.counts.toVerify + (e.counts.disputed ?? 0) > 0 ? "judge" : null;
}

/**
 * How many sentences a corpus has: the fewest and the most a language needs. They differ where some are
 * left out for some languages (plural forms). Not the corpus's `addresses`, which count withdrawn ones too.
 */
export function sentenceRange(editions: readonly EditionSummary[]): { least: number; most: number } {
  const totals = editions.map((e) => progressOf(e).total);
  return totals.length ? { least: Math.min(...totals), most: Math.max(...totals) } : { least: 0, most: 0 };
}

/** `CC-BY-SA-4.0` as people know it, with its page. */
export function licenceName(licence: string): { name: string; url: string | null } {
  const m = /^CC-((?:BY|NC|SA|ND)(?:-(?:NC|SA|ND))*)-(\d\.\d)$/.exec(licence);
  return m ? { name: `CC ${m[1]} ${m[2]}`, url: `https://creativecommons.org/licenses/${m[1]!.toLowerCase()}/${m[2]}/` } : { name: licence, url: null };
}
