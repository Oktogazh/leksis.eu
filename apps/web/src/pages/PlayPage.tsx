import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { LEARNING_SETTINGS, type ContestReason, type ContestResponse, type PlayableLanguage } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { AskWhichIsBetter, Improve } from "../components/Improve";
import { LanguageBar } from "../components/LanguageBar";
import { Link } from "../components/Link";
import { PracticeNotice, PracticeStreak } from "../components/Practice";
import { VirtualKeyboard } from "../components/VirtualKeyboard";
import {
  answer,
  contest,
  fetchPlayableLanguages,
  fillReserve,
  HttpError,
  localState,
  nextRound,
  onLocalChange,
  setPreference,
  type AnswerResult,
  type Round,
} from "../lib/learn-client";
import { courseTitle, fetchCourse, knownCourse, syncLessons } from "../lib/course-client";
import { hintLanguages } from "../lib/hint-language";
import { useLanguageName } from "../lib/language-names";
import { noteRound } from "../lib/practice";
import { graphemes, splitAtMaskWord } from "../lib/learn-masks";
import { playPath, navigateTo, pluginPath, storePath } from "../lib/routes";
import { useVirtualKeyboard } from "../lib/virtual-keyboard";
import { usePageTitle } from "../lib/page-title";

type Phase = "loading" | "answer" | "almost" | "done" | "empty" | "error" | "closed";

function initialStudy(): string | null {
  return new URLSearchParams(window.location.search).get("study") ?? localState().study;
}

/**
 * Play, the home (ADR-0022): the cloze play screen ported from apps/elo-web. One item at a
 * time, drawn by the server near the learner's rating; the mask is chosen here, on the fly,
 * from the item's exercise document (or proposed and added to it).
 */
/** East Asian Width W/F ranges: glyphs a monospace face draws two columns wide. */
const WIDE = /[\u1100-\u115F\u2E80-\u303E\u3041-\u33FF\u3400-\u4DBF\u4E00-\u9FFF\uA000-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6\u{20000}-\u{3FFFD}]/u;

/**
 * The input of a gap: exactly one dash per hidden grapheme, in a monospace face so each letter
 * lands on its dash. Each slot is 1.5ch (1ch letter + 0.5ch spacing); the dash under it is 1ch.
 * The dashes are drawn in the content box only, and a few px of right padding hold the caret,
 * so no partial dash ever shows and the field never scrolls (it accepts no more than the slots).
 */
function slotStyle(slots: number, wide: boolean): CSSProperties {
  // A wide glyph (East Asian Width W/F: ideographs, kana, Hangul) takes 1ic, not 1ch.
  const glyph = wide ? "1ic" : "1ch";
  const span = `calc(${slots} * (${glyph} + 0.5ch))`;
  return {
    width: `calc(${span} + 4px)`,
    paddingLeft: "0.25ch",
    paddingRight: "calc(4px - 0.25ch)",
    letterSpacing: "0.5ch",
    backgroundImage: `repeating-linear-gradient(90deg, currentColor 0 ${glyph}, transparent ${glyph} calc(${glyph} + 0.5ch))`,
    backgroundSize: `${span} 2px`,
    backgroundRepeat: "no-repeat",
    backgroundOrigin: "content-box",
    backgroundPosition: "0 100%",
  };
}

/**
 * After a lost round, once the correction is shown: contest it, if the learner has earned the
 * right (docs: "Contesting an exercise"). Either their answer fits too, offered only when they
 * typed letters, or the exercise is unfit for learning, always shown. Both remove the gap and
 * take the round back; a second unfit gap removes the sentence, which the server decides.
 */
