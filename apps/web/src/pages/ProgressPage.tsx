import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import type { LearnerView } from "@leksis/types";
import { DeleteData } from "../components/DeleteData";
import { PracticeSection } from "../components/Practice";
import { Link } from "../components/Link";
import { RatingHistory } from "../components/RatingHistory";
import { useLanguageName } from "../lib/language-names";
import { fetchMe, localState, onLocalChange, playedLanguages, setHidden } from "../lib/learn-client";
import { layoutRadar, LINE_HEIGHT, radarAngle } from "../lib/radar-layout";
import { leaderboardsPath, navigateTo, progressPath } from "../lib/routes";
import { useWidth } from "../lib/use-width";
import { usePageTitle } from "../lib/page-title";

interface Row {
  language: string;
  r: number;
  rd: number;
  plays: number;
  lastPlayedAt: string | null;
}

const RING = 500;
const LABEL_SIZE = 12;

/** The width of a name as the chart draws it. */
function textMeasurer(): (text: string) => number {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return (text) => text.length * LABEL_SIZE * 0.7;
  context.font = `${LABEL_SIZE}px ${getComputedStyle(document.body).fontFamily}`;
  // One pixel of margin: SVG and canvas round differently.
  return (text) => Math.ceil(context.measureText(text).width) + 1;
}

/**
 * Progress (decided 2026-12-21): the learner's level in every language played, as a radar.
 * One ray per language, 0 at the centre and higher ratings outward, on one common scale, since
 * every language's rating is on the same Glicko-2 scale against masks of comparable design. The
 * polygon joins the ratings; a bar across each point spans ± RD. With fewer than three
 * languages there is no polygon, only the rays. The names decide the size of the radar, so that
 * none is ever cut off (lib/radar-layout.ts). A table beside the chart carries the same numbers.
 * Clicking a language opens its rating over time (`/progress?language=`). A language can be
 * hidden, here and from the language bar, and shown again: nothing of it is deleted.
 * Above it, the days of practice of the last year (components/Practice.tsx).
 */
