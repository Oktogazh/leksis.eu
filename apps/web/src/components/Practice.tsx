import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { practiceDate, practiceLevel, practiceStreak, practiceWeeks, shiftPracticeDate, type PracticeDay, type PracticeDays } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { docsPath } from "../lib/routes";
import { onPracticeChange, practiceView } from "../lib/practice";
import { Link } from "./Link";

const usePractice = () => useSyncExternalStore(onPracticeChange, practiceView);

/** The learner's day, kept right on a page left open past midnight. */
function useToday(): string {
  const [today, setToday] = useState(() => practiceDate(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      clearTimeout(timer);
      const now = new Date();
      setToday(practiceDate(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(look, midnight.getTime() - now.getTime() + 500);
    };
    look();
    // Timers stop while a computer sleeps.
    document.addEventListener("visibilitychange", look);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, []);
  return today;
}

/** The practice part of the progress page: streak, grid, and where the days are kept. */
export function PracticeSection() {
  const { t } = useTranslation();
  const { days } = usePractice();
  const today = useToday();
  const weeks = useMemo(() => practiceWeeks(today), [today]);
  const streak = practiceStreak(days, today);
  const total = weeks.flat().filter((d) => practiceLevel(days[d]) > 0).length;

  return (
    <section aria-labelledby="practice-title" className="mt-5 rounded-2xl border bg-surface p-4">
      <h2 id="practice-title" className="text-sm font-semibold text-content">
        {t("practice.title")}
      </h2>
      <p className="mt-1 text-sm text-content-muted">
        {streak.days > 0 && <span className="mr-2 text-2xl font-semibold text-content">{t("practice.streak", { count: streak.days })}</span>}
        {streak.days > 0 && !streak.today && <span className="mr-2">{t("practice.streakToday")}</span>}
        {t("practice.total", { count: total })}
      </p>
      <Grid days={days} weeks={weeks} today={today} />
      <div className="mt-4 border-t pt-3">
        <Place />
      </div>
    </section>
  );
}

const FILL = ["border border-content/15 bg-surface-muted", "bg-primary/40", "bg-primary"] as const;
const ROWS = [0, 1, 2, 3, 4, 5, 6];

/** One square per day, one column per week. The arrow keys move from day to day. */
function Grid({ days, weeks, today }: { days: PracticeDays; weeks: string[][]; today: string }) {
  const { t, i18n } = useTranslation();
  const [chosen, setChosen] = useState<string | null>(null);
  const first = weeks[0]![0]!;
  const day = chosen !== null && chosen >= first ? chosen : today;
  const scroller = useRef<HTMLDivElement>(null);
  const cells = useRef(new Map<string, HTMLTableCellElement>());

  // On a narrow screen the year scrolls inside its own frame, from the latest weeks.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [today]);

  const format = useMemo(() => {
    const of = (options: Intl.DateTimeFormatOptions) => {
      const f = new Intl.DateTimeFormat(i18n.language, { ...options, timeZone: "UTC" });
      return (d: string) => f.format(new Date(`${d}T00:00:00Z`));
    };
    return { full: of({ dateStyle: "full" }), month: of({ month: "short" }), weekday: of({ weekday: "short" }), weekdayLong: of({ weekday: "long" }) };
  }, [i18n.language]);

  const what = (d: PracticeDay | undefined): string => {
    if (!practiceLevel(d)) return t("practice.nothing");
    const listened = d!.lessons.filter((l) => l.listened).length;
    return [
      d!.rounds > 0 && t("practice.rounds", { count: d!.rounds }),
      d!.lessons.length > 0 && t("practice.opened", { count: d!.lessons.length }),
      listened > 0 && t("practice.listened", { count: listened }),
    ]
      .filter(Boolean)
      .join(" · ");
  };

  // The weeks that begin in the same month share a heading.
  const months: { key: string; label: string; span: number }[] = [];
  for (const [monday] of weeks) {
    const key = monday!.slice(0, 7);
    const last = months[months.length - 1];
    if (last?.key === key) last.span++;
    else months.push({ key, label: format.month(monday!), span: 1 });
  }

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowLeft: -7, ArrowRight: 7, ArrowUp: -1, ArrowDown: 1 }[e.key];
    const to = e.key === "Home" ? first : e.key === "End" ? today : step === undefined ? null : shiftPracticeDate(day, step);
    if (to === null) return;
    e.preventDefault();
    if (to < first || to > today) return;
    setChosen(to);
    cells.current.get(to)?.focus();
  };

  return (
    <>
      <div ref={scroller} className="relative mt-3 overflow-x-auto pb-2">
        <table role="grid" aria-label={t("practice.gridLabel")} onKeyDown={onKeyDown} className="border-separate border-spacing-[3px] text-xs text-content-muted">
          <thead>
            <tr>
              <td />
              {months.map((m) => (
                <th key={m.key} scope="colgroup" colSpan={m.span} className="h-4 max-w-0 overflow-visible whitespace-nowrap p-0 text-left font-normal">
                  {/* Too narrow for its name: the next month would run into it. */}
                  {m.span > 2 && m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row}>
                <th scope="row" className="h-[13px] p-0 pr-1 text-left font-normal leading-[13px]">
                  <span className={row % 2 ? "sr-only" : ""} aria-hidden>
                    {format.weekday(weeks[0]![row]!)}
                  </span>
                  <span className="sr-only">{format.weekdayLong(weeks[0]![row]!)}</span>
                </th>
                {weeks.map((week) => {
                  const d = week[row];
                  if (d === undefined) return <td key={`${week[0]}-${row}`} />;
                  return (
                    <td
                      key={d}
                      ref={(el) => {
                        if (el) cells.current.set(d, el);
                        else cells.current.delete(d);
                      }}
                      tabIndex={d === day ? 0 : -1}
                      aria-label={`${format.full(d)} · ${what(days[d])}`}
                      aria-current={d === today ? "date" : undefined}
                      onFocus={() => setChosen(d)}
                      onMouseEnter={() => setChosen(d)}
                      onClick={() => setChosen(d)}
                      className={`h-[13px] w-[13px] min-w-[13px] rounded-[3px] p-0 ${FILL[practiceLevel(days[d])]} ${d === day ? "outline outline-1 outline-offset-1 outline-content-muted" : ""} focus:outline-2 focus:outline-content`}
                    />
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1 min-h-10 text-sm text-content sm:min-h-5">
        <span className="font-medium">{day === today ? t("practice.today") : format.full(day)}</span>
        {" · "}
        {what(days[day])}
      </p>
      <p className="mt-1 text-xs text-content-muted">{t("practice.gridHelp")}</p>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-content-muted">
        {(["practice.legendNone", "practice.legendSome", "practice.legendFull"] as const).map((key, level) => (
          <li key={key} className="flex items-center gap-1.5">
            <span aria-hidden className={`h-[13px] w-[13px] shrink-0 rounded-[3px] ${FILL[level]}`} />
            {t(key)}
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where the days are kept. */
function Place() {
  const { t } = useTranslation();
  const { place, failed, expired, progressTooLarge } = usePractice();
  const { requestLogin } = useLoginPrompt();
  const login = place === "browser" ? "practice.place.login" : expired ? "practice.place.loginAgain" : null;
  const link = "text-start text-primary underline-offset-2 hover:underline";
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-content-muted">
      <p>{t(place === "browser" ? "practice.place.browser" : expired ? "practice.place.expired" : failed ? "practice.place.failed" : progressTooLarge ? "practice.place.tooLarge" : "practice.place.account")}</p>
      {login && (
        <button type="button" onClick={() => requestLogin(t("practice.place.loginReason"))} className={link}>
          {t(login)}
        </button>
      )}
      <Link href={docsPath("privacy")} className={link}>{t("practice.place.public")}</Link>
    </div>
  );
}
