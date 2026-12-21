import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LEARNING_SETTINGS, type ContestScope, type PlayableLanguage, type Rating } from "@leksis/types";
import { VirtualKeyboard } from "../components/VirtualKeyboard";
import {
  answer,
  contest,
  fetchPlayableLanguages,
  fillReserve,
  languageName,
  localState,
  nextRound,
  onLocalChange,
  setPreference,
  type AnswerResult,
  type Round,
} from "../lib/learn-client";
import { splitAtMaskWord } from "../lib/learn-masks";
import { useVirtualKeyboard } from "../lib/virtual-keyboard";

type Phase = "loading" | "answer" | "almost" | "done" | "empty" | "error";

function initialStudy(): string | null {
  return new URLSearchParams(window.location.search).get("study") ?? localState().study;
}

function initialHint(): string | null {
  const stored = localState().hint;
  if (stored !== null) return stored;
  return (navigator.language || "en").split("-")[0] ?? "en";
}

/**
 * Learn, the home (ADR-0022): the cloze play screen ported from apps/elo-web. One item at a
 * time, drawn by the server near the learner's rating; the mask is chosen here, on the fly,
 * from the item's exercise document (or proposed and added to it).
 */
/** The input of a masked run: one dash per hidden grapheme, in a monospace face so letters land on them. */
function slotStyle(slots: number): CSSProperties {
  return {
    // One extra half-ch so the last letter's trailing spacing never scrolls the field.
    width: `${slots * 1.5 + 0.5}ch`,
    paddingLeft: "0.25ch",
    letterSpacing: "0.5ch",
    backgroundImage: "repeating-linear-gradient(90deg, currentColor 0 1.1ch, transparent 1.1ch 1.5ch)",
    backgroundSize: "100% 2px",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "0.2ch 100%",
  };
}

/**
 * After a lost round: contest it, if the learner has earned the right (docs: "Contesting an
 * exercise"). Either the gap is not relevant (the mask fails) or the sentence is unfit for
 * learning (the item is excluded). Either way the round is taken back.
 */
