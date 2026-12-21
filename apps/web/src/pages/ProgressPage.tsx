import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { LearnerView } from "@leksis/types";
import { fetchMe, languageName } from "../lib/learn-client";
import { learnPath, navigateTo } from "../lib/routes";

interface Row {
  language: string;
  r: number;
  rd: number;
  plays: number;
  lastPlayedAt: string | null;
}

const SIZE = 420;
const C = SIZE / 2;
const RADIUS = 150;
const RING = 500;

/**
 * Progress (decided 2026-12-21): the learner's level in every language played, as a radar.
 * One ray per language, 0 at the centre and higher ratings outward, on one common scale, since
 * every language's rating is on the same Glicko-2 scale against masks of comparable design. The
 * polygon joins the ratings; a bar across each point spans ± RD. With fewer than three
 * languages there is no polygon, only the rays. A table under the chart carries the same numbers.
 */
export function ProgressPage() {
  const { t, i18n } = useTranslation();
  const [me, setMe] = useState<LearnerView | null>(null);
  const [error, setError] = useState("");
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    fetchMe()
      .then(setMe)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, []);

  const rows: Row[] = useMemo(
    () =>
      Object.entries(me?.languages ?? {})
        .filter(([, v]) => v.plays > 0)
        .map(([language, v]) => ({ language, r: v.rating.r, rd: v.rating.rd, plays: v.plays, lastPlayedAt: v.lastPlayedAt }))
        // A fixed order (by tag), so a language keeps its ray whatever is added later.
        .sort((a, b) => a.language.localeCompare(b.language)),
    [me],
  );
  const name = (tag: string) => languageName(tag, i18n.language);
  const max = Math.max(2000, Math.ceil(Math.max(0, ...rows.map((x) => x.r + x.rd)) / RING) * RING);
  const scale = (v: number) => (Math.max(0, Math.min(v, max)) / max) * RADIUS;
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / rows.length;
  const at = (i: number, v: number): [number, number] => [C + scale(v) * Math.cos(angle(i)), C + scale(v) * Math.sin(angle(i))];
  const rings = Array.from({ length: max / RING }, (_, k) => (k + 1) * RING);
  const polygon = rows.length >= 3 ? rows.map((x, i) => at(i, x.r).join(",")).join(" ") : null;
  const hovered = rows.find((x) => x.language === hover) ?? null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("progress.title")}</h1>
      <p className="mt-1 max-w-2xl text-sm text-content-muted">{t("progress.lede")}</p>

      {!me && !error && <p className="py-8 text-content-muted">{t("progress.loading")}</p>}
      {error && <p className="py-8 text-danger">{t("progress.error", { message: error })}</p>}
      {me && !rows.length && <p className="py-8 text-content-muted">{t("progress.none")}</p>}

      {rows.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <figure className="relative rounded-2xl border bg-surface p-4">
            <svg viewBox={`0 0 ${SIZE} ${SIZE}`} role="img" aria-label={t("progress.chartLabel", { max })} className="mx-auto w-full max-w-md">
              {/* Recessive grid: one ring per 500 points, labelled once along the first ray. */}
              <g className="text-content-subtle" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1}>
                {rings.map((v) =>
                  rows.length >= 3 ? (
                    <polygon key={v} points={rows.map((_, i) => at(i, v).join(",")).join(" ")} />
                  ) : (
                    <circle key={v} cx={C} cy={C} r={scale(v)} />
                  ),
                )}
                {rows.map((x, i) => {
                  const [ex, ey] = at(i, max);
                  return <line key={x.language} x1={C} y1={C} x2={ex} y2={ey} />;
                })}
              </g>
              <g className="fill-content-subtle text-[10px]">
                {rings.map((v) => (
                  <text key={v} x={C + 4} y={C - scale(v) + 11}>
                    {v}
                  </text>
                ))}
              </g>

              {polygon && (
                <polygon points={polygon} className="text-primary" fill="currentColor" fillOpacity={0.12} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" />
              )}

              {rows.map((x, i) => {
                const [px, py] = at(i, x.r);
                const [ax, ay] = at(i, x.r - x.rd);
                const [bx, by] = at(i, x.r + x.rd);
                const lx = C + (RADIUS + 24) * Math.cos(angle(i));
                const ly = C + (RADIUS + 24) * Math.sin(angle(i));
                const anchor = Math.abs(lx - C) < 8 ? "middle" : lx > C ? "start" : "end";
                const active = hover === x.language;
                return (
                  <g key={x.language}>
                    <line x1={ax} y1={ay} x2={bx} y2={by} className="text-primary" stroke="currentColor" strokeOpacity={0.45} strokeWidth={4} strokeLinecap="round" />
                    {/* The 2px surface ring keeps the point readable on the polygon's edge. */}
                    <circle cx={px} cy={py} r={active ? 7 : 5} className="fill-primary stroke-surface" strokeWidth={2} />
                    <text x={lx} y={ly} textAnchor={anchor} dominantBaseline="middle" className="fill-content text-[12px]">
                      {name(x.language)}
                    </text>
                    {/* Hit target larger than the mark. */}
                    <circle
                      cx={px}
                      cy={py}
                      r={16}
                      fill="transparent"
                      tabIndex={0}
                      role="button"
                      aria-label={t("progress.tooltip", { language: name(x.language), rating: Math.round(x.r), rd: Math.round(x.rd), plays: x.plays })}
                      onMouseEnter={() => setHover(x.language)}
                      onMouseLeave={() => setHover(null)}
                      onFocus={() => setHover(x.language)}
                      onBlur={() => setHover(null)}
                      onClick={() => navigateTo(learnPath(x.language))}
                      className="cursor-pointer focus:outline-none"
                    />
                  </g>
                );
              })}
            </svg>
            {hovered && (
              <figcaption className="pointer-events-none absolute left-4 top-4 rounded-lg border bg-surface px-3 py-2 text-xs shadow-sm">
                <p className="font-medium text-content">{name(hovered.language)}</p>
                <p className="font-mono text-content">
                  {Math.round(hovered.r)} <span className="text-content-muted">± {Math.round(hovered.rd)}</span>
                </p>
                <p className="text-content-muted">{t("progress.plays")}: {hovered.plays}</p>
              </figcaption>
            )}
            {rows.length < 3 && <p className="mt-2 text-center text-xs text-content-subtle">{t("progress.fewNote")}</p>}
          </figure>

          <section className="rounded-2xl border bg-surface p-4">
            <h2 className="text-sm font-semibold text-content">{t("progress.tableTitle")}</h2>
            <table className="mt-2 w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-content-muted">
                  <th className="py-1 font-normal">{t("progress.language")}</th>
                  <th className="py-1 text-right font-normal">{t("progress.rating")}</th>
                  <th className="py-1 text-right font-normal">{t("progress.rd")}</th>
                  <th className="py-1 text-right font-normal">{t("progress.plays")}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.language} className={`border-t ${hover === x.language ? "bg-primary/5" : ""}`}>
                    <td className="py-1.5">
                      <a
                        href={learnPath(x.language)}
                        onClick={(e) => {
                          e.preventDefault();
                          navigateTo(learnPath(x.language));
                        }}
                        className="text-content hover:text-primary hover:underline"
                        title={t("progress.play", { language: name(x.language) })}
                      >
                        {name(x.language)}
                      </a>
                    </td>
                    <td className="py-1.5 text-right font-mono text-content">{Math.round(x.r)}</td>
                    <td className="py-1.5 text-right font-mono text-content-muted">{Math.round(x.rd)}</td>
                    <td className="py-1.5 text-right font-mono text-content-muted">{x.plays}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </main>
  );
}
