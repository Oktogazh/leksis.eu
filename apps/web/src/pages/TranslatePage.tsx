import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import {
  cleanSegmentText, INTERFACE_CORPUS, isContributionLanguage, SENTENCE_FILTERS, segmentRecord,
  type CorpusViewResponse, type SentenceFilter, type SentenceRow,
} from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { Link } from "../components/Link";
import { PublicNotice } from "../components/PublicNotice";
import { ReadLanguageSelect, readingLanguage } from "../components/ReadLanguageSelect";
import { SentenceChoice, useToChoose } from "../components/SentenceChoice";
import { SentenceDetails, useSentenceState } from "../components/SentenceDetails";
import { TranslationsStatus } from "../components/TranslationsStatus";
import { fetchSentence, fetchSentences } from "../lib/corpus-client";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { fetchCorpus, HttpError } from "../lib/learn-client";
import { dataText, errorText } from "../lib/data-texts";
import { progressOf, sentenceRange } from "../lib/own-languages";
import { corpusPath, translatePath } from "../lib/routes";
import { oneLine, whyNot } from "../lib/segment-check";
import { draft, keepDraft, loginAsked, loginDropped, onTranslationsChange, ownText, placeOf, saveTranslation, stopAt, stoppedAt, translations } from "../lib/translations";
import { usePageTitle } from "../lib/page-title";
import { useSentence } from "../lib/use-sentence";

/** Sentences fetched ahead, so that the next one shows at once. */
const AHEAD = 20;
const FEW = 8;

const touch = () => window.matchMedia("(pointer: coarse)").matches;

function fromAddress(): { address: number | null; filter: SentenceFilter } {
  const q = new URLSearchParams(window.location.search);
  const n = Number(q.get("n"));
  const filter = SENTENCE_FILTERS.find((f) => f === q.get("filter")) ?? "to-translate";
  return { address: Number.isSafeInteger(n) && n > 0 ? n : null, filter };
}

/** Steps close enough for every sentence to be seen to count: 5, 10, 25, 50, then every 50. */
function step(done: number, total: number): { before: number; goal: number } {
  const steps = [0, 5, 10, 25, 50];
  while (steps[steps.length - 1]! <= done) steps.push(steps[steps.length - 1]! + 50);
  const i = steps.findIndex((s) => s > done);
  return { before: steps[i - 1]!, goal: Math.min(steps[i]!, Math.max(total, 1)) };
}

/**
 * Translating a corpus (translation plan §4): one sentence, one field, "Save and next". Everything
 * else is a tap away. Nothing waits for the network but the very first sentence (lib/translations.ts).
 */
