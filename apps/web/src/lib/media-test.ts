// Is a link usable as a lesson's recording? Tried here, in the browser, as learners will use it:
// the server must not fetch an address somebody typed.

import { isHttpsUrl, type LessonMedia } from "@leksis/types";

export type MediaFailure = "address" | "unplayable" | "noLength";
/** It plays, but its host does not allow everything the app needs. */
export type MediaWarning = "noPartial" | "noCors";
export type MediaTest = { media: LessonMedia; warning: MediaWarning | null } | { failure: MediaFailure };

const TIMEOUT_MS = 30_000;
const TYPES: Record<string, string> = {
  m4a: "audio/mp4", mp3: "audio/mpeg", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg", wav: "audio/wav", flac: "audio/flac", aac: "audio/aac",
  mp4: "video/mp4", m4v: "video/mp4", webm: "video/webm",
};

/** Its length and whether it has pictures, or null when it cannot be played. */
function open(url: string, signal: AbortSignal): Promise<{ duration: number; pictures: boolean } | null> {
  return new Promise((resolve) => {
    // A video element plays sound files too.
    const el = document.createElement("video");
    const end = (r: { duration: number; pictures: boolean } | null) => {
      el.onloadedmetadata = el.onerror = null;
      el.removeAttribute("src");
      el.load();
      resolve(r);
    };
    el.preload = "metadata";
    el.onloadedmetadata = () => end({ duration: el.duration, pictures: el.videoWidth > 0 });
    el.onerror = () => end(null);
    signal.addEventListener("abort", () => end(null));
    el.src = url;
  });
}

/** One byte asked of the host, as the importer does. */
async function askHost(url: string, signal: AbortSignal): Promise<{ warning: MediaWarning | null; type: string }> {
  try {
    const r = await fetch(url, { headers: { range: "bytes=0-0" }, credentials: "omit", cache: "no-store", signal });
    await r.body?.cancel().catch(() => undefined);
    return { warning: r.status === 206 ? null : "noPartial", type: (r.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase() };
  } catch {
    return { warning: "noCors", type: "" };
  }
}

export async function testMedia(url: string): Promise<MediaTest> {
  if (!isHttpsUrl(url)) return { failure: "address" };
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const [file, host] = await Promise.all([open(url, signal), askHost(url, signal)]);
  if (!file) return { failure: "unplayable" };
  if (!Number.isFinite(file.duration) || file.duration <= 0) return { failure: "noLength" };
  const extension = /\.([a-z0-9]+)$/i.exec(new URL(url).pathname)?.[1]?.toLowerCase() ?? "";
  const type = TYPES[extension] ?? (/^(audio|video)\/[a-z0-9.+-]+$/.test(host.type) ? host.type : file.pictures ? "video/mp4" : "audio/mpeg");
  return { media: { kind: "file", url, type, duration: Math.round(file.duration * 1000) / 1000 }, warning: host.warning };
}
