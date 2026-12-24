import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { EXERCISE_BOARDS, LEADERBOARD, LEADERBOARD_PERIODS, LEADERBOARDS, type Leaderboard, type LeaderboardFigure, type LeaderboardResponse, type OwnPlace, type OwnPlacesResponse } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { Chip, PlusChip } from "../components/Chips";
import { LanguageChooser } from "../components/LanguageChooser";
import { Link } from "../components/Link";
import { Segments } from "../components/Segments";
import { SentenceAuthor } from "../components/SentenceAuthor";
import { KNOWN_LANGUAGES } from "../lib/language-list";
import { useLanguageName } from "../lib/language-names";
import { fetchBoard, fetchOwnPlaces, joinLeaderboards, leaveLeaderboards } from "../lib/leaderboards";
import { useOwnLanguages } from "../lib/own-languages";
import { usePageTitle } from "../lib/page-title";
import { ALL_LANGUAGES, leaderboardsPath, navigateTo, progressPath, type LeaderboardsSection } from "../lib/routes";

/** What was read, and for which question: an answer to another one is never shown. */
type Read<T> = { of: string; is: T | "failed" };

/**
 * The leaderboards (drawing 7A, ADR-0030): one list at a time, chosen in a menu, by language and period. It holds only
 * the accounts that asked to appear. One's own row is always in view, and seen by oneself alone unless one appears.
 */
