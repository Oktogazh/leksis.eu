import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { share, type Shared } from "../lib/share";

/** Share a plugin, a course or a lesson: the phone's own sheet, or else the link copied. `path`: where it leads. */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const { t } = useTranslation();
  const [done, setDone] = useState<Shared | null>(null);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => setDone(null), [path]);
  useEffect(() => {
    if (done === "refused") field.current?.select();
    if (done !== "copied") return;
    const timer = setTimeout(() => setDone(null), 4_000);
    return () => clearTimeout(timer);
  }, [done]);
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-x-3 gap-y-2">
      <button type="button" onClick={() => void share(title, path).then(setDone)} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm text-content hover:border-primary focus:outline-none focus-visible:ring-2">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" />
        </svg>
        {t("share.button")}
      </button>
      <span role="status" className="text-sm text-content-muted">
        {done === "copied" && t("share.copied")}
        {done === "refused" && t("share.refused")}
      </span>
      {/* 16 px: under that, iOS zooms into the page. */}
      {done === "refused" && <input ref={field} readOnly aria-label={t("share.link")} value={new URL(path, window.location.origin).href} onFocus={(e) => e.target.select()} className="w-72 min-w-0 max-w-full rounded-lg border bg-surface px-3 py-2 text-base text-content" />}
    </span>
  );
}