function ContestPanel({
  round,
  result,
  typed,
  contests,
}: {
  round: Round;
  result: AnswerResult;
  /** The learner's last answer holds letters: it may fit the sentence too. */
  typed: boolean;
  contests: number;
}) {
  const { t } = useTranslation();
  const [done, setDone] = useState<(ContestResponse & { reason: ContestReason }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const attempt = result.server?.attempt ?? null;

  async function send(reason: ContestReason) {
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      const res = await contest(attempt, reason, round.item.language);
      setDone({ ...res, reason });
    } catch (err) {
      setError(t("learn.contestError", { message: err instanceof Error ? err.message : String(err) }));
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <p className="rounded-lg bg-surface-muted px-3 py-2 text-sm text-content">
        {t(done.scope === "item" ? "learn.contestedItem" : done.reason === "alternative" ? "learn.contestedAlternative" : "learn.contestedMask", { rating: Math.round(done.learner.r) })}
      </p>
    );
  }
  return (
    <div className="space-y-2 rounded-lg border border-dashed px-3 py-2">
      <p className="text-sm font-medium text-content">{t("learn.contestTitle")}</p>
      <p className="text-xs text-content-muted">{t("learn.contestNote", { max: LEARNING_SETTINGS.maxContests })}</p>
      <div className="flex flex-wrap gap-2">
        {typed && (
          <button type="button" disabled={busy || !attempt || contests < 1} onClick={() => void send("alternative")} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50">
            {t("learn.contestAlternative")}
          </button>
        )}
        <button type="button" disabled={busy || !attempt || contests < 1} onClick={() => void send("unfit")} className="rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50">
          {t("learn.contestUnfit")}
        </button>
        <span className="self-center text-xs text-content-subtle">
          {!attempt ? t("learn.contestOffline") : contests < 1 ? t("learn.contestNone") : t("learn.contestLeft", { count: contests })}
        </span>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Why a course gives no exercise, by the status of GET /learn/next. */
const CLOSED: Record<number, "notAdded" | "noLessonDone" | "noSentence"> = { 403: "notAdded", 409: "noLessonDone", 404: "noSentence" };

/** `course`: practise only the sentences of the lessons done in that course (plugin plan §4). */
export function PlayPage({ course }: { course: string | null }) {
  const { t, i18n } = useTranslation();
  const [languages, setLanguages] = useState<PlayableLanguage[]>([]);
  const [study, setStudy] = useState<string | null>(initialStudy);
  const { profile } = useSession();
  /** The language the lessons of the course are written in. */
  const [lessons, setLessons] = useState<string | null>(null);
  const [round, setRound] = useState<Round | null>(null);
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState("");
  const [closed, setClosed] = useState<(typeof CLOSED)[number]>("noSentence");
  const [ofCourse, setOfCourse] = useState(() => (course ? knownCourse(course) : undefined));
  const [value, setValue] = useState("");
  const [hintShown, setHintShown] = useState(false);
  const [result, setResult] = useState<AnswerResult | null>(null);
  /** What the learner submitted last, shown beside the correction. */
  const [given, setGiven] = useState("");
  const [busy, setBusy] = useState(false);
  const [queued, setQueued] = useState(() => localState().queue.length);
  const [contests, setContests] = useState(() => localState().contests);
  const input = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  // Never more letters than the gap has slots (during IME composition the text is left alone,
  // and cut once composed).
  const slotsRef = useRef(0);
  const setLimited = useCallback((v: string) => setValue(graphemes(v).slice(0, slotsRef.current || undefined).join("")), []);
  const keyboard = useVirtualKeyboard(round?.item.language ?? study, input, setLimited, {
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

  // From the end of a lesson, the exercise is at the top.
  useEffect(() => window.scrollTo(0, 0), []);

  useEffect(() => {
    if (course) fetchCourse(course).then(setOfCourse, () => undefined);
  }, [course]);

  // Choosing a language leaves the course: its exercises are in the language it teaches.
  const choose = (language: string) => {
    if (!course) return setStudy(language);
    setPreference({ study: language });
    navigateTo(playPath());
  };

  const { ratings, me, hint: chosenHint } = useSyncExternalStore(onLocalChange, localState);
  const hints = hintLanguages({
    study,
    chosen: chosenHint,
    lessons,
    shown: i18n.language,
    known: [...(me?.known ?? []), ...(profile?.languages ?? [])],
    browser: navigator.languages,
  });
  // They apply from the next round: changing the language mid-round keeps the round.
  const hintsRef = useRef(hints);
  hintsRef.current = hints;
  const loadId = useRef(0);
  /** The next round, asked for while a sentence is being improved: it is there on the way back. */
  const ahead = useRef<{ source: string; hint: string | undefined; round: Promise<Round | null> } | null>(null);
  const source = `${study}/${course ?? ""}`;
  const prepareNext = useCallback(() => {
    if (!study || ahead.current?.source === source) return;
    const round = nextRound({ language: study, course }, hintsRef.current);
    round.catch(() => undefined);
    ahead.current = { source, hint: hintsRef.current[0], round };
  }, [study, course, source]);
  const load = useCallback(async () => {
    if (!study) return;
    // A newer load (language changed meanwhile) wins over a slower older one.
    const id = ++loadId.current;
    setPhase("loading");
    setValue("");
    setHintShown(false);
    setResult(null);
    setGiven("");
    try {
      // The server draws from the lessons it knows are finished.
      if (course) await syncLessons();
      if (course) {
        const own = (await fetchCourse(course).catch(() => undefined))?.textLanguages[0];
        if (id !== loadId.current) return;
        if (own && own !== study) {
          setLessons(own);
          // Shown at the next render; this round is asked for before it.
          if (localState().hint === null) hintsRef.current = [own, ...hintsRef.current.filter((l) => l !== own)];
        }
      }
      const kept = ahead.current;
      const ready = kept?.source === source && kept.hint === hintsRef.current[0] ? await kept.round.catch(() => null) : null;
      ahead.current = null;
      const r = ready ?? (await nextRound({ language: study, course }, hintsRef.current));
      if (id !== loadId.current) return;
      setRound(r);
      setPhase(r ? "answer" : "empty");
      if (r) requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
    } catch (err) {
      if (id !== loadId.current) return;
      const why = course && err instanceof HttpError ? CLOSED[err.status] : undefined;
      if (why) setClosed(why);
      setError(err instanceof Error ? err.message : String(err));
      setPhase(why ? "closed" : "error");
    }
  }, [study, course, source]);

  useEffect(() => {
    if (study) setPreference({ study });
    void load();
  }, [study, load]);

  async function submit(text: string) {
    if (!round || busy || !text.trim()) return;
    setBusy(true);
    const id = loadId.current;
    try {
      const res = await answer(round, text, phase === "almost" ? 2 : 1, hintShown);
      if (res.verdict !== "almost") noteRound();
      // The language was switched meanwhile: the answer is saved, its round is off the screen.
      if (id !== loadId.current) return;
      setResult(res);
      setGiven(text);
      // Show the played mask's new rating in the exercise document card.
      const server = res.server;
      if (server && server.stored) {
        setRound((r) => {
          if (!r) return r;
          const updated = { ...r.mask, rating: server.mask.after, state: server.mask.state, plays: r.mask.plays + (server.score !== null ? 1 : 0) };
          const known = r.masks.some((m) => m.id === r.mask.id);
          return { ...r, mask: updated, masks: known ? r.masks.map((m) => (m.id === r.mask.id ? updated : m)) : [...r.masks, updated] };
        });
      }
      if (res.verdict === "almost") {
        setPhase("almost");
        requestAnimationFrame(() => input.current?.focus({ preventScroll: true }));
      } else {
        setPhase("done");
        if (study) void fillReserve({ language: study, course }, hintsRef.current);
        requestAnimationFrame(() => nextButton.current?.focus({ preventScroll: true }));
      }
    } catch (err) {
      if (id !== loadId.current) return;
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

  // One level for the whole page, the language bar included: never the one a round began with.
  const rating = study ? ratings[study] : undefined;
  const name = useLanguageName();
  usePageTitle(course && ofCourse ? courseTitle(ofCourse, i18n.language) : study && name(study), t("nav.play"));
  const parts = round ? splitAtMaskWord(round.item.text, round.item.language, round.mask) : null;
  slotsRef.current = parts?.slots ?? 0;
  const missed = phase === "done" && result?.verdict === "wrong" && given.trim() && given.trim() !== "?";
  const answering = phase === "answer" || phase === "almost";
  const wordLetters = answering ? "font-semibold text-primary" : undefined;
  // Chosen by hand, or else the language of the hint this round has.
  const hint = chosenHint ?? round?.hint?.language ?? hints[0] ?? "";
  const hintElsewhere = round?.hint && round.hint.language !== hint ? round.hint.language : null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6">
      <PracticeNotice />
      <PracticeStreak />
      <LanguageBar current={study} onSelect={choose} />
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-3xl font-semibold tracking-tight text-content">{t("learn.title")}</h1>
          <p className="mt-1 text-sm text-content-muted">{t("learn.lede")}</p>
          <p className="mt-1 text-sm">
            <Link href={storePath()} className="text-primary hover:underline">
              {t("learn.courses")}
            </Link>
          </p>
        </div>
        <label className="flex flex-col gap-1 text-sm text-content-muted">
          {t("learn.studying")}
          <select
            value={study ?? ""}
            onChange={(e) => choose(e.target.value)}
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

      {course && (
        <p className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-content-muted">
          <span>
            {t("course.practising")}{" "}
            <Link href={pluginPath(course)} className="font-medium text-content hover:text-primary hover:underline">
              {ofCourse ? courseTitle(ofCourse, i18n.language) : course}
            </Link>
          </span>
          <Link href={playPath()} className="text-primary hover:underline">
            {t("course.leave")}
          </Link>
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <section className="space-y-4 rounded-2xl border bg-surface p-5" aria-live="polite">
          {phase === "loading" && <p className="py-8 text-content-muted">{t("learn.loading")}</p>}
          {phase === "empty" && <p className="py-8 text-content-muted">{navigator.onLine === false ? t("learn.offlineEmpty") : t("learn.nothing")}</p>}
          {phase === "closed" && course && (
            <div className="space-y-4 py-6">
              <p className="text-content">{t(`course.closed.${closed}`)}</p>
              <Link href={pluginPath(course)} className="inline-block rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                {t("course.see")}
              </Link>
            </div>
          )}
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
                    then one slot per hidden character, framed so where the word starts and ends is
                    plain. What is written against it, an "l'" or a comma, stays on its line. The word's
                    letters stand out: a lone "l" beside a parenthesis must not read as one more sign. */}
                <span className="whitespace-nowrap">
                {parts.against.before}
                <span className={`inline-flex items-baseline whitespace-nowrap ${parts.framed ? "mx-0.5 rounded-md bg-primary/5 px-1 ring-1 ring-primary/30" : ""}`}>
                  <span className={wordLetters}>{parts.wordBefore}</span>
                  {answering ? (
                    <>
                      <input
                        ref={input}
                        value={value}
                        onChange={(e) => ((e.nativeEvent as InputEvent).isComposing ? setValue(e.target.value) : setLimited(e.target.value))}
                        onCompositionEnd={(e) => setLimited(e.currentTarget.value)}
                        inputMode={keyboard.inputMode}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${t("learn.answer")} (${t("learn.slots", { count: parts.slots })})`}
                        style={slotStyle(parts.slots, WIDE.test(parts.hidden))}
                        className="mx-px inline-block bg-transparent font-mono text-2xl text-content focus:outline-none"
                      />
                    </>
                  ) : (
                    <>
                    {missed && <del className="mr-0.5 rounded bg-danger/10 px-0.5 text-content-muted decoration-danger">{given.trim()}</del>}
                    <mark className={`rounded px-0.5 ${result?.verdict === "correct" ? "bg-primary/20 text-content" : "bg-danger/20 text-content"}`}>
                      {result?.solution ?? parts.hidden}
                    </mark>
                    </>
                  )}
                  <span className={wordLetters}>{parts.wordAfter}</span>
                </span>
                {parts.against.after}
                </span>
                {parts.after}
              </p>

              <div className="flex flex-wrap items-end gap-3">
                <label className="flex flex-col gap-1 text-xs text-content-muted">
                  {t("learn.hintIn")}
                  <select
                    value={hint}
                    onChange={(e) => setPreference({ hint: e.target.value })}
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
                    {hintElsewhere ? t("learn.showHintIn", { language: name(hintElsewhere) }) : t("learn.showHint")}
                  </button>
                )}
                {answering && hint && (!round.hint || (hintElsewhere && round.hintLanguage === hint)) && (
                  <span className="text-xs text-content-subtle">{t("learn.hintUnavailable")}</span>
                )}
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
                    : missed
                      ? <>{t("learn.wrong")} {t("learn.youWrote")} <del className="decoration-danger" lang={round.item.language}>{given.trim()}</del>, {t("learn.answerWas")} <strong lang={round.item.language}>{result.solution ?? parts.hidden}</strong>.</>
                      : <>{t("learn.wrong")} {t("learn.theAnswerWas")} <strong lang={round.item.language}>{result.solution ?? parts.hidden}</strong>.</>}
                </p>
              )}
              {phase === "done" && round.item.origin && (
                <p className="text-xs text-content-subtle">{t("learn.origin", { corpus: round.item.origin.corpus, address: round.item.origin.address })}</p>
              )}
              {phase === "done" && result?.verdict === "wrong" && (
                <ContestPanel round={round} result={result} typed={/\p{L}/u.test(given)} contests={contests} />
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
                {phase === "done" && <Improve key={round.receivedAt} round={round} onOpen={prepareNext} />}
                {answering && keyboard.layout && !keyboard.shown && (
                  <button type="button" onClick={() => keyboard.setShown(true)} className="ml-auto rounded-lg border px-3 py-2 text-sm text-content-muted">
                    ⌨ {t("learn.keyboardShow")}
                  </button>
                )}
              </div>

              {phase === "done" && <AskWhichIsBetter key={round.receivedAt} round={round} />}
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
                {round.isNew && !round.masks.some((m) => m.id === round.mask.id) && (
                  <li className="text-content-muted">{t("learn.newGapNotStored")}</li>
                )}
                {round.masks.map((m) => (
                  <li key={m.id} className={`flex justify-between gap-2 ${m.id === round.mask.id ? "font-semibold text-content" : "text-content-muted"}`}>
                    <span>
                      {t("learn.maskLine", { kind: t(`learn.kinds.${m.kind}`), rating: Math.round(m.rating.r), rd: Math.round(m.rating.rd), plays: m.plays })}
                    </span>
                    <span className={m.state === "proven" ? "text-primary" : m.state === "failed" ? "text-danger" : ""}>
                      {m.id === round.mask.id ? (round.isNew ? t("learn.newGap") : t("learn.playing")) : t(`learn.maskState.${m.state}`)}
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
                    weight: result.server.learner.weight.toLocaleString(i18n.language, { maximumFractionDigits: 2 }),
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
