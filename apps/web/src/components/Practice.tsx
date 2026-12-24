import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { practiceDate, practiceLevel, practiceStreak, practiceWeeks, shiftPracticeDate, type PracticeDay, type PracticeDays } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { addedCourses } from "../lib/course-place";
import { localState, onLocalChange } from "../lib/learn-client";
import { chooseNaming, choosePractice, chooseProgress, chooseWeighing, onPracticeChange, practiceView, withdrawPractice } from "../lib/practice";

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
/**
 * Asked before anything is saved on the learner's account, since a PDS is public. On the home
 * page it waits until there is something to save; `always` shows it before that.
 */
export function PracticeNotice({ always = false, onChosen }: { always?: boolean; onChosen?: () => void }) {
  const { t } = useTranslation();
  const { place, unsaved, progress, weighing, naming } = usePractice();
  const { me } = useSyncExternalStore(onLocalChange, localState);
  // Someone who agreed to the days alone is asked again before their levels are written; someone whose levels were
  // saved before their votes weighed by them, or before the owners of courses saw names, about that. One at a time.
  const ask = progress === "ask" ? "askMore" : weighing === "ask" ? "askVotes" : naming === "ask" && addedCourses(me).length ? "askName" : place === "ask" && (unsaved || always) ? "ask" : null;
  if (!ask) return null;
  const choose = (choice: "agreed" | "refused") => {
    ({ ask: choosePractice, askMore: chooseProgress, askVotes: chooseWeighing, askName: chooseNaming })[ask](choice);
    onChosen?.();
  };
  const answers = ask === "askMore" ? "ask" : ask;
  return (
    <section aria-labelledby="practice-ask" className="mb-5 rounded-2xl border bg-surface px-5 py-4">
      <h2 id="practice-ask" className="font-semibold text-content">
        {t(`practice.${ask}.title`)}
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-content-muted">{t(`practice.${ask}.text`)}</p>
      <p className="mt-1 max-w-2xl text-sm text-content">
        {t(`practice.${ask}.public`)}{answers === "ask" && <> {t("practice.ask.devices")}</>}
      </p>
      {answers === "ask" && <p className="mt-1 max-w-2xl text-sm text-content">{t("practice.ask.owners")}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => choose("agreed")} className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover">
          {t(`practice.${answers}.agree`)}
        </button>
        <button type="button" onClick={() => choose("refused")} className="rounded-lg border px-4 py-2 text-sm text-content hover:border-primary">
          {t(`practice.${answers}.refuse`)}
        </button>
      </div>
    </section>
  );
}

/** The practice part of the progress page: streak, grid, and where the days are kept. */
export function PracticeSection() {
  const { t } = useTranslation();
  const { days } = usePractice();
  const today = useToday();
  const weeks = useMemo(() => practiceWeeks(today), [today]);
  const streak = practiceStreak(days, today);
  const total = weeks.flat().filter((d) => practiceLevel(days[d]) > 0).length;
  const section = useRef<HTMLElement>(null);

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="practice-title" className="mt-5 rounded-2xl border bg-surface p-4 focus:outline-none">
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
        <PracticeNotice always onChosen={() => section.current?.focus({ preventScroll: true })} />
        <Place onDone={() => section.current?.focus({ preventScroll: true })} />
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

/** Where the days are kept, and how to change it. */
function Place({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const { place, failed, expired, saved, progress, weighing, naming, progressSaved, progressTooLarge } = usePractice();
  const { requestLogin } = useLoginPrompt();
  const [step, setStep] = useState<"idle" | "confirm" | "removing" | "error">("idle");
  if (place === "ask" || place === "loading") return null;

  async function withdraw() {
    setStep("removing");
    try {
      await withdrawPractice();
      setStep("idle");
      onDone();
    } catch (err) {
      console.error("practice days not withdrawn:", err);
      setStep("error");
    }
  }

  const link = "text-start text-primary underline-offset-2 hover:underline disabled:opacity-50";
  if (step === "confirm" || step === "removing") {
    return (
      <div className="text-sm">
        <p className="max-w-2xl text-content">{t("practice.place.withdrawConfirm")}</p>
        <div className="mt-2 flex gap-2">
          <button type="button" disabled={step === "removing"} onClick={() => void withdraw()} className="rounded-lg bg-danger px-3 py-1.5 font-medium text-white hover:opacity-90 disabled:opacity-50 dark:text-black">
            {t(step === "removing" ? "practice.place.removing" : "practice.place.confirm")}
          </button>
          <button
            type="button"
            autoFocus
            disabled={step === "removing"}
            onClick={() => {
              setStep("idle");
              onDone();
            }}
            className="rounded-lg border px-3 py-1.5 text-content hover:border-primary disabled:opacity-50"
          >
            {t("practice.place.cancel")}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-content-muted">
      <p>
        {t(place === "agreed" ? (expired ? "practice.place.expired" : failed ? "practice.place.failed" : progress === "agreed" ? (progressTooLarge ? "practice.place.tooLarge" : "practice.place.agreed") : "practice.place.daysOnly") : place === "refused" ? "practice.place.refused" : "practice.place.browser")}
        {place === "refused" && saved > 0 && ` ${t("practice.place.stillSaved", { count: saved })}`}
      </p>
      {place === "agreed" && expired && (
        <button type="button" onClick={() => requestLogin(t("practice.place.loginReason"))} className={link}>
          {t("practice.place.loginAgain")}
        </button>
      )}
      {place === "browser" && (
        <button type="button" onClick={() => requestLogin(t("practice.place.loginReason"))} className={link}>
          {t("practice.place.login")}
        </button>
      )}
      {place === "refused" && (
        <button type="button" onClick={() => choosePractice("agreed")} className={link}>
          {t("practice.place.save")}
        </button>
      )}
      {place === "agreed" && progress === "refused" && (
        <button type="button" onClick={() => chooseProgress("agreed")} className={link}>
          {t("practice.place.saveMore")}
        </button>
      )}
      {(weighing === "refused" || weighing === "agreed") && (
        <button type="button" onClick={() => chooseWeighing(weighing === "agreed" ? "refused" : "agreed")} className={link}>
          {t(weighing === "agreed" ? "practice.place.weighOne" : "practice.place.weigh")}
        </button>
      )}
      {(naming === "refused" || naming === "agreed") && (
        <button type="button" onClick={() => chooseNaming(naming === "agreed" ? "refused" : "agreed")} className={link}>
          {t(naming === "agreed" ? "practice.place.hideName" : "practice.place.showName")}
        </button>
      )}
      {(saved > 0 || progressSaved) && place !== "browser" && (
        <button type="button" onClick={() => setStep("confirm")} className={link}>
          {t("practice.place.withdraw")}
        </button>
      )}
      {step === "error" && <p className="basis-full text-danger">{t("practice.place.withdrawError")}</p>}
    </div>
  );
}
