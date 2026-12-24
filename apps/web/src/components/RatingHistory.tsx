import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import type { RatingHistoryResponse, RatingPoint } from "@leksis/types";
import { useLanguageName } from "../lib/language-names";
import { fetchHistory, localState, onLocalChange } from "../lib/learn-client";
import { ratingScale, timeTicks } from "../lib/history-axes";
import { playPath, navigateTo } from "../lib/routes";
import { useWidth } from "../lib/use-width";

const HEIGHT = 240;
const LEFT = 40;
const RIGHT = 12;
const TOP = 10;
const BOTTOM = 26;

/** One language's rating after each rated round, with its uncertainty, as a panel of the progress page. */
export function RatingHistory({ language, onClose }: { language: string; onClose: () => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [history, setHistory] = useState<RatingHistoryResponse | null>(null);
  const [error, setError] = useState("");
  const section = useRef<HTMLElement>(null);
  // Changes when rounds of another device are taken up while the panel is open.
  const plays = useSyncExternalStore(onLocalChange, () => localState().me?.languages[language]?.plays);

  useEffect(() => {
    let stale = false;
    setError("");
    fetchHistory(language)
      .then((h) => !stale && setHistory(h))
      .catch((err) => !stale && setError(errorText(err)));
    return () => {
      stale = true;
    };
  }, [language, plays]);

  useEffect(() => {
    // The language was clicked further down the page: bring what it opened into view.
    section.current?.focus({ preventScroll: true });
    section.current?.scrollIntoView({ block: "nearest" });
  }, [language]);

  const shown = history?.language === language ? history : null;
  const last = shown?.points[shown.points.length - 1];

  return (
    <section ref={section} tabIndex={-1} aria-labelledby="history-title" className="mt-6 scroll-mt-4 rounded-2xl border bg-surface p-4 focus:outline-none">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="history-title" className="text-lg font-semibold text-content">
            <bdi lang={language}>{name(language)}</bdi>
          </h2>
          {last && (
            <p className="text-sm text-content-muted">
              <span className="text-2xl font-semibold text-content">{Math.round(last.r)}</span> ± {Math.round(last.rd)} · {t("progress.rounds", { count: shown!.rounds })}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => navigateTo(playPath(language))} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-fg hover:bg-primary-hover">
            {t("progress.practise")}
          </button>
          <button type="button" onClick={onClose} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary">
            {t("progress.close")}
          </button>
        </div>
      </div>
      {error && <p className="py-6 text-danger">{t("progress.error", { message: error })}</p>}
      {!shown && !error && <p className="py-6 text-content-muted">{t("progress.loading")}</p>}
      {shown && !shown.points.length && <p className="py-6 text-content-muted">{t("progress.historyNone")}</p>}
      {shown && !!shown.elsewhere && <p className="mt-3 text-xs text-content-muted">{t("progress.historyElsewhere", { count: shown.elsewhere })}</p>}
      {shown && shown.points.length > 0 && <Chart points={shown.points} label={t("progress.historyLabel", { language: name(language) })} />}
    </section>
  );
}

function Chart({ points, label }: { points: RatingPoint[]; label: string }) {
  const { t, i18n } = useTranslation();
  const [box, width] = useWidth();
  const [index, setIndex] = useState<number | null>(null);
  const times = useMemo(() => points.map((p) => Date.parse(p.at)), [points]);
  const when = useMemo(() => new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" }), [i18n.language]);
  useEffect(() => setIndex(null), [points]);

  const start = times[0]!;
  const end = times[times.length - 1]!;
  const { low, high, ticks } = ratingScale(points);
  const plot = Math.max(0, width - LEFT - RIGHT);
  const x = (time: number) => LEFT + (end > start ? ((time - start) / (end - start)) * plot : plot / 2);
  const y = (v: number) => TOP + (1 - (v - low) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const at = (i: number, v: number) => `${x(times[i]!).toFixed(1)},${y(v).toFixed(1)}`;
  const band = [...points.map((p, i) => at(i, p.r + p.rd)), ...points.map((p, i) => at(i, Math.max(0, p.r - p.rd))).reverse()].join(" ");
  const lastIndex = points.length - 1;
  const focus = index === null ? null : points[index]!;

  function follow(e: PointerEvent<SVGSVGElement>) {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let best = 0;
    for (let i = 1; i < times.length; i++) if (Math.abs(x(times[i]!) - px) <= Math.abs(x(times[best]!) - px)) best = i;
    setIndex(best);
  }
  function onKeyDown(e: KeyboardEvent) {
    const from = index ?? lastIndex;
    const to = { ArrowLeft: from - 1, ArrowRight: from + 1, Home: 0, End: lastIndex }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setIndex(Math.max(0, Math.min(lastIndex, to)));
  }

  return (
    <>
      <p className="mt-3 text-xs text-content-muted">{t("progress.historyNote")}</p>
      <div ref={box} className="relative mt-2">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={label}
            tabIndex={0}
            onPointerMove={follow}
            onPointerDown={follow}
            onPointerLeave={(e) => e.pointerType === "mouse" && setIndex(null)}
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && setIndex(lastIndex)}
            onBlur={() => setIndex(null)}
            onKeyDown={onKeyDown}
            className="block touch-pan-y rounded focus:outline-none focus-visible:ring-2"
          >
            <g className="text-content-subtle" stroke="currentColor" strokeOpacity={0.25}>
              {ticks.map((v) => (
                <line key={v} x1={LEFT} x2={width - RIGHT} y1={y(v)} y2={y(v)} />
              ))}
            </g>
            <g className="fill-content-subtle text-[11px] tabular-nums">
              {ticks.map((v) => (
                <text key={v} x={LEFT - 6} y={y(v)} textAnchor="end" dominantBaseline="central">
                  {v}
                </text>
              ))}
              {timeTicks(start, end, Math.max(2, Math.floor(plot / 80)), i18n.language).map((tick) => {
                const tx = x(tick.time);
                return (
                  <text key={tick.time} x={tx} y={HEIGHT - 8} textAnchor={tx < LEFT + 24 ? "start" : tx > width - RIGHT - 24 ? "end" : "middle"}>
                    {tick.label}
                  </text>
                );
              })}
            </g>
            <g className="text-primary" stroke="currentColor">
              {end > start ? (
                <>
                  <polygon points={band} fill="currentColor" fillOpacity={0.12} stroke="none" />
                  <polyline points={points.map((p, i) => at(i, p.r)).join(" ")} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                </>
              ) : (
                <line x1={x(end)} x2={x(end)} y1={y(points[lastIndex]!.r + points[lastIndex]!.rd)} y2={y(Math.max(0, points[lastIndex]!.r - points[lastIndex]!.rd))} strokeOpacity={0.45} strokeWidth={4} strokeLinecap="round" />
              )}
            </g>
            {index !== null && <line x1={x(times[index]!)} x2={x(times[index]!)} y1={TOP} y2={HEIGHT - BOTTOM} className="text-content-subtle" stroke="currentColor" />}
            <circle cx={x(times[index ?? lastIndex]!)} cy={y(points[index ?? lastIndex]!.r)} r={5} className="fill-primary stroke-surface" strokeWidth={2} />
          </svg>
        )}
        {focus && index !== null && (
          <div
            role="status"
            // Beside the crosshair, on the side that has room.
            style={x(times[index]!) > width / 2 ? { right: width - x(times[index]!) + 10 } : { left: x(times[index]!) + 10 }}
            className="pointer-events-none absolute top-2 whitespace-nowrap rounded-lg border bg-surface px-3 py-2 text-xs shadow-sm"
          >
            <p className="font-semibold text-content">
              {Math.round(focus.r)} <span className="font-normal text-content-muted">± {Math.round(focus.rd)}</span>
            </p>
            <p className="text-content-muted">{when.format(times[index])}</p>
          </div>
        )}
      </div>
      <details className="mt-2 text-sm">
        <summary className="cursor-pointer text-content-muted">{t("progress.tableTitle")}</summary>
        <div className="mt-2 max-h-64 overflow-y-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left text-xs text-content-muted">
                <th className="py-1 font-normal">{t("progress.date")}</th>
                <th className="py-1 text-right font-normal">{t("progress.rating")}</th>
                <th className="py-1 text-right font-normal">{t("progress.rd")}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((p, i) => (
                <tr key={i} className="border-t">
                  <td className="py-1 text-content-muted">{when.format(times[i])}</td>
                  <td className="py-1 text-right font-mono text-content">{Math.round(p.r)}</td>
                  <td className="py-1 text-right font-mono text-content-muted">{Math.round(p.rd)}</td>
                </tr>
              )).reverse()}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
