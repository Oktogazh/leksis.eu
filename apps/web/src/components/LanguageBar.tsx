import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { useTranslation } from "react-i18next";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, onLocalChange, playedLanguages } from "../lib/learn-client";
import { Level, MovedPoints, type Move } from "./LevelMoves";

/**
 * The languages already practised, each with its rating, the most recent first: one click to
 * switch (Christmas plan, 2026-12-22). One row that scrolls sideways on a phone. Languages hidden
 * on the progress page are left out. Nothing is shown before the first rated round.
 *
 * `picker`, on Play: a plus before the row opens the list of all languages, and is a cross while it
 * is open. The current language is then always in the row, played or not.
 */
export function LanguageBar({ current, onSelect, picker, only, among, scored = false }: {
  current: string | null;
  /** On Learn: the languages of the courses added, played or not. A single one needs no row. */
  only?: readonly string[];
  /** On Play within a plugin: the languages it has. The others are not offered. */
  among?: readonly string[];
  onSelect: (language: string) => void;
  /** An answer was just given: a level that changes now shows its points. One that changes with a login does not. */
  scored?: boolean;
  picker?: { open: boolean; onToggle: () => void; button: RefObject<HTMLButtonElement> };
}) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { me, secret, ratings } = useSyncExternalStore(onLocalChange, localState);
  const list = useRef<HTMLUListElement>(null);
  const active = useRef<HTMLLIElement>(null);
  const nav = useRef<HTMLElement>(null);
  const [move, setMove] = useState<Move | null>(null);
  /** The row scrolls, and would cut the points: they are drawn over it, where the number is. */
  const moved = (points: number, from: HTMLElement) => {
    const [a, b] = [from.getBoundingClientRect(), nav.current!.getBoundingClientRect()];
    setMove((m) => ({ id: (m?.id ?? 0) + 1, points, left: a.left - b.left + a.width / 2, top: a.top - b.top }));
  };

  useEffect(() => {
    // The view kept in this browser is shown until then, and offline. Without a session there is
    // nothing to fetch yet.
    if (localState().secret) fetchMe().catch(() => undefined);
  }, []);

  const played = secret && me ? playedLanguages(me).filter((x) => !among || among.includes(x.language)).sort((a, b) => (b.lastPlayedAt ?? "").localeCompare(a.lastPlayedAt ?? "")) : [];
  const all = played.map((x) => ({ language: x.language, level: x.rating.r as number | undefined }));
  const rows = only ? [...all.filter((x) => only.includes(x.language)), ...only.filter((l) => !all.some((x) => x.language === l)).map((language) => ({ language, level: undefined }))] : all;
  // Its level is known once a first exercise has come.
  if (picker && current && !rows.some((x) => x.language === current)) rows.unshift({ language: current, level: ratings[current]?.r });
  const order = rows.map((x) => x.language).join(" ");

  useEffect(() => {
    // Scrolls the row alone: scrollIntoView would move the page too.
    const [ul, li] = [list.current, active.current];
    if (ul && li) ul.scrollTo({ left: li.offsetLeft - (ul.clientWidth - li.offsetWidth) / 2 });
  }, [current, order]);

  if (!picker && rows.length < (only ? 2 : 1)) return null;
  return (
    <nav ref={nav} aria-label={t("learn.barLabel")} className={picker ? "relative mb-3 flex items-start gap-1.5" : "mb-5"}>
      {move && <MovedPoints key={move.id} move={move} onEnd={() => setMove(null)} />}
      {picker && (
        <button
          ref={picker.button}
          type="button"
          onClick={picker.onToggle}
          aria-label={t("learn.addLanguage")}
          title={t("learn.addLanguage")}
          aria-expanded={picker.open}
          className={`my-1 inline-flex h-[2.125rem] w-[2.125rem] shrink-0 items-center justify-center rounded-full border text-primary hover:border-primary focus:outline-none focus:ring-2 ${
            picker.open ? "border-primary bg-primary/10" : "bg-surface"
          }`}
        >
          {/* Drawn, not typed: a font places "+" and "×" off the middle of the circle. */}
          <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 ${picker.open ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
            <path d="M8 2.5v11M2.5 8h11" />
          </svg>
        </button>
      )}
      <ul ref={list} className={`relative flex gap-2 overflow-x-auto py-1 sm:mx-0 sm:flex-wrap sm:px-0 ${picker ? "-mr-4 min-w-0 flex-1 pl-0.5 pr-4" : "-mx-4 px-4"}`}>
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
                {x.level !== undefined && <Level value={Math.round(x.level)} onMove={scored && selected ? moved : undefined} />}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
