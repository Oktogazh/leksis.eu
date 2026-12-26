import { useCallback, useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ACTIVITY_BACK_WEEKS, ACTIVITY_BIG, ACTIVITY_FEW, ACTIVITY_MONTH_DAYS, type ActivityEvent, type ActivityResponse, type People } from "@leksis/types";
import { Link } from "../components/Link";
import { useLanguageName } from "../lib/language-names";
import { HttpError, raw } from "../lib/learn-client";
import { usePageTitle } from "../lib/page-title";
import { pluginPath } from "../lib/routes";

/** Below this many days of exercises, the growth part says that it knows little. */
const LITTLE_DAYS = 90;

/** What happens on Leksis (ADR-0035): public, counted once a night, never a name. One long page: this week, then growth. */
export function ActivityPage() {
  const { t, i18n } = useTranslation();
  const [read, setRead] = useState<ActivityResponse | "none" | "failed" | null>(null);
  usePageTitle(t("nav.activity"));
  const load = useCallback(() => {
    setRead(null);
    raw<ActivityResponse>("GET", "/activity", undefined, false).then(setRead, (e: unknown) => setRead(e instanceof HttpError && e.status === 404 ? "none" : "failed"));
  }, []);
  useEffect(load, [load]);

  const date = (day: string, options: Intl.DateTimeFormatOptions = { dateStyle: "long" }) => new Intl.DateTimeFormat(i18n.language, { ...options, timeZone: "UTC" }).format(new Date(day));
  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <h1 className="text-xl font-semibold text-content">{t("nav.activity")}</h1>
      <p className="mt-1 text-sm text-content-muted">{t("activity.about")}</p>
      {read === null && <p className="mt-6 text-content-muted">{t("common.loading")}</p>}
      {read === "none" && <p className="mt-6 text-content-muted">{t("activity.notCounted")}</p>}
      {read === "failed" && (
        <p role="alert" className="mt-6 text-sm text-content">
          {t("translating.noConnection")}{" "}
          <button type="button" onClick={load} className="text-primary hover:underline">{t("learn.retry")}</button>
        </p>
      )}
      {read !== null && typeof read === "object" && (
        <>
          <Week week={read.week} to={read.to} date={date} />
          <Growth read={read} date={date} />
          <p className="mt-8 border-t pt-4 text-sm text-content-muted">{t("activity.who", { few: ACTIVITY_FEW })}</p>
        </>
      )}
    </main>
  );
}

type Dated = (day: string, options?: Intl.DateTimeFormatOptions) => string;

function useNumbers() {
  const { t, i18n } = useTranslation();
  const number = (n: number) => new Intl.NumberFormat(i18n.language).format(n);
  return {
    number,
    people: (n: People) => (n === "few" ? t("activity.few", { few: ACTIVITY_FEW }) : number(n)),
    share: (x: number | null) => (x === null ? t("activity.notYet") : new Intl.NumberFormat(i18n.language, { style: "percent" }).format(x)),
  };
}

function Week({ week, to, date }: { week: ActivityResponse["week"]; to: string; date: Dated }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { number, people } = useNumbers();
  const counted = week.languages.flatMap((l) => (!l.people || l.people === "few" ? [] : [{ language: l.language, people: l.people }]));
  const few = week.languages.filter((l) => l.people === "few");
  return (
    <section aria-labelledby="activity-week" className="mt-6">
      <h2 id="activity-week" className="text-lg font-semibold text-content">{t("activity.week")}</h2>
      <p className="text-sm text-content-muted">{t("activity.days", { from: date(week.from), to: date(to) })}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Figure name={t("activity.people")} value={people(week.people)} note={week.before === null ? null : t("activity.before", { number: people(week.before) })} />
        <Figure name={t("activity.newcomers")} value={people(week.newcomers)} />
        <Figure name={t("activity.languages")} value={number(week.languages.length)} />
        <Figure name={t("activity.exercises")} value={number(week.exercises)} />
        <Figure name={t("activity.sentences")} value={number(week.sentences)} />
        <Figure name={t("activity.votes")} value={number(week.votes)} />
      </dl>
      <Part title={t("activity.byLanguage")}>
        {!week.languages.length && <Nothing />}
        <Bars rows={counted.map((l) => ({ key: l.language, name: <bdi lang={l.language}>{name(l.language)}</bdi>, value: l.people, text: number(l.people) }))} />
        {few.length > 0 && (
          <p className={`text-sm text-content-muted ${counted.length ? "mt-3" : ""}`}>
            {t("activity.fewIn", { few: ACTIVITY_FEW })}{" "}
            <Languages tags={few.map((l) => l.language)} />
          </p>
        )}
      </Part>
      {week.sessions && (
        <Part title={t("activity.without")} about={t("activity.withoutAbout")}>
          {!week.sessions.languages.length ? <Nothing /> : (
            <p className="text-sm text-content">
              {t("activity.sessions")} <span className="font-semibold">{people(week.sessions.number)}</span>
              <br />
              {t("activity.sessionLanguages")} <Languages tags={week.sessions.languages} />
            </p>
          )}
        </Part>
      )}
      <Part title={t("activity.happened")}>
        {!week.events.length && <Nothing />}
        <ul className="space-y-2">
          {byDay(week.events).map((e) => (
            <li key={`${e.kind} ${e.kind === "languages" ? "" : e.key} ${e.day}`} className="flex gap-3 text-sm">
              <span className="w-14 shrink-0 text-content-muted">{date(e.day, { day: "numeric", month: "short" })}</span>
              <span className="min-w-0 break-words text-content"><Event event={e} /></span>
            </li>
          ))}
        </ul>
      </Part>
    </section>
  );
}

