// The public courses there are, so that Learn shows the ones in a language this person practises before they have added any
// (ADR-0052). Kept from one visit to the next: the menu does not change while the page opens.

import { useEffect, useMemo, useSyncExternalStore } from "react";
import type { PluginSummary } from "@leksis/types";
import { fetchPlugins, localState, onLocalChange, playedLanguages } from "./learn-client";
import { useAddedCourses } from "./use-courses";

export interface OpenCourse {
  plugin: string;
  /** As its author wrote it. */
  title: string;
  teaches: string;
  lessons: number;
}

const KEY = "leksis.courses.v1";
let list: readonly OpenCourse[] = [];
try {
  const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
  if (Array.isArray(kept)) list = kept as OpenCourse[];
} catch {
  // Asked again below.
}
let asked = false;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

export const openCourses = (plugins: readonly PluginSummary[]): OpenCourse[] =>
  plugins.flatMap((p) => (p.course && p.visibility === "public" ? [{ plugin: p.key, title: p.title, teaches: p.course.teaches, lessons: p.course.lessons }] : []));

/** Once per page. Without an answer, what was known before stays. */
function ask(): void {
  if (asked) return;
  asked = true;
  fetchPlugins().then(
    ({ plugins }) => {
      list = openCourses(plugins);
      try {
        localStorage.setItem(KEY, JSON.stringify(list));
      } catch {
        // Asked again on the next page.
      }
      listeners.forEach((f) => f());
    },
    () => void (asked = false),
  );
}

/** The courses that teach a language this person practises, or chose, and that they have not added. */
export function useSuggestedCourses(): OpenCourse[] {
  const all = useSyncExternalStore(subscribe, () => list);
  const { me, study, chosen } = useSyncExternalStore(onLocalChange, localState);
  const added = useAddedCourses();
  const own = [...new Set([...(study ? [study] : []), ...(chosen ?? []), ...(me ? playedLanguages(me).map((l) => l.language) : [])])].filter((l) => !me?.hidden?.includes(l)).join(" ");
  useEffect(() => {
    if (own) ask();
  }, [own]);
  return useMemo(() => all.filter((c) => own.split(" ").includes(c.teaches) && !added.includes(c.plugin)), [all, own, added]);
}

/** Whether Learn is in the menu: for people who added a course, or could add one in a language they practise. */
export function useLearnShown(): boolean {
  const added = useAddedCourses();
  return useSuggestedCourses().length > 0 || added.length > 0;
}
