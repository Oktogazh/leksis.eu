/** What happened: the system's own sheet took it, the address was copied, or the browser refused both. */
export type Shared = "sheet" | "copied" | "refused";

/** A title and an address, and nothing about who shares it. A sheet closed without choosing is not a failure. */
export async function share(title: string, path: string): Promise<Shared> {
  const url = new URL(path, window.location.origin).href;
  // Of a computer's browsers, some have a sheet too; a link to paste serves better there.
  if (typeof navigator.share === "function" && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title, url });
      return "sheet";
    } catch (err) {
      if ((err as Error).name === "AbortError") return "sheet";
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "refused";
  }
}
