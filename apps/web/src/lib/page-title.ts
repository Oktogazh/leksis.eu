import { useEffect } from "react";

/** The title of a page, from its own name to its section's: "Rating · Docs · Leksis". */
export const pageTitle = (parts: readonly (string | null | undefined)[]): string =>
  [...new Set(parts.map((p) => p?.trim()).filter(Boolean)), "Leksis"].join(" · ");

/**
 * Name the browser's tab after the page. With nothing to say (still loading, or a page inside this
 * one speaks), it leaves the title alone. Leaving the page takes its title away.
 */
export function usePageTitle(...parts: (string | null | undefined)[]): void {
  const title = parts.some((p) => p?.trim()) ? pageTitle(parts) : null;
  useEffect(() => {
    if (title === null) return;
    document.title = title;
    return () => {
      document.title = "Leksis";
    };
  }, [title]);
}
