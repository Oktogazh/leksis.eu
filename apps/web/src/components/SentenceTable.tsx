import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, SENTENCE_FILTERS, type CorpusViewResponse, type SentenceFilter, type SentenceRow } from "@leksis/types";
import { fetchSentences } from "../lib/corpus-client";
import { textDirection } from "../lib/language-search";
import { translatePath } from "../lib/routes";
import { onTranslationsChange, ownText, translations } from "../lib/translations";
import { Link } from "./Link";
import { SentenceDialog } from "./SentenceDialog";
import { ReadLanguageSelect, readingLanguage } from "./ReadLanguageSelect";
import { useSentenceState } from "./SentenceDetails";

const PAGE = 50;

/** A corpus in one language, sentence by sentence; each opens in the Translate screen. */
export function SentenceTable({ view, language, mayTranslate }: { view: CorpusViewResponse; language: string; mayTranslate: boolean }) {
  const { t, i18n } = useTranslation();
  useSyncExternalStore(onTranslationsChange, translations);
  const stateOf = useSentenceState();
  const corpus = view.corpus.key;
  const isSource = language === view.corpus.sourceLanguage;
  const [from, setFrom] = useState(() => readingLanguage(view, language, i18n.language));
  const [filter, setFilter] = useState<SentenceFilter>("all");
  const [rows, setRows] = useState<SentenceRow[]>([]);
  const [total, setTotal] = useState<number | null>(null);
  const [next, setNext] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  /** The sentence of the corpus's own language being corrected. */
  const [open, setOpen] = useState<number | null>(null);
  const run = useRef(0);

  const load = useCallback(
    async (after: number) => {
      const mine = ++run.current;
      setFailed(false);
      try {
        const page = await fetchSentences({ corpus, language, from, filter, after, limit: PAGE });
        if (mine !== run.current) return;
        setRows((r) => (after ? [...r, ...page.sentences] : page.sentences));
        setTotal(page.total);
        setNext(page.next);
      } catch {
        if (mine === run.current) setFailed(true);
      }
    },
    [corpus, language, from, filter],
  );
  useEffect(() => {
    setRows([]);
    setTotal(null);
    setNext(null);
    void load(0);
  }, [load]);

  // The app's English is written in its code. The corpus's own sentences have nothing to translate.
  const mayCorrect = mayTranslate && isSource && corpus !== INTERFACE_CORPUS;
  const disputed = view.editions.find((e) => e.language === language)?.counts.disputed ?? 0;
  const filters = SENTENCE_FILTERS.filter((f) => !isSource || (disputed > 0 && (f === "all" || f === "disputed")));
  const inTurn = mayTranslate && !isSource && (filter === "disputed" || filter === "to-verify") ? rows[0] : undefined;

  const n = (x: number) => x.toLocaleString(i18n.language);
  const cell = "min-w-0 font-serif text-base leading-relaxed";
  return (
    <section className="mt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {filters.length > 0 && (
          <div role="group" aria-label={t("translating.filter.label")} className="flex flex-wrap gap-2">
            {filters.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={`rounded-full border px-3 py-1 text-sm ${filter === f ? "border-primary bg-primary/10 font-medium text-content" : "bg-surface text-content-muted hover:border-primary"}`}
              >
                {t(`translating.filter.${f}`)}
                {filter === f && total !== null && <span className="ml-1.5 font-mono text-xs">{n(total)}</span>}
              </button>
            ))}
          </div>
        )}
        <ReadLanguageSelect view={view} language={language} value={from} onChange={setFrom} />
      </div>
      {inTurn && (
        <Link href={translatePath(corpus, language, inTurn.address, filter)} className="mt-4 inline-block rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
          {t(filter === "disputed" ? "choosing.chooseInTurn" : "choosing.verifyInTurn")}
        </Link>
      )}
      {mayCorrect && <p className="mt-4 text-sm text-content-muted">{t("choosing.tableNotice")}</p>}

      {failed && (
        <p className="mt-4 text-sm text-content">
          {t("translating.loadError")}{" "}
          <button type="button" onClick={() => void load(rows.at(-1)?.address ?? 0)} className="text-primary hover:underline">
            {t("learn.retry")}
          </button>
        </p>
      )}
      {total === null && !failed && <p className="mt-4 text-content-muted">{t("common.loading")}</p>}
      {total === 0 && <p className="mt-4 text-content-muted">{t("translating.filter.none")}</p>}

      {rows.length > 0 && (
        <ul className="mt-4 divide-y rounded-2xl border bg-surface">
          {rows.map((r) => {
            const own = ownText(corpus, language, r.address);
            const text = own?.text ?? r.text;
            const state = stateOf(r, corpus, language);
            const content = (
              <>
                <span className="font-mono text-xs text-content-subtle sm:pt-1.5">{n(r.address)}</span>
                <span lang={r.source.language} dir={textDirection(r.source.language)} className={`${cell} text-content-muted`}>{r.source.text}</span>
                <span className="min-w-0">
                  {text && r.source.language !== language && <span lang={language} dir={textDirection(language)} className={`${cell} block text-content`}>{text}</span>}
                  {(!isSource || r.disputed) && <span className={`text-xs ${state.tone}`}>{state.label}</span>}
                </span>
              </>
            );
            const grid = "grid gap-x-4 gap-y-1 px-4 py-3 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(0,1fr)]";
            return (
              <li key={r.address}>
                {mayTranslate && !isSource ? (
                  <Link href={translatePath(corpus, language, r.address, filter)} className={`${grid} hover:bg-surface-muted`}>
                    {content}
                  </Link>
                ) : mayCorrect ? (
                  <button type="button" onClick={() => setOpen(r.address)} className={`${grid} w-full text-left hover:bg-surface-muted`}>
                    {content}
                  </button>
                ) : (
                  <div className={grid}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {open !== null && <SentenceDialog corpus={corpus} address={open} texts={[{ language, from: null }]} title={t("translating.number", { number: n(open) })} onClose={() => setOpen(null)} />}
      {next !== null && (
        <button type="button" onClick={() => void load(next)} className="mt-3 rounded-lg border bg-surface px-4 py-2 text-sm text-content hover:border-primary">
          {t("translating.showMore")}
        </button>
      )}
    </section>
  );
}