export function LeaderboardsPage({ section }: { section: LeaderboardsSection }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { agent, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { list, period } = section;
  const own = useOwnLanguages();
  /** In the order they had on arriving: a chip does not move once tapped. */
  const [before] = useState(own);
  const chosen = section.language ?? before[0] ?? ALL_LANGUAGES;
  const language = chosen === ALL_LANGUAGES ? null : chosen;
  const [picking, setPicking] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  usePageTitle(t("nav.leaderboards"));

  /** Raised to read everything again. */
  const [turn, setTurn] = useState(0);
  const again = useCallback(() => setTurn((n) => n + 1), []);
  const [board, setBoard] = useState<Read<LeaderboardResponse> | null>(null);
  const [mine, setMine] = useState<Read<OwnPlacesResponse | null> | null>(null);
  const boardOf = `${list} ${period} ${chosen} ${turn}`;
  const mineOf = `${did ?? ""} ${period} ${chosen} ${turn}`;
  useEffect(() => {
    let stale = false;
    const keep = (is: LeaderboardResponse | "failed") => !stale && setBoard({ of: boardOf, is });
    fetchBoard(list, period, language).then(keep, () => keep("failed"));
    return () => {
      stale = true;
    };
  }, [boardOf, list, period, language]);
  useEffect(() => {
    let stale = false;
    const keep = (is: OwnPlacesResponse | null | "failed") => !stale && setMine({ of: mineOf, is });
    fetchOwnPlaces(agent, period, language).then(keep, () => keep("failed"));
    return () => {
      stale = true;
    };
  }, [mineOf, agent, period, language]);
  const shown = board?.of === boardOf ? board.is : null;
  const places = mine?.of === mineOf ? mine.is : undefined;

  const go = (to: Partial<LeaderboardsSection>) => navigateTo(leaderboardsPath({ language: section.language, list, period, ...to }));
  const choose = (tag: string) => {
    setPicking(false);
    go({ language: tag });
  };
  const close = useCallback(() => {
    setPicking(false);
    plus.current?.focus({ preventScroll: true });
  }, []);

  const rows = shown && shown !== "failed" ? shown.rows : [];
  const listed = places && places !== "failed" ? places.listed : null;
  // Among the first ones, one's row is where it belongs; otherwise it comes last.
  const inside = did !== null && rows.some((r) => r.did === did);
  const place = places === "failed" || places === undefined ? undefined : (places?.places[list] ?? null);

  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-3 sm:px-6 sm:py-6">
      <div className="mb-4 flex items-center gap-2">
        <Link href={progressPath()} className="flex h-10 w-10 shrink-0 items-center rounded-lg focus:outline-none focus-visible:ring-2">
          <span aria-hidden className="text-2xl leading-none text-primary rtl:-scale-x-100">‹</span>
          <span className="sr-only">{t("nav.progress")}</span>
        </Link>
        <h1 className="min-w-0 flex-1 break-words text-center text-lg font-semibold text-content">{t("nav.leaderboards")}</h1>
        {/* As wide as the way back, so that the title is in the middle. */}
        <span aria-hidden className="w-10 shrink" />
      </div>

      <ul aria-label={t("translating.languages")} className="mb-3 flex flex-wrap items-center gap-2">
        {[...new Set([...before, ...own, ...(language ? [language] : [])])].map((l) => (
          <li key={l} className="min-w-0 max-w-full">
            <Chip here={l === language} onClick={() => choose(l)}>
              <bdi lang={l} className="min-w-0 break-words">{name(l)}</bdi>
            </Chip>
          </li>
        ))}
        <li>
          <Chip here={language === null} onClick={() => choose(ALL_LANGUAGES)}>{t("boards.all")}</Chip>
        </li>
        <li>
          <PlusChip label={t("boards.otherLanguage")} open={picking} onClick={() => (picking ? close() : setPicking(true))} button={plus} />
        </li>
      </ul>
      {picking && (
        <section className="mb-3 rounded-2xl border bg-surface p-4" aria-label={t("boards.otherLanguage")}>
          <LanguageChooser tags={[...own, ...KNOWN_LANGUAGES.keys()]} button={plus} onSelect={choose} onClose={close} />
        </section>
      )}

      {/* 16 px: under that, iOS zooms into the page. */}
      <select
        aria-label={t("boards.list")}
        value={list}
        onChange={(e) => go({ list: e.target.value as Leaderboard })}
        className="mb-2 w-full min-w-0 rounded-xl border bg-surface px-3 py-2.5 text-base text-content focus:outline-none focus-visible:ring-2"
      >
        {LEADERBOARDS.map((x) => (
          <option key={x} value={x}>{t(`boards.lists.${x}`)}</option>
        ))}
      </select>
      <Segments label={t("boards.period")} value={period} options={LEADERBOARD_PERIODS.map((value) => ({ value, name: t(`boards.periods.${value}`) }))} onChange={(p) => go({ period: p })} />
      <About list={list} language={language} from={shown && shown !== "failed" ? shown.from : undefined} />

      {/* Not `overflow-hidden`: one's row could no longer stay in view. */}
      <section aria-label={t(`boards.lists.${list}`)} aria-busy={shown === null} className="rounded-2xl border bg-surface">
        {shown === null && <p className="px-4 py-4 text-sm text-content-muted">{t("common.loading")}</p>}
        {shown === "failed" && <Failed text={t("translating.noConnection")} again={again} />}
        {shown && shown !== "failed" && (
          <>
            {!rows.length && <p className="px-4 py-4 text-sm text-content-muted">{t("boards.empty")}</p>}
            <ol className={`divide-y ${rows.length ? "[&>li:first-child]:rounded-t-2xl" : "border-t"}`}>
              {rows.map((r) => (
                <Row key={r.did} rank={r.rank} figure={r} list={list} all={language === null} own={r.did === did}>
                  {r.did === did ? t("boards.you") : <bdi><SentenceAuthor author={r.did} link /></bdi>}
                </Row>
              ))}
              {!inside && place !== undefined && (
                <Row rank={place?.rank ?? null} figure={place && place.rank !== null ? place : null} list={list} all={language === null} own>
                  {t("boards.you")}
                  <span className="block text-sm text-content-muted">
                    {!did && !EXERCISE_BOARDS.includes(list) ? (
                      <button type="button" onClick={() => requestLogin(t("boards.loginPlace"))} className="text-start text-primary hover:underline">{t("boards.loginPlace")}</button>
                    ) : (
                      <WhyThere place={place} listed={listed === true} />
                    )}
                  </span>
                </Row>
              )}
            </ol>
          </>
        )}
      </section>
      {places === "failed" && shown !== "failed" && <Failed text={t("boards.ownFailed")} again={again} />}

      <Appearing listed={listed} known={places !== undefined && places !== "failed"} onChanged={again} />
    </main>
  );
}

function Failed({ text, again }: { text: string; again: () => void }) {
  const { t } = useTranslation();
  return (
    <p role="alert" className="px-4 py-4 text-sm text-content">
      {text}{" "}
      <button type="button" onClick={again} className="text-primary hover:underline">{t("learn.retry")}</button>
    </p>
  );
}

