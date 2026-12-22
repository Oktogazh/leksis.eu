import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, onLocalChange, playedLanguages } from "../lib/learn-client";

/**
 * The languages already practised, each with its rating, the most recent first: one click to
 * switch (Christmas plan, 2026-12-22). One row that scrolls sideways on a phone. Languages hidden
 * on the progress page are left out. Nothing is shown before the first rated round.
 */
export function LanguageBar({ current, onSelect }: { current: string | null; onSelect: (language: string) => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { me, secret } = useSyncExternalStore(onLocalChange, localState);
  const list = useRef<HTMLUListElement>(null);
  const active = useRef<HTMLLIElement>(null);

  useEffect(() => {
    // The view kept in this browser is shown until then, and offline. Without a session there is
    // nothing to fetch yet.
    if (localState().secret) fetchMe().catch(() => undefined);
  }, []);

  const rows = secret && me ? playedLanguages(me).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")) : [];
  const order = rows.map((x) => x.language).join(" ");

  useEffect(() => {
    // Scrolls the row alone: scrollIntoView would move the page too.
    const [ul, li] = [list.current, active.current];
    if (ul && li) ul.scrollTo({ left: li.offsetLeft - (ul.clientWidth - li.offsetWidth) / 2 });
  }, [current, order]);

  if (!rows.length) return null;
  return (
    <nav aria-label={t("learn.barLabel")} className="mb-5">
      <ul ref={list} className="relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
        {rows.map((x) => {
          const selected = x.language === current;
          return (
            <li key={x.language} ref={selected ? active : undefined} className="shrink-0">
              <button
                type="button"
                aria-pressed={selected}
                onClick={() => onSelect(x.language)}
                className={`flex items-baseline gap-2 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-sm focus:outline-none focus:ring-2 ${
                  selected ? "border-primary bg-primary/10 font-medium text-content" : "bg-surface text-content-muted hover:border-primary hover:text-content"
                }`}
              >
                <bdi lang={x.language}>{name(x.language)}</bdi>
                <span className="font-mono text-content">{Math.round(x.rating.r)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
