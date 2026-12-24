import { normalizeLanguageTag } from "@leksis/types";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { useSyncExternalStore } from "react";
import { localState, onLocalChange } from "./learn-client";
import { useExerciseLeft } from "./play-return";
import type { Place } from "./translate-next";
import { onTranslationsChange, settings } from "./translations";

/** Shown to somebody who chose nothing: more would push the field off a phone. */
const FEW = 3;

/** The languages chosen to help, else the interface's, those the person knows and their browser's. */
export function useHelp(): string[] {
  const { i18n } = useTranslation();
  const { profile } = useSession();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  const { help } = useSyncExternalStore(onTranslationsChange, settings);
  if (help) return help;
  const all = [i18n.language, ...(me?.known ?? []), ...(profile?.languages ?? []), ...navigator.languages.map((l) => l.split("-")[0]!)];
  return [...new Set(all.map(normalizeLanguageTag))].slice(0, FEW);
}

/** The same for one sentence: when an exercise was left for it, what was read beside it there comes first. */
export function useHelpFor(language: string, place: Place | null): string[] {
  const help = useHelp();
  const { exercise, near } = useExerciseLeft();
  const at = near && place && exercise?.place.corpus === place.corpus && exercise.place.address === place.address && exercise.place.language === language ? exercise.beside : null;
  return [...new Set([...(at ? [at] : []), ...help])].filter((l) => l !== language);
}