/** Since when, and what the list cannot know. `from`: undefined as long as nothing was read. */
function About({ list, language, from }: { list: Leaderboard; language: string | null; from: string | null | undefined }) {
  const { t, i18n } = useTranslation();
  const day = (date: string) => new Intl.DateTimeFormat(i18n.language, { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
  const says = [
    from && t("boards.from", { date: day(from) }),
    EXERCISE_BOARDS.includes(list) && from !== undefined && (from === null || from < LEADERBOARD.since) && t("boards.since", { date: day(LEADERBOARD.since) }),
    list === "rating" && t("boards.sameToday"),
    list === "progress" && t("boards.enough", { needed: LEADERBOARD.progressExercises }),
    language === null && ["rating", "gap", "progress"].includes(list) && t("boards.best"),
  ].filter(Boolean);
  return <p className="my-3 text-sm text-content-muted">{says.join(" ")}</p>;
}

/** One's own row stays at the edge of the screen while the list goes by. */
function Row({ rank, figure, list, all, own, children }: { rank: number | null; figure: LeaderboardFigure | null; list: Leaderboard; all: boolean; own: boolean; children: ReactNode }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const number = (n: number, sign = false) => new Intl.NumberFormat(i18n.language, sign ? { signDisplay: "exceptZero" } : {}).format(n);
  const language = all ? figure?.language : null;
  const exercises = list === "exercises" ? null : figure?.exercises;
  return (
    <li aria-current={own || undefined} className={own ? "sticky bottom-0 top-0 bg-surface last:rounded-b-2xl" : ""}>
      <div className={`flex items-center gap-3 px-4 py-3 ${own ? "rounded-[inherit] bg-primary/10" : ""}`}>
        <span className="min-w-[2rem] shrink-0 font-mono text-content-muted">{rank !== null && number(rank)}</span>
        <div className="min-w-0 flex-1 break-words text-content">
          {children}
          {(language || exercises) && (
            <span className="block text-sm text-content-muted">
              {language && <bdi lang={language}>{name(language)}</bdi>}
              {language && exercises ? " · " : ""}
              {!!exercises && t("boards.exercises", { count: exercises, n: number(exercises) })}
            </span>
          )}
        </div>
        {figure && <span className="shrink-0 font-mono text-content">{number(figure.value, list === "progress")}</span>}
      </div>
    </li>
  );
}

/** Under "You": why there is no place, or who sees it. */
function WhyThere({ place, listed }: { place: OwnPlace | null; listed: boolean }) {
  const { t } = useTranslation();
  if (!place || (place.rank === null && place.why === "none")) return <>{t("boards.why.none")}</>;
  if (place.rank === null) {
    if (place.why === "few") return <>{t("boards.why.few", { done: place.exercises, needed: LEADERBOARD.progressExercises })}</>;
    return <>{t(place.why === "unsettled" ? "boards.why.unsettled" : "boards.why.noGain")}</>;
  }
  if (place.hidden) return <>{t("boards.hidden")}</>;
  return listed ? null : <>{t("boards.onlyYou")}</>;
}

/** The choice to appear, or to stop. Nothing is ever chosen for anybody. */
function Appearing({ listed, known, onChanged }: { listed: boolean | null; known: boolean; onChanged: () => void }) {
  const { t } = useTranslation();
  const { agent, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const box = useRef<HTMLElement>(null);
  const [busy, setBusy] = useState(false);
  /** What was asked for without an answer. It may have arrived all the same: what is read next tells. */
  const [unsure, setUnsure] = useState<boolean | null>(null);
  /** What was last known: it stays in view while the lists are read again. */
  const [last, setLast] = useState<{ did: string | null; listed: boolean | null } | null>(null);
  useEffect(() => {
    if (known) setLast({ did, listed });
  }, [known, did, listed]);
  const now = known ? listed : last?.did === did ? last.listed : null;

  const change = async (join: boolean) => {
    if (!agent || busy) return;
    setBusy(true);
    setUnsure(null);
    try {
      await (join ? joinLeaderboards(agent) : leaveLeaderboards(agent));
      setLast({ did, listed: join });
      // The button pressed is gone.
      box.current?.focus({ preventScroll: true });
    } catch {
      setUnsure(join);
    }
    setBusy(false);
    onChanged();
  };
  if (did && now === null) return null;
  const button = "mt-3 rounded-lg px-4 py-2 text-sm font-medium disabled:opacity-60";
  const plain = `${button} border text-content hover:border-primary`;
  return (
    <section ref={box} tabIndex={-1} aria-labelledby="appearing" className="mt-4 rounded-2xl border bg-surface px-4 py-4 focus:outline-none">
      <h2 id="appearing" className="font-semibold text-content">{t(now ? "boards.listed.title" : "boards.ask.title")}</h2>
      {now ? (
        <p className="mt-1 text-sm text-content-muted">{t("boards.listed.text")}</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-content-muted">{t("boards.ask.text")}</p>
          <p className="mt-1 text-sm text-content">{t("boards.ask.public")}</p>
          <p className="mt-1 text-sm text-content-muted">{t("boards.ask.leave")}</p>
        </>
      )}
      {!did ? (
        <button type="button" onClick={() => requestLogin(t("boards.ask.loginReason"))} className={plain}>{t("auth.logIn")}</button>
      ) : now ? (
        <button type="button" disabled={busy} onClick={() => void change(false)} className={plain}>{t("boards.listed.stop")}</button>
      ) : (
        <button type="button" disabled={busy} onClick={() => void change(true)} className={`${button} bg-primary text-primary-fg hover:bg-primary-hover`}>{t("boards.ask.agree")}</button>
      )}
      {unsure !== null && unsure !== now && <p role="alert" className="mt-2 text-sm text-danger">{t(now ? "boards.listed.failed" : "boards.ask.failed")}</p>}
    </section>
  );
}
