import { useEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, onLocalChange, playedLanguages } from "../lib/learn-client";
import { QuietSelect } from "./QuietSelect";

/**
 * The languages already practised, each with its rating, the most recent first: one click to
 * switch (Christmas plan, 2026-12-22). One row that scrolls sideways on a phone. Languages hidden
 * on the progress page are left out. Nothing is shown before the first rated round.
 *
 * `others`, on Play: the languages that can be played. A plus before the row opens them, and the
 * current language is always in the row, played or not.
 */
export function LanguageBar({ current, onSelect, others }: { current: string | null; onSelect: (language: string) => void; others?: string[] }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { me, secret, ratings } = useSyncExternalStore(onLocalChange, localState);
  const list = useRef<HTMLUListElement>(null);
  const active = useRef<HTMLLIElement>(null);

  useEffect(() => {
    // The view kept in this browser is shown until then, and offline. Without a session there is
    // nothing to fetch yet.
    if (localState().secret) fetchMe().catch(() => undefined);
  }, []);

  const played = secret && me ? playedLanguages(me).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")) : [];
  const rows = played.map((x) => ({ language: x.language, level: x.rating.r as number | undefined }));
  // Its level is known once a first exercise has come.
  if (others && current && !rows.some((x) => x.language === current)) rows.unshift({ language: current, level: ratings[current]?.r });
  const order = rows.map((x) => x.language).join(" ");

  useEffect(() => {
    // Scrolls the row alone: scrollIntoView would move the page too.
    const [ul, li] = [list.current, active.current];
    if (ul && li) ul.scrollTo({ left: li.offsetLeft - (ul.clientWidth - li.offsetWidth) / 2 });
  }, [current, order]);

  if (!rows.length && !others) return null;
  return (
    <nav aria-label={t("learn.barLabel")} className={others ? "mb-3 flex items-start gap-1.5" : "mb-5"}>
      {others && (
        <QuietSelect
          label={t("learn.addLanguage")}
          value={current ?? ""}
          onChange={onSelect}
          options={[...(current && others.includes(current) ? [] : [current ?? ""]), ...others].map((l) => ({ value: l, label: l && `${name(l)} · ${l}` }))}
          className="my-1 h-[2.125rem] w-[2.125rem] shrink-0 justify-center rounded-full border bg-surface text-xl leading-none text-primary hover:border-primary"
        >
          +
        </QuietSelect>
      )}
      <ul ref={list} className={`relative flex gap-2 overflow-x-auto py-1 sm:mx-0 sm:flex-wrap sm:px-0 ${others ? "-mr-4 min-w-0 flex-1 pl-0.5 pr-4" : "-mx-4 px-4"}`}>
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
                {x.level !== undefined && <span className="font-mono text-content">{Math.round(x.level)}</span>}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
