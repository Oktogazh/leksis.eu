import { useTranslation } from "react-i18next";
import type { SentenceResponse } from "@leksis/types";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { SentenceAuthor } from "./SentenceAuthor";

/** The sentence in other languages, the person's first, one under the other. */
export function OtherLanguages({ details, shown }: { details: SentenceResponse; shown: readonly string[] }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const others = details.others.filter((o) => !shown.includes(o.language));
  if (!others.length) return null;
  return (
    <section className="mt-4">
      <h2 className="text-sm font-semibold text-content">{t("choosing.otherLanguages")}</h2>
      <dl className="mt-2 space-y-2 text-sm">
        {others.map((o) => (
          <div key={o.language} className="sm:grid sm:grid-cols-[7rem_minmax(0,1fr)] sm:gap-x-3">
            <dt className="text-content-muted">{name(o.language)}</dt>
            <dd lang={o.language} dir={textDirection(o.language)} className="break-words text-content">{o.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** Who wrote what, when, and why the text shown is the one shown. */
export function SentenceHistory({ details }: { details: SentenceResponse }) {
  const { t, i18n } = useTranslation();
  const last = details.history.at(-1);
  if (!last) return null;
  const told = new Set(details.history.map((h) => h.text));
  const lines = [
    ...details.history.map((h) => ({ at: h.at, text: h.text, author: h.author, why: t(`choosing.why.${h.why}`), now: h === last })),
    ...details.versions
      .filter((v) => !told.has(v.text) && v.status !== "current")
      .map((v) => ({ at: v.createdAt, text: v.text, author: v.authors[0]!, why: t(`choosing.status.${v.status as "waiting" | "set-aside" | "superseded"}`), now: false })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  /** The text of the same language it was written from. */
  const writtenFrom = (text: string) => {
    const v = details.versions.find((x) => x.text === text);
    if (!v?.replaces) return null;
    return (
      <p className="mt-0.5 break-words text-xs text-content-muted">
        {t("choosing.writtenFrom")} <q lang={details.language} dir={textDirection(details.language)}>{v.replaces}</q>
        {v.sameAs?.includes(v.replaces) && <> · {t("choosing.sameAs")}</>}
      </p>
    );
  };
  const day = new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" });
  return (
    <details className="group mt-4">
      <summary className="cursor-pointer text-sm font-semibold text-content">{t("choosing.history")}</summary>
      <p className="mt-2 text-sm text-content-muted">{t(`choosing.because.${last.why}`)}</p>
      <ol className="mt-2 space-y-3">
        {lines.map((l, i) => (
          <li key={i} className={`border-l-2 pl-3 text-sm ${l.now ? "border-primary" : ""}`}>
            <p lang={details.language} dir={textDirection(details.language)} className="break-words text-content">{l.text}</p>
            {writtenFrom(l.text)}
            <p className="mt-0.5 text-xs text-content-muted">
              {l.now && <span className="font-medium text-primary">{t("choosing.shown")} · </span>}
              {l.why} · <SentenceAuthor author={l.author} link /> · <time dateTime={l.at}>{day.format(new Date(l.at))}</time>
            </p>
          </li>
        ))}
      </ol>
    </details>
  );
}
