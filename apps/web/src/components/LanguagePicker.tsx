import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CorpusViewResponse, EditionSummary } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { addLanguage } from "../lib/corpus-client";
import { translatedName, useLanguageName } from "../lib/language-names";
import { findLanguages, type FoundLanguage } from "../lib/language-search";
import { HttpError } from "../lib/learn-client";
import { progressOf, useOwnLanguages } from "../lib/own-languages";
import { corpusPath, navigateTo, translatePath } from "../lib/routes";
import { Link } from "./Link";

const COLLAPSED = 8;
/** Adding a language does not wait longer than this: its first sentence adds it as well. */
const PATIENCE_MS = 5_000;

const primary = "shrink-0 rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-60";
const plain = "shrink-0 rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary";

export function EditionBar({ edition }: { edition: EditionSummary }) {
  const { translated, toVerify, toTranslate } = edition.counts;
  const total = translated + toVerify + toTranslate || 1;
  return (
    <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-content/10" aria-hidden>
      <div className="bg-primary" style={{ width: `${(100 * translated) / total}%` }} />
      <div className="bg-primary/50" style={{ width: `${(100 * toVerify) / total}%` }} />
    </div>
  );
}

/**
 * The languages of a corpus: the person's own first, then one field that finds any other by its name in
 * any language, whether the corpus has it (translate) or not (add it).
 */
export function LanguagePicker({ view }: { view: CorpusViewResponse }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent, did } = useSession();
  const own = useOwnLanguages();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<FoundLanguage[] | null>(null);
  const [all, setAll] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [error, setError] = useState("");
  const field = useRef<HTMLInputElement>(null);

  const { corpus } = view;
  const q = query.trim();
  const editions = new Map(view.editions.map((e) => [e.language, e]));
  const closed = corpus.closed && did !== view.plugin.ownerDID;
  const mayTranslate = view.browsable && !closed;

  useEffect(() => {
    if (!q) return setFound(null);
    let stale = false;
    const timer = setTimeout(() => void findLanguages(q, view.editions.map((e) => e.language)).then((r) => !stale && setFound(r)), 120);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [q, view]);

  async function add(tag: string) {
    setError("");
    // Logged out, nothing is asked yet: the first sentence saved adds the language.
    if (agent) {
      setAdding(tag);
      try {
        await Promise.race([addLanguage(agent, corpus.key, tag), new Promise((r) => setTimeout(r, PATIENCE_MS))]);
      } catch (err) {
        if (err instanceof HttpError && (err.status === 403 || err.status === 409)) {
          setAdding(null);
          return setError(t(err.status === 403 ? "translating.refused.closed" : "corpusView.tooManyEmpty"));
        }
        // Anything else must not keep someone from their first sentence.
        console.warn("language not added yet, its first sentence will:", err);
      }
    }
    navigateTo(translatePath("write", tag, corpus.key));
  }

  const row = (tag: string, match: string | null = null) => {
    const e = editions.get(tag);
    const p = e && progressOf(e);
    const isSource = tag === corpus.sourceLanguage;
    const label = name(tag);
    // The name that was found, else the one in the interface language: a name in itself says nothing to many.
    const other = match && match.toLowerCase() !== label.toLowerCase() ? match : translatedName(tag, i18n.language);
    return (
      <li key={tag} className="flex items-center gap-3 py-2.5">
        <div className="min-w-0 flex-1">
          <p className="break-words text-content">
            <bdi className="font-medium">{label}</bdi>{" "}
            {other && other.toLowerCase() !== label.toLowerCase() && <bdi className="text-sm text-content-muted">{other} </bdi>}
            <span className="text-xs text-content-subtle">{tag}</span>
          </p>
          {e && p && !isSource && (
            <div className="mt-1 flex items-center gap-2">
              <EditionBar edition={e} />
              <span className="w-12 shrink-0 text-right font-mono text-xs text-content-muted">
                {/* Rounded down: 100 % means that nothing is missing. */}
                {(Math.floor(p.share * 1000) / 1000).toLocaleString(i18n.language, { style: "percent", maximumFractionDigits: 1 })}
              </span>
            </div>
          )}
          {isSource && <p className="text-sm text-content-muted">{t("corpusView.source")}</p>}
          {!e && <p className="text-sm text-content-muted">{t("corpusView.absent")}</p>}
        </div>
        {view.browsable && e && p && (isSource || p.share === 1 || closed) && (
          <Link href={corpusPath(corpus.key, tag)} className={plain}>
            {t("corpusView.read")}
          </Link>
        )}
        {mayTranslate && p && !isSource && p.share < 1 && (
          <Link href={translatePath("write", tag, corpus.key)} className={primary}>
            {t("store.translate")}
          </Link>
        )}
        {mayTranslate && !e && (
          <button type="button" disabled={adding !== null} onClick={() => void add(tag)} className={primary}>
            {adding === tag ? t("corpusView.adding") : t("corpusView.add", { language: label })}
          </button>
        )}
      </li>
    );
  };

  // The languages to work on before those that are complete.
  const mine = own.filter((l) => l !== corpus.sourceLanguage && (editions.has(l) || mayTranslate)).sort((a, b) => Number(complete(a)) - Number(complete(b)));
  function complete(l: string): boolean {
    const e = editions.get(l);
    return e !== undefined && progressOf(e).share === 1;
  }
  const others = view.editions.filter((e) => !mine.includes(e.language)).map((e) => e.language);
  const listed = all ? others : others.slice(0, COLLAPSED);

  return (
    <section className="rounded-2xl border bg-surface p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold text-content">{t("corpusView.languages")}</h2>
        {mayTranslate && (
          <button type="button" onClick={() => field.current?.focus()} className={plain}>
            + {t("corpusView.addLanguage")}
          </button>
        )}
      </div>
      <input
        ref={field}
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t(mayTranslate ? "corpusView.find" : "corpusView.filter")}
        aria-label={t(mayTranslate ? "corpusView.find" : "corpusView.filter")}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        className="mt-3 w-full rounded-lg border bg-canvas px-3 py-2.5 text-base text-content outline-none placeholder:text-content-subtle focus:border-primary focus:ring-2"
      />
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}

      <div role="status">
        {q && found && found.length === 0 && <p className="mt-3 text-sm text-content-muted">{t("corpusView.noLanguage")}</p>}
      </div>
      {q ? (
        found && <ul className="mt-2 divide-y">{found.filter((f) => editions.has(f.tag) || mayTranslate).map((f) => row(f.tag, f.match))}</ul>
      ) : (
        <>
          {mine.length > 0 && (
            <>
              <h3 className="mt-4 text-sm text-content-muted">{t("corpusView.yours")}</h3>
              <ul className="divide-y">{mine.map((l) => row(l))}</ul>
              <h3 className="mt-4 border-t pt-4 text-sm text-content-muted">{t("corpusView.others", { count: others.length })}</h3>
            </>
          )}
          <ul className="divide-y">{listed.map((l) => row(l))}</ul>
          {others.length > listed.length && (
            <button type="button" onClick={() => setAll(true)} className="mt-2 text-sm text-primary hover:underline">
              {t("corpusView.showAll")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