export function TranslatePage({ corpus, language }: { corpus: string; language: string }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { status, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { outbox, obstacle } = useSyncExternalStore(onTranslationsChange, translations);
  const stateOf = useSentenceState();

  const [filter] = useState(() => fromAddress().filter);
  const [view, setView] = useState<CorpusViewResponse | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [row, setRow] = useState<SentenceRow | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "end" | "error">("loading");
  const [error, setError] = useState("");
  /** Null: nothing typed, the field holds the text there is. */
  const [input, setInput] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [more, setMore] = useState(false);
  /** The sentence just saved, to come back to it in one tap. */
  const [saved, setSaved] = useState<SentenceRow | null>(null);
  /** The version just chosen, to come back to it in one tap. */
  const [chose, setChose] = useState<{ row: SentenceRow; text: string } | null>(null);
  /** The field is wanted, though there is something to choose first. */
  const [writing, setWriting] = useState(false);
  /** Sentences without a text before this visit that have one now. */
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  /** How many sentences a language needs that the corpus does not have yet. */
  const [absent, setAbsent] = useState<number | null>(null);
  const asked = useRef(false);

  const field = useRef<HTMLTextAreaElement>(null);
  const card = useRef<HTMLDivElement>(null);
  /** What follows, in order, and the last address fetched; `null` at the end of the corpus. */
  const queue = useRef<SentenceRow[]>([]);
  const cursor = useRef<number | null>(0);
  /** Sentences seen in this visit, to go back to them. */
  const trail = useRef<SentenceRow[]>([]);
  const filling = useRef<Promise<void> | null>(null);
  /** Changing the language read starts over: what was on its way is dropped. */
  const run = useRef(0);

  // ---- fetching

  const fill = useCallback((): Promise<void> => {
    if (cursor.current === null || !from) return Promise.resolve();
    const mine = run.current;
    filling.current ??= fetchSentences({ corpus, language, from, filter, after: cursor.current, limit: AHEAD })
      .then((page) => {
        if (mine !== run.current) return;
        queue.current.push(...page.sentences);
        cursor.current = page.next;
        if (!page.added && filter === "to-translate") setAbsent(page.total);
      })
      .finally(() => {
        if (mine === run.current) filling.current = null;
      });
    return filling.current;
  }, [corpus, language, from, filter]);

  const show = useCallback(
    (next: SentenceRow) => {
      const place = placeOf(corpus, language, next.address);
      setRow(next);
      setInput(draft(place));
      setProblem("");
      setWriting(draft(place) !== null);
      setPhase("ready");
      window.history.replaceState(null, "", translatePath(corpus, language, next.address, filter));
    },
    [corpus, language, filter],
  );

  /** Show the next sentence of the queue; those translated since they were fetched are passed over. */
  const advance = useCallback(async () => {
    const mine = run.current;
    for (;;) {
      const next = queue.current.shift();
      if (next) {
        if (filter === "to-translate" && ownText(corpus, language, next.address)) continue;
        show(next);
        stopAt(corpus, language, next.address);
        if (queue.current.length < FEW) void fill().catch(() => undefined);
        return;
      }
      if (cursor.current === null) return setPhase("end");
      setPhase("loading");
      try {
        await fill();
      } catch (err) {
        if (mine !== run.current) return;
        setError(errorText(err));
        return setPhase("error");
      }
      if (mine !== run.current) return;
    }
  }, [corpus, language, filter, fill, show]);

  useEffect(() => {
    let stale = false;
    fetchCorpus(corpus).then(
      (v) => {
        if (stale) return;
        setView(v);
        setFrom((f) => f ?? readingLanguage(v, language, i18n.language));
      },
      (err: Error) => {
        if (stale) return;
        setError(err instanceof HttpError && err.status === 404 ? t("corpusView.notFound") : errorText(err));
        setPhase("error");
      },
    );
    return () => {
      stale = true;
    };
  }, [corpus, language, i18n, t]);

  const possible = isContributionLanguage(language) && view !== null && view.browsable && language !== view.corpus.sourceLanguage && !(view.corpus.closed && did !== view.plugin.ownerDID);

  /** Open at a sentence, or where the person stopped, or at the beginning. */
  const start = useCallback(
    async (address: number | null) => {
      if (!from) return;
      const mine = ++run.current;
      queue.current = [];
      filling.current = null;
      setPhase("loading");
      try {
        if (address !== null) {
          const [first] = (await fetchSentences({ corpus, language, from, filter: "all", after: address - 1, limit: 1 })).sentences;
          if (mine !== run.current) return;
          if (first) {
            show(first);
            cursor.current = first.address;
            void fill().catch(() => undefined);
            return;
          }
        }
        const stopped = stoppedAt(corpus, language) ?? 0;
        cursor.current = Math.max(0, stopped - 1);
        await fill();
        if (mine !== run.current) return;
        // Nothing left after the place where they stopped: from the beginning.
        if (stopped > 0 && cursor.current === null && !queue.current.some((r) => !ownText(corpus, language, r.address))) {
          queue.current = [];
          cursor.current = 0;
        }
        await advance();
      } catch (err) {
        if (mine !== run.current) return;
        setError(errorText(err));
        setPhase("error");
      }
    },
    [corpus, language, from, show, fill, advance],
  );

  useEffect(() => {
    if (possible) void start(fromAddress().address);
  }, [possible, start]);

  // The network is back: go on from where it stopped.
  useEffect(() => {
    if (phase !== "error" || !from) return;
    const again = () => void start(fromAddress().address);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [phase, from, start]);

  // ---- the field

  // A finger would open the keyboard over a page not read yet: only a real keyboard gets the field at once.
  const opened = useRef(false);
  useEffect(() => {
    if (phase !== "ready") opened.current = false;
    else if (!opened.current) {
      opened.current = true;
      if (!touch()) field.current?.focus({ preventScroll: true });
    }
  }, [phase]);


  /** On a phone, the sentence, the field and its button stay together above the on-screen keyboard. */
  const reveal = useCallback(() => {
    const box = card.current?.getBoundingClientRect();
    const seen = window.visualViewport;
    if (!touch() || !box || !seen || document.activeElement !== field.current) return;
    // Too long to fit: the end of the sentence, the field and the button, rather than its beginning.
    const top = box.height + 16 <= seen.height ? box.top - seen.offsetTop - 8 : box.bottom - (seen.offsetTop + seen.height) + 8;
    if (Math.abs(top) > 4) window.scrollBy({ top, behavior: "smooth" });
  }, []);
  useEffect(() => {
    const seen = window.visualViewport;
    // The keyboard opening or closing.
    seen?.addEventListener("resize", reveal);
    return () => seen?.removeEventListener("resize", reveal);
  }, [reveal]);
  useEffect(() => {
    if (row) reveal();
  }, [row, reveal]);

  const place = row && placeOf(corpus, language, row.address);
  // A sentence that has a text to verify, or several, is chosen before it is written: the versions take
  // the place of the field, one tap away. Nothing of this is read for a sentence still to translate.
  const maybeChoice = possible && row !== null && row.text !== null && (row.disputed || row.state === "to-verify");
  const sentence = useSentence(corpus, language, row && (more || maybeChoice) ? row.address : null, from);
  const toChoose = useToChoose(sentence);
  const choosing = maybeChoice && !writing && (sentence.details ? toChoose : !sentence.failed);
  // Rows are fetched ahead: what was just read about the sentence is newer.
  const live = row && sentence.details ? { ...row, text: sentence.details.text, state: sentence.details.state, outdated: sentence.details.outdated, disputed: sentence.details.disputed } : row;
  const current = live ? (ownText(corpus, language, live.address)?.text ?? live.text) : null;
  const value = input ?? current ?? "";
  const typed = cleanSegmentText(value);
  /** One after the other: choosing goes on to the next, like saving. */
  const inTurn = filter === "disputed" || filter === "to-verify";

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value, phase, choosing]);
  // Settled, the versions give way to the field: the button that had the focus is gone with them.
  useEffect(() => {
    if (!choosing && document.activeElement === document.body && !touch()) field.current?.focus({ preventScroll: true });
  }, [choosing]);

  function type(text: string) {
    // One sentence, one line: a pasted line break is a space.
    const line = oneLine(text);
    setInput(line);
    setProblem("");
    if (place) keepDraft(place, cleanSegmentText(line) === (current ?? "") ? null : line);
  }

  const marks = corpus === INTERFACE_CORPUS && row ? [...new Set(row.source.text.match(/\{\{\s*[^{}]+?\s*\}\}/g) ?? [])] : [];
  function insert(mark: string) {
    const el = field.current;
    const [a, b] = el ? [el.selectionStart, el.selectionEnd] : [value.length, value.length];
    type(value.slice(0, a) + mark + value.slice(b));
    requestAnimationFrame(() => {
      el?.focus({ preventScroll: true });
      el?.setSelectionRange(a + mark.length, a + mark.length);
    });
  }

  // ---- moving

  const move = (next: () => void) => {
    if (row) trail.current.push(row);
    next();
    field.current?.focus({ preventScroll: true });
  };
  const skip = () => move(() => void advance());

  function onChosen(text: string) {
    if (!row || !inTurn) return;
    setSaved(null);
    setChose({ row, text });
    trail.current.push(row);
    void advance();
  }
  const write = () => {
    setWriting(true);
    requestAnimationFrame(() => field.current?.focus({ preventScroll: true }));
  };

  /** Open another sentence, the present one coming next. */
  const open = (other: SentenceRow) => {
    if (row && row.address !== other.address) queue.current.unshift(row);
    show(other);
    field.current?.focus({ preventScroll: true });
  };
  async function back() {
    if (!row || !from) return;
    const last = trail.current.pop();
    if (last) return open(last);
    try {
      const before = (await fetchSentence(corpus, language, row.address, from)).neighbours.filter((n) => n.address < row.address).at(-1);
      if (before) open(before);
    } catch {
      // Without a connection there is nothing to go back to.
    }
  }

  function save() {
    if (!row || !view || !typed) return;
    if (typed === current) return skip();
    const wrong = whyNot(t, corpus, row.label, language, typed);
    if (wrong) return setProblem(wrong);
    const renders = { corpus, address: row.address, language: row.source.language, text: row.source.text, url: window.location.origin + corpusPath(corpus), ...(row.label && { label: row.label }) };
    saveTranslation(segmentRecord({ text: typed, language, renders, replaces: current }), row.text === null, view.corpus.licence);
    if (row.text === null) setFresh((s) => new Set(s).add(row.address));
    setSaved(row);
    setChose(null);
    move(() => void advance());
    // Asked once: the next ones wait here, and the page says so.
    if (status === "disconnected" && !asked.current) {
      asked.current = true;
      loginAsked();
      requestLogin(t("translating.loginReason"), loginDropped);
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    // Enter also ends the composition of a character (229: Safari says it no other way).
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === "Enter" && !e.altKey && e.target === field.current) {
      e.preventDefault();
      if (!e.repeat) save();
    } else if (e.altKey && e.key === "ArrowDown") {
      e.preventDefault();
      skip();
    } else if (e.altKey && e.key === "ArrowUp") {
      e.preventDefault();
      void back();
    }
  }

  // ---- progress

  const edition = view?.editions.find((e) => e.language === language);
  const waitingHere = outbox.filter((x) => x.first && x.state !== "refused" && x.record.renders.corpus === corpus && x.record.language === language).map((x) => x.record.renders.address);
  // Texts of an earlier visit may or may not be in the counts just read: those are read again, once, when
  // everything has arrived. The texts of this visit are simply added to them.
  const former = useRef<boolean | null>(null);
  former.current ??= waitingHere.length > 0;
  const arrived = waitingHere.length === 0;
  useEffect(() => {
    if (!arrived || !former.current) return;
    former.current = false;
    fetchCorpus(corpus).then(
      (v) => {
        setView(v);
        setFresh(new Set());
      },
      () => undefined,
    );
  }, [arrived, corpus]);
  const total = edition ? progressOf(edition).total : (absent ?? (view ? sentenceRange(view.editions).least : 0));
  const done = Math.min(total, (edition ? progressOf(edition).done : 0) + new Set([...fresh, ...waitingHere]).size);
  const { before, goal } = step(done, total);
  const reached = fresh.size > 0 && done === before;
  const n = (x: number) => x.toLocaleString(i18n.language);

  const savedText = saved && ownText(corpus, language, saved.address);
  const title = t("translating.title", { language: name(language) });
  usePageTitle(title, view && dataText(view.corpus.title));

  return (
    <main id="main-content" className="mx-auto w-full max-w-2xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
      <Link href={corpusPath(corpus)} className="text-sm text-primary hover:underline">
        ← {view ? dataText(view.corpus.title) : t("nav.store")}
      </Link>
      <h1 className="mt-1 text-xl font-semibold tracking-tight text-content sm:text-2xl">{title}</h1>

      {view && !possible && (
        <p className="mt-4 rounded-xl bg-surface-muted p-4 text-sm text-content">
          {t(!view.browsable ? "corpusView.private" : !isContributionLanguage(language) ? "translating.notALanguage" : view.corpus.closed ? "translating.refused.closed" : "translating.sourceItself")}
        </p>
      )}

      {possible && (
        <div className="mt-2">
          <div className="flex items-baseline justify-between gap-3 text-sm text-content-muted">
            <span>{t("translating.progress", { done: n(done), total: n(total) })}</span>
            <span className={reached ? "font-medium text-primary" : ""}>{done >= total ? "" : reached && done > 0 ? t("translating.reached", { count: done }) : t("translating.nextGoal", { goal: n(goal) })}</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-content/10" role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}>
            <div className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${reached && done > 0 ? 100 : (100 * (done - before)) / Math.max(1, goal - before)}%` }} />
          </div>
        </div>
      )}

      {phase === "error" && (
        <div className="mt-4 space-y-3 rounded-2xl border bg-surface p-5">
          <p className="text-content">{view ? t("translating.loadError") : error}</p>
          <button type="button" onClick={() => (view ? void start(fromAddress().address) : window.location.reload())} className="rounded-lg border px-4 py-2 text-sm text-content hover:border-primary">
            {t("learn.retry")}
          </button>
        </div>
      )}
      {phase === "loading" && (!view || possible) && <p className="mt-6 text-content-muted">{t("common.loading")}</p>}

      {phase === "end" && (
        <div className="mt-4 rounded-2xl border bg-surface p-5">
          <p className="text-lg font-semibold text-content">{t(inTurn ? "choosing.end" : filter === "to-translate" && done >= total ? "translating.complete" : "translating.end")}</p>
          {filter === "to-translate" && done < total && <p className="mt-1 text-sm text-content-muted">{t("translating.left", { count: total - done })}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            {(filter !== "to-translate" || done < total) && (
              <button
                type="button"
                onClick={() => {
                  queue.current = [];
                  cursor.current = 0;
                  void advance();
                }}
                className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover"
              >
                {t("translating.again")}
              </button>
            )}
            <Link href={corpusPath(corpus, language)} className="rounded-lg border px-4 py-2 text-content hover:border-primary">
              {t("translating.seeAll")}
            </Link>
          </div>
        </div>
      )}

      {phase === "ready" && row && view && from && (
        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            save();
          }}
          onKeyDown={onKeyDown}
          className="mt-3"
        >
          <div ref={card} className="rounded-2xl border bg-surface p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <ReadLanguageSelect view={view} language={language} value={from} onChange={setFrom} />
              <div className="flex shrink-0 items-center gap-1 text-sm text-content-subtle">
                <button type="button" onClick={() => void back()} aria-label={t("translating.previous")} title={`${t("translating.previous")} (Alt + ↑)`} className="rounded-lg px-2.5 py-1 text-base text-content-muted hover:bg-surface-muted hover:text-content">
                  <span aria-hidden>‹</span>
                </button>
                <span>{t("translating.number", { number: n(row.address) })}</span>
              </div>
            </div>

            <p id="to-translate" lang={row.source.language} dir={textDirection(row.source.language)} aria-live="polite" className={`mt-3 font-serif text-content sm:text-2xl sm:leading-relaxed ${row.source.text.length > 160 ? "text-lg leading-snug" : "text-xl leading-relaxed"}`}>
              {row.source.text}
            </p>
            {row.source.language !== from && <p className="mt-1 text-xs text-content-subtle">{t("translating.notInFrom", { language: name(from), shown: name(row.source.language) })}</p>}

            {choosing && (
              <div className="mt-4 min-h-[9rem]">
                {sentence.details ? <SentenceChoice sentence={sentence} focus={!touch()} onChosen={onChosen} /> : <p lang={language} dir={textDirection(language)} className="break-words rounded-xl border bg-canvas p-3 font-serif text-lg leading-relaxed text-content-muted">{current}</p>}
              </div>
            )}
            {!choosing && (
              <>
              <textarea
                ref={field}
                value={value}
                onChange={(e) => type(e.target.value)}
                onFocus={reveal}
                rows={2}
                lang={language}
                dir={textDirection(language)}
                enterKeyHint="next"
                aria-label={title}
                aria-describedby={problem ? "to-translate translating-problem" : "to-translate"}
                aria-invalid={problem !== ""}
                placeholder={t("translating.placeholder", { language: name(language) })}
                className="mt-3 block w-full resize-none overflow-hidden rounded-xl border bg-canvas px-3 py-2.5 font-serif text-xl leading-relaxed text-content outline-none placeholder:font-sans placeholder:text-base placeholder:text-content-subtle focus:border-primary focus:ring-2"
              />
              {marks.length > 0 && (
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-content-muted">
                  {t("translating.keepMarks")}
                  {marks.map((m) => (
                    <button key={m} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(m)} title={t("translating.insertMark")} className="rounded border bg-canvas px-1.5 py-0.5 font-mono text-content hover:border-primary">
                      {m}
                    </button>
                  ))}
                </div>
              )}
              {problem && <p id="translating-problem" role="alert" className="mt-2 text-sm text-danger">{problem}</p>}
              {current !== null && (
                <p className="mt-2 text-sm text-content-muted">
                  {stateOf(live ?? row, corpus, language).label}
                  {!ownText(corpus, language, row.address) && `. ${t("translating.correcting")}`}
                </p>
              )}
              <PublicNotice licence={view.corpus.licence} />
              </>
            )}

            <div className="mt-3 flex items-center gap-2">
              {/* The field keeps the focus, so the on-screen keyboard stays open from one sentence to the next. */}
              {!choosing && <button type="submit" disabled={!typed} onMouseDown={(e) => e.preventDefault()} className="rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-fg hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50">
                {t("translating.save")}
              </button>}
              <button type="button" onClick={skip} onMouseDown={(e) => e.preventDefault()} title="Alt + ↓" className="rounded-lg border px-4 py-2.5 text-content hover:border-primary">
                {t("translating.skip")}
              </button>
              {choosing && (
                <button type="button" onClick={write} className="rounded-lg px-3 py-2.5 text-sm text-content-muted hover:text-content">
                  {t("choosing.write")}
                </button>
              )}
              <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="ml-auto rounded-lg px-3 py-2.5 text-sm text-content-muted hover:text-content">
                {t("translating.more")} <span aria-hidden>{more ? "▴" : "▾"}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="mt-3 space-y-2">
        <p role="status" className="flex min-h-[1.5rem] items-baseline gap-2 text-sm text-content-muted">
          {chose && (phase !== "ready" || row?.address !== chose.row.address) && (
            <>
              <span className="shrink-0">{t("choosing.yourChoice")}</span>
              <span lang={language} dir={textDirection(language)} className="min-w-0 truncate font-serif text-content">{chose.text}</span>
              <button type="button" onClick={() => open(chose.row)} className="shrink-0 text-primary hover:underline">
                {t("choosing.change")}
              </button>
            </>
          )}
          {saved && savedText && (phase !== "ready" || row?.address !== saved.address) && (
            <>
              <span className="shrink-0">{t(savedText.state === "waiting" ? (status === "connected" && !obstacle ? "translating.saving" : "translating.kept") : savedText.version === "waiting" ? "translating.savedProposal" : "translating.saved")}</span>
              <span lang={language} dir={textDirection(language)} className="min-w-0 truncate font-serif text-content">{savedText.text}</span>
              <button type="button" onClick={() => {
                  open(saved);
                  write();
                }} className="shrink-0 text-primary hover:underline">
                {t("translating.edit")}
              </button>
            </>
          )}
        </p>
        <TranslationsStatus
          onOpen={(x) => {
            const { address, corpus: c } = x.record.renders;
            if (c === corpus && x.record.language === language) void start(address);
            else window.location.assign(translatePath(c, x.record.language, address));
          }}
        />
      </div>
      {phase === "ready" && row && from && more && <SentenceDetails corpus={corpus} language={language} row={live ?? row} sentence={sentence} choosing={choosing} />}
      {phase === "ready" && <p className="mt-6 hidden text-xs text-content-subtle [@media(pointer:fine)]:block">{t("translating.keys")}</p>}
    </main>
  );
}