function ContestPanel({
  round,
  result,
  contests,
  onContested,
}: {
  round: Round;
  result: AnswerResult;
  contests: number;
  onContested: (rating: Rating) => void;
}) {
  const { t } = useTranslation();
  const [done, setDone] = useState<{ scope: ContestScope; rating: Rating } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = result.server?.attempt ?? null;

  async function send(scope: ContestScope) {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const res = await contest(attempt, scope, round.item.language);
      setDone({ scope, rating: res.learner });
      onContested(res.learner);
    } catch (err) {
      setError(t("learn.contestError", { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-content">
        {t(done.scope === "mask" ? "learn.contestedMask" : "learn.contestedItem", { rating: Math.round(done.rating.r) })}
      </p>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border border-dashed px-3 py-2">
      <p className="text-sm font-medium text-content">{t("learn.contestTitle")}</p>
      <p className="text-xs text-content-muted">{t("learn.contestNote", { max: LEARNING_SETTINGS.maxContests })}</p>
      {!attempt ? (
        <p className="text-xs text-content-subtle">{t("learn.contestOffline")}</p>
      ) : contests < 1 ? (
        <p className="text-xs text-content-subtle">{t("learn.contestNone")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void send("mask")} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50">
            {t("learn.contestMask")}
          </button>
          <button type="button" disabled={busy} onClick={() => void send("item")} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50">
            {t("learn.contestItem")}
          </button>
          <span className="self-center text-xs text-content-subtle">{t("learn.contestLeft", { count: contests })}</span>
        </div>
      )}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export function LearnPage() {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const [languages, setLanguages] = useState<PlayableLanguage[]>([]);
  const [study, setStudy] = useState<string | null>(initialStudy);
  const [hint, setHint] = useState<string | null>(initialHint);
  const [round, setRound] = useState<Round | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [value, setValue] = useState("");
  const [hintShown, setHintShown] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [restored, setRestored] = useState<Rating | null>(null);
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(() => localState().queue.length);
  const [contests, setContests] = useState(() => localState().contests);
  const input = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const keyboard = useVirtualKeyboard(round?.item.language ?? study, input, setValue, {
    initiallyShown: localState().keyboard,
    onShownChange: (keyboard) => setPreference({ keyboard }),
  });

  useEffect(
    () =>
      onLocalChange(() => {
        setQueued(localState().queue.length);
        setContests(localState().contests);
      }),
    [],
  );

  useEffect(() => {
    fetchPlayableLanguages()
      .then((r) => {
        setLanguages(r.languages);
        setStudy((s) => {
          if (s && r.languages.some((l) => l.language === s)) return s;
          // No stored choice: the most complete playable language that is not the reader's own.
          const own = (navigator.language || "").split("-")[0];
          return r.languages.find((l) => l.language.split("-")[0] !== own)?.language ?? r.languages[0]?.language ?? null;
        });
        if (!r.languages.length) setPhase("empty");
      })
      .catch(() => {
        // Offline: keep the stored choice, the reserve may still hold items.
        if (!localState().study) setPhase("empty");
      });
  }, []);

  // The hint language applies from the next round: changing it mid-round keeps the round.
  const hintRef = useRef(hint);
  hintRef.current = hint;
  const loadId = useRef(0);
  const load = useCallback(async () => {
    if (!study) return;
    // A newer load (language changed meanwhile) wins over a slower older one.
    const id = ++loadId.current;
    setPhase("loading");
    setValue("");
    setHintShown(false);
    setResult(null);
    setRestored(null);
    try {
      const r = await nextRound(study, hintRef.current);
      if (id !== loadId.current) return;
      setRound(r);
      setPhase(r ? "answer" : "empty");
      if (r) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    } catch (err) {
      if (id !== loadId.current) return;
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
    }
  }, [study]);

  useEffect(() => {
    if (study) setPreference({ study });
    void load();
  }, [study, load]);

  async function submit(text: string) {
    if (!round || busy || !text.trim()) return;
    setBusy(true);
    try {
      const res = await answer(round, text, phase === "almost" ? 2 : 1, hintShown);
      setResult(res);
      // Show the played mask's new rating in the exercise document card.
      const played = res.server?.mask;
      if (played) {
        setRound((r) =>
          r && {
            ...r,
            exercise: {
              ...r.exercise,
              masks: r.exercise.masks.map((m) =>
                m.id === r.mask.id ? { ...m, rating: played.after, state: played.state, plays: m.plays + (res.server?.score !== null ? 1 : 0) } : m,
              ),
            },
          },
        );
      }
      if (res.verdict === "almost") {
        setPhase("almost");
        requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      } else {
        setPhase("done");
        if (study) void fillReserve(study, hintRef.current);
        requestAnimationFrame(() => nextButton.current?.focus({ preventScroll: true }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPhase("error");
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (phase === "done") void load();
    else void submit(value);
  }

  const rating = restored ?? result?.server?.learner.after ?? round?.learner ?? (study ? localState().ratings[study] : undefined);
  const name = (tag: string) => languageName(tag, locale);
  const parts = round ? splitAtMaskWord(round.item.text, round.item.language, round.mask) : null;
  const answering = phase === "answer" || phase === "almost";

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-content">{t("learn.title")}</h1>
          <p className="mt-1 text-sm text-content-muted">{t("learn.lede")}</p>
        </div>
        <label className="flex flex-col gap-1 text-sm text-content-muted">
          {t("learn.studying")}
          <select
            value={study ?? ""}
            onChange={(e) => setStudy(e.target.value)}
            className="rounded-lg border bg-surface px-3 py-2 text-content"
          >
            {study && !languages.some((l) => l.language === study) && <option value={study}>{name(study)} · {study}</option>}
            {languages.map((l) => (
              <option key={l.language} value={l.language}>
                {name(l.language)} · {l.language}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="space-y-4 rounded-2xl border bg-surface p-5" aria-live="polite">
          {phase === "loading" && <p className="py-8 text-content-muted">{t("learn.loading")}</p>}
          {phase === "empty" && <p className="py-8 text-content-muted">{navigator.onLine === false ? t("learn.offlineEmpty") : t("learn.nothing")}</p>}
          {phase === "error" && (
            <div className="space-y-3 py-6">
              <p className="text-danger">{t("learn.error", { message: error })}</p>
              <button type="button" onClick={() => void load()} className="rounded-lg border px-4 py-2 text-sm">
                {t("learn.retry")}
              </button>
            </div>
          )}

          {round && parts && (phase === "answer" || phase === "almost" || phase === "done") && (
            <form onSubmit={onSubmit} className="space-y-4">
              <p lang={round.item.language} className="font-serif text-2xl leading-relaxed text-content">
                {parts.before}
                {/* The masked word is one unit that never breaks across lines: its visible letters,
                    then one slot per hidden letter, framed so where the word starts and ends is plain. */}
                <span className="inline-flex items-baseline whitespace-nowrap rounded-md bg-primary/5 px-1 ring-1 ring-primary/30">
                  {parts.wordBefore}
                  {answering ? (
                    <>
                      <input
                        ref={input}
                        value={value}
                        onChange={(e) => setValue(e.target.value)}
                        inputMode={keyboard.inputMode}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${t("learn.answer")} (${t("learn.slots", { count: parts.slots })})`}
                        style={slotStyle(parts.slots)}
                        className="mx-px inline-block bg-transparent font-mono text-2xl text-content focus:outline-none"
                      />
                      <sup className="ml-0.5 select-none font-sans text-[0.55rem] text-content-subtle" aria-hidden>
                        {parts.slots}
                      </sup>
                    </>
                  ) : (
                    <mark className={`rounded px-0.5 ${result?.verdict === "correct" ? "bg-primary/20 text-content" : "bg-danger/20 text-content"}`}>
                      {result?.solution ?? parts.hidden}
                    </mark>
                  )}
                  {parts.wordAfter}
                </span>
                {parts.after}
              </p>

              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs text-content-muted">
                  {t("learn.hintIn")}
                  <select
                    value={hint ?? ""}
                    onChange={(e) => {
                      const v = e.target.value || null;
                      setHint(v);
                      setPreference({ hint: v ?? "" });
                    }}
                    className="rounded-lg border bg-surface px-2 py-1.5 text-sm text-content"
                  >
                    <option value="">{t("learn.noHintLanguage")}</option>
                    {hint && !languages.some((l) => l.language === hint) && <option value={hint}>{name(hint)} · {hint}</option>}
                    {languages
                      .filter((l) => l.language !== study)
                      .map((l) => (
                        <option key={l.language} value={l.language}>
                          {name(l.language)} · {l.language}
                        </option>
                      ))}
                  </select>
                </label>
                {answering && !hintShown && round.hint && (
                  <button type="button" onClick={() => setHintShown(true)} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary">
                    {t("learn.showHint")}
                  </button>
                )}
                {answering && !round.hint && hint && <span className="text-xs text-content-subtle">{t("learn.hintUnavailable")}</span>}
              </div>
              {(hintShown || phase === "done") && round.hint && (
                <div className="rounded-lg bg-surface-muted px-4 py-3">
                  <p lang={round.hint.language} className="font-serif text-lg text-content">{round.hint.text}</p>
                  {hintShown && answering && <p className="mt-1 text-xs text-content-subtle">{t("learn.hintCost")}</p>}
                </div>
              )}

              {phase === "almost" && <p className="font-medium text-warning">{t("learn.almost")}</p>}
              {phase === "done" && result && (
                <p className={result.verdict === "correct" ? "font-medium text-primary" : "font-medium text-danger"}>
                  {result.verdict === "correct"
                    ? hintShown
                      ? t("learn.draw")
                      : t("learn.correct")
                    : `${t("learn.wrong")} ${result.solution ?? parts.hidden}`}
                </p>
              )}
              {phase === "done" && round.item.origin && (
                <p className="text-xs text-content-subtle">{t("learn.origin", { corpus: round.item.origin.corpus, address: round.item.origin.address })}</p>
              )}
              {phase === "done" && result?.verdict === "wrong" && (
                <ContestPanel round={round} result={result} contests={contests} onContested={setRestored} />
              )}
              {round.offline && <p className="text-xs text-content-subtle">{t("learn.offlineRound")}</p>}

              <div className="flex flex-wrap gap-2">
                {answering ? (
                  <>
                    <button type="submit" disabled={busy || !value.trim()} className="rounded-lg bg-primary px-5 py-2 font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50">
                      {t("learn.check")}
                    </button>
                    <button type="button" disabled={busy} onClick={() => void submit(value.trim() || "?")} className="rounded-lg border px-4 py-2 text-content hover:border-primary">
                      {t("learn.skip")}
                    </button>
                  </>
                ) : (
                  <button ref={nextButton} type="submit" className="rounded-lg bg-primary px-5 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                    {t("learn.next")}
                  </button>
                )}
                {answering && keyboard.layout && !keyboard.shown && (
                  <button type="button" onClick={() => keyboard.setShown(true)} className="ml-auto rounded-lg border px-3 py-2 text-sm text-content-muted">
                    ⌨ {t("learn.keyboardShow")}
                  </button>
                )}
              </div>

              {answering && keyboard.shown && keyboard.layout && (
                <VirtualKeyboard
                  layout={keyboard.layout}
                  language={round.item.language}
                  onKey={keyboard.insert}
                  onBackspace={keyboard.backspace}
                  onEnter={() => void submit(value)}
                  onHide={() => keyboard.setShown(false)}
                />
              )}
              {answering && !keyboard.layout && <p className="text-xs text-content-subtle">{t("learn.keyboardNone")}</p>}
            </form>
          )}
        </section>

        <aside className="space-y-4">
          <div className="rounded-2xl border bg-surface p-4">
            <h2 className="text-sm font-semibold text-content">{t("learn.ratingTitle", { language: study ? name(study) : "—" })}</h2>
            <p className="mt-1 font-mono text-3xl text-content">{rating ? Math.round(rating.r) : "—"}</p>
            <p className="mt-1 text-xs text-content-muted">{t("learn.ratingNote", { rd: rating ? Math.round(rating.rd) : "—" })}</p>
          </div>
          {round && phase === "done" && (
            <div className="rounded-2xl border bg-surface p-4">
              <h2 className="text-sm font-semibold text-content">{t("learn.exerciseTitle")}</h2>
              <p className="mt-1 text-xs text-content-muted">{t("learn.exerciseNote")}</p>
              <ul className="mt-2 space-y-1 text-xs">
                {round.exercise.masks.map((m) => (
                  <li key={m.id} className={`flex justify-between gap-2 ${m.id === round.mask.id ? "font-semibold text-content" : "text-content-muted"}`}>
                    <span>
                      {t("learn.maskLine", { kind: t(`learn.kinds.${m.kind}`), rating: Math.round(m.rating.r), rd: Math.round(m.rating.rd), plays: m.plays })}
                    </span>
                    <span className={m.state === "proven" ? "text-primary" : m.state === "failed" ? "text-danger" : ""}>
                      {m.id === round.mask.id ? t("learn.playing") : t(`learn.maskState.${m.state}`)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="rounded-2xl border bg-surface p-4">
            <h2 className="text-sm font-semibold text-content">{t("learn.whyTitle")}</h2>
            <p className="mt-1 text-xs text-content-muted">
              {result?.server && result.server.score !== null
                ? t("learn.whyAfter", {
                    before: Math.round(result.server.learner.before.r),
                    after: Math.round(result.server.learner.after.r),
                    weight: result.server.learner.weight.toFixed(2),
                  })
                : t("learn.whyBefore")}
            </p>
            <p className="mt-2 text-xs text-content-muted">{t("learn.queue", { count: queued })}</p>
            <p className="mt-1 text-xs text-content-muted">{t("learn.contestLeft", { count: contests })}</p>
          </div>
        </aside>
      </div>
    </main>
  );
}