type Shown = Exclude<ActivityEvent, { kind: "language" }> | { kind: "languages"; day: string; languages: string[] };

/** The languages that began on the same day are one line. */
function byDay(events: readonly ActivityEvent[]): Shown[] {
  const out: Shown[] = [];
  for (const e of events) {
    if (e.kind !== "language") {
      out.push(e);
      continue;
    }
    const same = out.find((x) => x.kind === "languages" && x.day === e.day);
    if (same?.kind === "languages") same.languages.push(e.language);
    else out.push({ kind: "languages", day: e.day, languages: [e.language] });
  }
  return out;
}

/** Languages in their own names, separated by commas. */
function Languages({ tags }: { tags: readonly string[] }) {
  const name = useLanguageName();
  return <>{tags.map((l, i) => <span key={l}>{i > 0 && ", "}<bdi lang={l} className="text-content">{name(l)}</bdi></span>)}</>;
}

function Event({ event: e }: { event: Shown }) {
  const { t } = useTranslation();
  if (e.kind === "languages") return <>{t("activity.event.language")} <Languages tags={e.languages} /></>;
  return (
    <>
      {t(`activity.event.${e.kind}`)} <Link href={pluginPath(e.key)} className="text-primary hover:underline"><bdi>{e.title}</bdi></Link>
      {e.kind === "course" && ` (${e.version})`}
    </>
  );
}

function Growth({ read: { since, to, growth }, date }: { read: ActivityResponse; date: Dated }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { number, people, share } = useNumbers();
  const month = (m: string) => date(`${m}-01`, { month: "long", year: "numeric" });
  const last = growth.months.at(-1)?.month;
  const little = (Date.parse(to) - Date.parse(since)) / 86_400_000 < LITTLE_DAYS;
  const named = (m: string) => <>{month(m)}{m === last && <span className="text-content-muted"> ({t("activity.soFar")})</span>}</>;
  return (
    <section aria-labelledby="activity-growth" className="mt-10">
      <h2 id="activity-growth" className="text-lg font-semibold text-content">{t("activity.growth")}</h2>
      {little && <p className="text-sm text-content-muted">{t("activity.little", { date: date(since) })}</p>}
      <Part title={t("activity.months")}>
        <Bars rows={growth.months.map((m) => ({ key: m.month, name: named(m.month), value: m.people === "few" ? null : m.people, text: people(m.people) }))} />
      </Part>
      <Part title={t("activity.back")} about={t("activity.backAbout")}>
        <Bars most={1} rows={ACTIVITY_BACK_WEEKS.map((weeks) => {
          const known = growth.back.find((b) => b.weeks === weeks)?.share ?? null;
          return { key: String(weeks), name: t("activity.after", { count: weeks }), value: known, text: share(known) };
        })} />
      </Part>
      <Part title={t("activity.alsoTranslate")}>
        <p className="font-mono text-content">{share(growth.alsoTranslate)}</p>
      </Part>
      <Part title={t("activity.big", { number: ACTIVITY_BIG })} about={t("activity.lastDays", { number: ACTIVITY_MONTH_DAYS })}>
        {!growth.big.length && <p className="text-sm text-content-muted">{t("activity.noneYet")}</p>}
        <Bars rows={growth.big.map((l) => ({ key: l.language, name: <bdi lang={l.language}>{name(l.language)}</bdi>, value: l.people, text: number(l.people) }))} />
      </Part>
      <Part title={t("activity.sentencesByMonth")}>
        <Bars rows={growth.months.map((m) => ({ key: m.month, name: named(m.month), value: m.sentences, text: number(m.sentences) }))} />
      </Part>
    </section>
  );
}

function Figure({ name, value, note }: { name: string; value: string; note?: string | null }) {
  return (
    <div className="flex min-w-0 flex-col rounded-2xl border bg-surface p-3">
      <dt className="text-sm text-content-muted">{name}</dt>
      <dd className="mt-1 break-words text-xl font-semibold text-content">{value}</dd>
      {note && <dd className="mt-0.5 text-xs text-content-muted">{note}</dd>}
    </div>
  );
}

function Part({ title, about, children }: { title: string; about?: string; children: ReactNode }) {
  return (
    <section className="mt-3 rounded-2xl border bg-surface p-4">
      <h3 className="font-semibold text-content">{title}</h3>
      {about && <p className="mt-1 text-sm text-content-muted">{about}</p>}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Nothing() {
  const { t } = useTranslation();
  return <p className="text-sm text-content-muted">{t("activity.nothing")}</p>;
}

/** Bars of one measure, each with its figure written beside it. `value` null: known, but not told, so without a bar. */
function Bars({ rows, most }: { rows: { key: string; name: ReactNode; value: number | null; text: string }[]; most?: number }) {
  const longest = most ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  if (!rows.length) return null;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.key} className="text-sm">
          <div className="flex items-baseline justify-between gap-3">
            <span className="min-w-0 break-words text-content">{r.name}</span>
            <span className="shrink-0 text-content">{r.text}</span>
          </div>
          <div aria-hidden className="mt-1 h-2 rounded-e bg-content/10">
            {!!r.value && <div className="h-full rounded-e bg-primary" style={{ width: `${(100 * r.value) / longest}%` }} />}
          </div>
        </li>
      ))}
    </ul>
  );
}
