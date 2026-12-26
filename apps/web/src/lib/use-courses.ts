import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { CourseView } from "@leksis/types";
import { fetchCourse, knownCourse } from "./course-client";
import { addedCourses } from "./course-place";
import { errorText } from "./data-texts";
import { HttpError } from "./http-error";
import { localState, onLocalChange } from "./learn-client";

/** The plugins with lessons this person added, the one last opened first. Asks the server nothing. */
export function useAddedCourses(): string[] {
  const { me } = useSyncExternalStore(onLocalChange, localState);
  return useMemo(() => addedCourses(me), [me]);
}

export interface AddedCourse {
  plugin: string;
  /** Undefined while it is fetched, or when it could not be. */
  course: CourseView | undefined;
  error: string | undefined;
}

/** The same, with each course as published. Seen again after a night, the page knows the day has changed. */
export function useCourses(): AddedCourse[] {
  const added = useAddedCourses();
  const keys = [...added].sort().join(" ");
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Deleted by its owner (ADR-0046): nothing is left to show.
  const [gone, setGone] = useState<readonly string[]>([]);
  const [, refresh] = useState(0);

  useEffect(() => {
    let stale = false;
    for (const plugin of keys ? keys.split(" ") : []) {
      fetchCourse(plugin).then(
        () => !stale && refresh((n) => n + 1),
        (err: Error) => {
          if (stale) return;
          if (err instanceof HttpError && err.status === 404) setGone((g) => [...g, plugin]);
          else setErrors((e) => ({ ...e, [plugin]: errorText(err) }));
        },
      );
    }
    return () => {
      stale = true;
    };
  }, [keys]);

  useEffect(() => {
    const onShow = () => document.visibilityState === "visible" && refresh((n) => n + 1);
    document.addEventListener("visibilitychange", onShow);
    return () => document.removeEventListener("visibilitychange", onShow);
  }, []);

  return added.filter((plugin) => !gone.includes(plugin)).map((plugin) => ({ plugin, course: knownCourse(plugin), error: errors[plugin] }));
}