export function ProgressPage({ language: open }: { language: string | null }) {
  const { t } = useTranslation();
  const [me, setMe] = useState<LearnerView | null>(null);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);
  const [hideError, setHideError] = useState("");
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    fetchMe()
      .then(setMe)
      .catch((err) => setError(errorText(err)));
  }, []);

  // Levels taken up from the account while the page is open.
  useEffect(() => onLocalChange(() => setMe((shown) => shown && (localState().me ?? shown))), []);

  const rows: Row[] = useMemo(
    () =>
      (me ? playedLanguages(me) : [])
        .map((v) => ({ language: v.language, r: v.rating.r, rd: v.rating.rd, plays: v.plays, lastPlayedAt: v.lastPlayedAt }))
        // A fixed order (by tag), so a language keeps its ray whatever is added later.
        .sort((a, b) => a.language.localeCompare(b.language)),
    [me],
  );
  const hidden = me ? playedLanguages(me, "hidden") : [];
  const show = (language: string) => navigateTo(progressPath(language));

  async function hide(language: string, value: boolean) {
    setChanging(true);
    setHideError("");
    try {
      setMe(await setHidden(language, value));
      setHover(null);
      if (value && open === language) navigateTo(progressPath());
    } catch (err) {
      setHideError(errorText(err));
    } finally {
      setChanging(false);
    }
  }

  const name = useLanguageName();
  usePageTitle(open && name(open), t("nav.progress"));
  const [chart, width] = useWidth();
  const layout = useMemo(
    () => (width > 0 && rows.length > 0 ? layoutRadar(rows.map((x) => name(x.language)), width, textMeasurer()) : null),
    [rows, width, name],
  );
  const C = width / 2;
  const radius = layout?.radius ?? 0;
  const max = Math.max(2000, Math.ceil(Math.max(0, ...rows.map((x) => x.r + x.rd)) / RING) * RING);
  const scale = (v: number) => (Math.max(0, Math.min(v, max)) / max) * radius;
  const angle = (i: number) => radarAngle(i, rows.length);
  const at = (i: number, v: number): [number, number] => [C + scale(v) * Math.cos(angle(i)), scale(v) * Math.sin(angle(i))];
  const rings = Array.from({ length: max / RING }, (_, k) => (k + 1) * RING);
  const polygon = rows.length >= 3 ? rows.map((x, i) => at(i, x.r).join(",")).join(" ") : null;
  const hovered = rows.find((x) => x.language === hover) ?? null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight text-content">{t("progress.title")}</h1>
      <p className="mt-1 text-sm">
        <Link href={leaderboardsPath()} className="text-primary hover:underline">{t("nav.leaderboards")}</Link>
      </p>
      <PracticeSection />

      <h2 className="mt-8 text-xl font-semibold tracking-tight text-content">{t("progress.levelsTitle")}</h2>
      <p className="mt-1 max-w-2xl text-sm text-content-muted">{t("progress.lede")}</p>

      {!me && !error && <p className="py-8 text-content-muted">{t("progress.loading")}</p>}
      {error && <p className="py-8 text-danger">{t("progress.error", { message: error })}</p>}
      {me && !rows.length && <p className="py-8 text-content-muted">{t(hidden.length ? "progress.allHidden" : "progress.none")}</p>}
      {hideError && <p className="mt-3 text-sm text-danger">{t("progress.hideError", { message: hideError })}</p>}
      {open && <RatingHistory language={open} onClose={() => navigateTo(progressPath())} />}

      {rows.length > 0 && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <figure className="relative min-w-0 rounded-2xl border bg-surface p-2 sm:p-4">
            <div ref={chart} className="mx-auto w-full max-w-lg">
            {layout && (
            <svg viewBox={`0 ${layout.top} ${width} ${layout.height}`} width={width} height={layout.height} role="img" aria-label={t("progress.chartLabel", { max })} className="block">
              {/* Recessive grid: one ring per 500 points, labelled once along the first ray. */}
              <g className="text-content-subtle" fill="none" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1}>
                {rings.map((v) =>
                  rows.length >= 3 ? (
                    <polygon key={v} points={rows.map((_, i) => at(i, v).join(",")).join(" ")} />
                  ) : (
                    <circle key={v} cx={C} cy={0} r={scale(v)} />
                  ),
                )}
                {rows.map((x, i) => {
                  const [ex, ey] = at(i, max);
                  return <line key={x.language} x1={C} y1={0} x2={ex} y2={ey} />;
                })}
              </g>
              <g className="fill-content-subtle text-[10px]">
                {rings.map((v) => (
                  <text key={v} x={C + 4} y={-scale(v) + 11}>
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
                const [ex, ey] = at(i, max);
                const label = layout.labels[i]!;
                const active = hover === x.language;
                return (
                  <g key={x.language}>
                    <line x1={ax} y1={ay} x2={bx} y2={by} className="text-primary" stroke="currentColor" strokeOpacity={0.45} strokeWidth={4} strokeLinecap="round" />
                    {/* The 2px surface ring keeps the point readable on the polygon's edge. */}
                    <circle cx={px} cy={py} r={active ? 7 : 5} className="fill-primary stroke-surface" strokeWidth={2} />
                    {label.moved && (
                      <line x1={ex} y1={ey} x2={label.x} y2={label.y} className="text-content-subtle" stroke="currentColor" strokeOpacity={0.35} strokeWidth={1} />
                    )}
                    <text textAnchor={label.anchor} dominantBaseline="central" fontSize={LABEL_SIZE} onClick={() => show(x.language)} className="cursor-pointer fill-content hover:underline">
                      {label.lines.map((line, k) => (
                        <tspan key={k} x={label.x} y={label.y + k * LINE_HEIGHT}>
                          {line}
                        </tspan>
                      ))}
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
                      onClick={() => show(x.language)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter" && e.key !== " ") return;
                        e.preventDefault();
                        show(x.language);
                      }}
                      className="cursor-pointer focus:outline-none"
                    />
                  </g>
                );
              })}
            </svg>
            )}
            </div>
            {hovered && (
              <figcaption className="pointer-events-none absolute left-4 top-4 rounded-lg border bg-surface px-3 py-2 text-xs shadow-sm">
                <p className="font-medium text-content">{name(hovered.language)}</p>
                <p className="font-mono text-content">
                  {Math.round(hovered.r)} <span className="text-content-muted">± {Math.round(hovered.rd)}</span>
                </p>
                <p className="text-content-muted">{t("progress.plays")} · {hovered.plays}</p>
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
                  <th className="py-1 pl-3 text-right font-normal">{t("progress.rating")}</th>
                  <th className="py-1 pl-3 text-right font-normal">{t("progress.rd")}</th>
                  <th className="py-1 pl-3 text-right font-normal">{t("progress.plays")}</th>
                  <th className="py-1"><span className="sr-only">{t("progress.hide")}</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.language} className={`border-t ${hover === x.language ? "bg-primary/5" : ""}`}>
                    <td className="py-1.5">
                      <a
                        href={progressPath(x.language)}
                        onClick={(e) => {
                          e.preventDefault();
                          show(x.language);
                        }}
                        className="text-content hover:text-primary hover:underline"
                        title={t("progress.open", { language: name(x.language) })}
                      >
                        {name(x.language)}
                      </a>
                    </td>
                    <td className="py-1.5 pl-3 text-right font-mono text-content">{Math.round(x.r)}</td>
                    <td className="py-1.5 pl-3 text-right font-mono text-content-muted">{Math.round(x.rd)}</td>
                    <td className="py-1.5 pl-3 text-right font-mono text-content-muted">{x.plays}</td>
                    <td className="py-1.5 pl-2 text-right">
                      <button type="button" disabled={changing} onClick={() => void hide(x.language, true)} aria-label={t("progress.hideLanguage", { language: name(x.language) })} className="text-xs text-content-muted underline-offset-2 hover:text-primary hover:underline disabled:opacity-50">
                        {t("progress.hide")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}

      {hidden.length > 0 && (
        <section className="mt-6 rounded-2xl border bg-surface p-4">
          <h2 className="text-sm font-semibold text-content">{t("progress.hiddenTitle")}</h2>
          <p className="mt-1 text-xs text-content-muted">{t("progress.hiddenNote")}</p>
          <ul className="mt-2 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {hidden.map((x) => (
              <li key={x.language} className="flex items-baseline gap-2 text-content">
                <bdi lang={x.language}>{name(x.language)}</bdi>
                <button type="button" disabled={changing} onClick={() => void hide(x.language, false)} aria-label={t("progress.showLanguage", { language: name(x.language) })} className="text-xs text-primary underline-offset-2 hover:underline disabled:opacity-50">
                  {t("progress.show")}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <DeleteData />
    </main>
  );
}
