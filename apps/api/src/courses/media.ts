// Is a recording usable by the app's player? Asks its host for one byte, as a browser on
// leksis.eu would: the host must answer with that byte only (needed to jump to a second) and
// allow other sites to read the file.
//
// For the importer, run by a person. Not for a route: it fetches whatever address it is given.

import type { CourseContent } from "@leksis/types";

const ORIGIN = "https://leksis.eu";

/** Why a recording cannot be used, or null when it can. */
export async function mediaProblem(url: string, fetchFn: typeof fetch = fetch): Promise<string | null> {
  let r: Response;
  try {
    r = await fetchFn(url, { headers: { range: "bytes=0-0", origin: ORIGIN }, signal: AbortSignal.timeout(15_000) });
  } catch (err) {
    return `cannot be reached (${(err as Error).message})`;
  }
  // One byte was asked for: do not download a whole recording from a host that ignored it.
  await r.body?.cancel().catch(() => undefined);
  if (!r.ok) return `cannot be read (HTTP ${r.status})`;
  if (r.status !== 206) return "its host does not accept partial requests, so timecodes would not work";
  const allowed = r.headers.get("access-control-allow-origin");
  if (allowed !== "*" && allowed !== ORIGIN) return "its host does not allow other sites to read it (CORS)";
  return null;
}

/** Check every recording of a course, a few at a time. */
export async function mediaProblems(course: CourseContent, fetchFn: typeof fetch = fetch): Promise<string[]> {
  const queue = course.lessons.filter((l) => l.media);
  const problems = new Map<string, string>();
  const worker = async () => {
    for (let l = queue.shift(); l; l = queue.shift()) {
      const p = await mediaProblem(l.media!.url, fetchFn);
      if (p) problems.set(l.id, `lesson ${l.id}: ${l.media!.url} ${p}`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return course.lessons.flatMap((l) => problems.get(l.id) ?? []);
}
