import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type FormEvent, type MouseEvent } from "react";
import { useTranslation } from "react-i18next";
import { LEARNING_SETTINGS, type ContestReason, type ContestResponse, type PlayableLanguage } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { AskWhichIsBetter, Improve } from "../components/Improve";
import { LanguageBar } from "../components/LanguageBar";
import { Link } from "../components/Link";
import { PracticeNotice, PracticeStreak } from "../components/Practice";
import { QuietSelect } from "../components/QuietSelect";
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
import { phoneSystem, touchScreen } from "../lib/device";
import { hintLanguages } from "../lib/hint-language";
import { useLanguageName } from "../lib/language-names";
import { noteRound } from "../lib/practice";
import { textDirection } from "../lib/language-search";
import { foreignLetters } from "../lib/alphabet";
import { graphemes, splitAtMaskWord } from "../lib/learn-masks";
import { roundAction, sentenceSize, WIDE } from "../lib/play-screen";
import { playPath, navigateTo, pluginPath } from "../lib/routes";
import { useVirtualKeyboard } from "../lib/virtual-keyboard";
import { usePageTitle } from "../lib/page-title";

type Phase = "loading" | "answer" | "almost" | "done" | "empty" | "error" | "closed";

function initialStudy(): string | null {
  return new URLSearchParams(window.location.search).get("study") ?? localState().study;
}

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

const ROUND_BUTTON = "ms-1 inline-block rounded-lg border px-3.5 py-1.5 align-middle font-sans text-sm font-medium leading-5 disabled:opacity-50";

/** Why a course gives no exercise, by the status of GET /learn/next. */
const CLOSED: Record<number, "notAdded" | "noLessonDone" | "noSentence"> = { 403: "notAdded", 409: "noLessonDone", 404: "noSentence" };

/**
 * Play, the home (ADR-0022): one sentence at a time, drawn by the server near the learner's level;
 * the gap is chosen here, among the stored ones or a new one. On a phone the sentence and its one
 * button come first, above the keyboard; the rest is below.
 *
 * `course`: practise only the sentences of the lessons done in that course (plugin plan §4).
 */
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
  const { ratings, me, hint: chosenHint, keyboard: keyboardOn, ownKeyboards } = useSyncExternalStore(onLocalChange, localState);
  // Never more letters than the gap has slots. While a text is being composed (an IME, a dead key,
  // every word on Android) it is left alone: writing in the field then loses or doubles letters.
  // It is cut once composed, and when it is sent.
  const slotsRef = useRef(0);
  const limited = (v: string) => graphemes(v).slice(0, slotsRef.current || undefined).join("");
  const [composing, setComposing] = useState(false);
  const setLimited = useCallback((v: string) => setValue(limited(v)), []);
  // On a touch screen the device's keyboard comes first; ours opens when asked for, language by language.
  const [touch] = useState(touchScreen);
  const typing = round?.item.language ?? study;
  const keyboard = useVirtualKeyboard(typing, input, setLimited, {
    shown: touch ? typing !== null && ownKeyboards.includes(typing) : keyboardOn,
    onShownChange: (shown) => {
      if (!touch) setPreference({ keyboard: shown });
      else if (typing) setPreference({ ownKeyboards: [...ownKeyboards.filter((l) => l !== typing), ...(shown ? [typing] : [])] });
    },
  });
  /** Holds the phone's keyboard open from the tap on Next until the next gap is there. */
  const holder = useRef<HTMLInputElement>(null);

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
    setComposing(false);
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
      else holder.current?.blur();
    } catch (err) {
      if (id !== loadId.current) return;
      const why = course && err instanceof HttpError ? CLOSED[err.status] : undefined;
      if (why) setClosed(why);
      setError(err instanceof Error ? err.message : String(err));
      setPhase(why ? "closed" : "error");
      holder.current?.blur();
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
    if (phase !== "done") return check();
    // A phone opens its keyboard only within a tap, and the next gap comes after it.
    if (touch && !keyboard.shown && holder.current) {
      holder.current.value = "";
      holder.current.focus({ preventScroll: true });
    }
    void load();
  }

  /** On a touch screen, a tap anywhere on the sentence opens the keyboard: a gap of one letter is a small target. */
  function onSentenceTap(e: MouseEvent) {
    const field = input.current;
    if (!touch || !field || (e.target as Element).closest("button, input")) return;
    // The page gave it the focus without a tap: the keyboard stayed closed.
    if (document.activeElement === field) field.blur();
    field.focus({ preventScroll: true });
  }

  /** Enter, on any keyboard: it checks a filled gap, and never skips. */
  function check() {
    const typed = limited(input.current?.value ?? value);
    if (roundAction(typed, slotsRef.current) === "check") void submit(typed);
  }

  // One level for the whole page, the language bar included: never the one a round began with.
  const rating = study ? ratings[study] : undefined;
  const name = useLanguageName();
  usePageTitle(course && ofCourse ? courseTitle(ofCourse, i18n.language) : study && name(study), t("nav.play"));
  const parts = round ? splitAtMaskWord(round.item.text, round.item.language, round.mask) : null;
  slotsRef.current = parts?.slots ?? 0;
  const action = roundAction(value, slotsRef.current);
  const missed = phase === "done" && result?.verdict === "wrong" && given.trim() && given.trim() !== "?";
  const answering = phase === "answer" || phase === "almost";
  const foreign = answering && parts ? foreignLetters(value, parts.hidden, composing) : [];
  const wordLetters = answering ? "font-semibold text-primary" : undefined;
  // Chosen by hand, or else the language of the hint this round has.
  const hint = chosenHint ?? round?.hint?.language ?? hints[0] ?? "";
  const before = result?.server?.learner.before.r;
  const after = result?.server?.learner.after.r;
  const points = before === undefined || after === undefined ? 0 : Math.round(after) - Math.round(before);
  const hintElsewhere = round?.hint && round.hint.language !== hint ? round.hint.language : null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl flex-1 px-4 py-3 sm:px-6 sm:py-6">
      <h1 className="sr-only">{t("nav.play")}</h1>
      <LanguageBar current={study} onSelect={choose} others={languages.map((l) => l.language)} />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
        <section className="space-y-4 rounded-2xl border bg-surface p-4 sm:p-5" aria-live="polite">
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
            <form onSubmit={onSubmit} className="space-y-3">
              <p lang={round.item.language} dir={textDirection(round.item.language)} onClick={onSentenceTap} className={`font-serif text-content ${sentenceSize(round.item.text)}`}>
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
                        lang={round.item.language}
                        dir={textDirection(round.item.language)}
                        onChange={(e) => ((e.nativeEvent as InputEvent).isComposing ? setValue(e.target.value) : setLimited(e.target.value))}
                        onCompositionStart={() => setComposing(true)}
                        onCompositionEnd={(e) => {
                          setComposing(false);
                          setLimited(e.currentTarget.value);
                        }}
                        inputMode={keyboard.inputMode}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        aria-label={`${t("learn.answer")} (${t("learn.slots", { count: parts.slots })})`}
                        style={slotStyle(parts.slots, WIDE.test(parts.hidden))}
                        className="mx-px inline-block bg-transparent font-mono text-content focus:outline-none"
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
                {parts.after}{" "}
                {/* One button, right after the sentence. A key each: the one clicked is gone, not
                    turned into the next one under the finger. */}
                {!answering ? (
                  <button key="next" ref={nextButton} type="submit" lang={i18n.language} className={`${ROUND_BUTTON} border-primary bg-primary text-primary-fg hover:bg-primary-hover`}>
                    {t("learn.next")}
                  </button>
                ) : action === "check" ? (
                  <button key="check" type="submit" disabled={busy} onMouseDown={(e) => e.preventDefault()} lang={i18n.language} className={`${ROUND_BUTTON} border-primary bg-primary text-primary-fg hover:bg-primary-hover`}>
                    {t("learn.check")}
                  </button>
                ) : (
                  <button key="skip" type="button" disabled={busy} lang={i18n.language} onClick={() => void submit("?")} className={`${ROUND_BUTTON} bg-surface text-content hover:border-primary`}>
                    {t("learn.skip")}
                  </button>
                )}
              </p>

              {foreign.length > 0 && (
                <div className="space-y-1.5 rounded-lg bg-surface-muted px-3 py-2 text-sm text-content">
                  <p>
                    <span className="font-medium">{t("learn.otherAlphabet")}</span> {t(`learn.changeKeyboard.${phoneSystem() ?? "other"}`)}
                  </p>
                  {keyboard.layout && !keyboard.shown && (
                    <button
                      type="button"
                      onClick={() => {
                        keyboard.setShown(true);
                        // They would hold the places of the letters to type.
                        setValue((v) => [...v].filter((c) => !foreign.includes(c)).join(""));
                      }}
                      className="font-medium text-primary hover:underline"
                    >
                      {t("learn.useOurKeyboard")}
                    </button>
                  )}
                </div>
              )}
              {answering && (
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm text-content-muted">
                  {!hintShown && round.hint && (
                    <button type="button" onClick={() => setHintShown(true)} className="text-primary hover:underline">
                      {hintElsewhere ? t("learn.showHintIn", { language: name(hintElsewhere) }) : t("learn.showHint")}
                    </button>
                  )}
                  {hint && (!round.hint || (hintElsewhere && round.hintLanguage === hint)) && <span>{t("learn.hintUnavailable")}</span>}
                  {((!hintShown && round.hint) || (hint && !round.hint)) && <span aria-hidden>·</span>}
                  <QuietSelect
                    label={t("learn.hintIn")}
                    value={hint}
                    onChange={(hint) => setPreference({ hint })}
                    options={[
                      { value: "", label: t("learn.noHintLanguage") },
                      ...[...(hint && !languages.some((l) => l.language === hint) ? [hint] : []), ...languages.map((l) => l.language).filter((l) => l !== study)].map((l) => ({
                        value: l,
                        label: `${name(l)} · ${l}`,
                      })),
                    ]}
                    className="rounded hover:text-content"
                  >
                    {hint ? name(hint) : t("learn.noHintLanguage")} <span className="text-xs">▾</span>
                  </QuietSelect>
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
                  {points !== 0 && <> {new Intl.NumberFormat(i18n.language, { signDisplay: "always" }).format(points)}</>}
                </p>
              )}
              {(hintShown || phase === "done") && round.hint && (
                <div>
                  <p lang={round.hint.language} dir={textDirection(round.hint.language)} className="text-content-muted">{round.hint.text}</p>
                  {hintShown && answering && <p className="mt-1 text-xs text-content-subtle">{t("learn.hintCost")}</p>}
                </div>
              )}
              {phase === "done" && round.item.origin && (
                <p className="text-xs text-content-subtle">{t("learn.origin", { corpus: round.item.origin.corpus, address: round.item.origin.address })}</p>
              )}
              {phase === "done" && result?.verdict === "wrong" && (
                <ContestPanel round={round} result={result} typed={/\p{L}/u.test(given)} contests={contests} />
              )}
              {round.offline && <p className="text-xs text-content-subtle">{t("learn.offlineRound")}</p>}

              {phase === "done" && (
                <div className="flex">
                  <Improve key={round.receivedAt} round={round} onOpen={prepareNext} />
                </div>
              )}
              {answering && keyboard.layout && !keyboard.shown && foreign.length === 0 && (
                <button type="button" onClick={() => keyboard.setShown(true)} className="rounded-lg border px-3 py-1.5 text-sm text-content-muted">
                  ⌨ {t("learn.keyboardShow")}
                </button>
              )}

              {phase === "done" && <AskWhichIsBetter key={round.receivedAt} round={round} />}
              {answering && keyboard.shown && keyboard.layout && (
                <VirtualKeyboard
                  layout={keyboard.layout}
                  language={round.item.language}
                  onKey={keyboard.insert}
                  onBackspace={keyboard.backspace}
                  onEnter={check}
                  onHide={() => keyboard.setShown(false)}
                />
              )}
              {answering && !touch && !keyboard.layout && <p className="text-xs text-content-subtle">{t("learn.keyboardNone")}</p>}
            </form>
          )}
        </section>
        {touch && (
          <input ref={holder} type="text" lang={typing ?? undefined} aria-hidden tabIndex={-1} autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} className="pointer-events-none fixed left-0 top-0 h-px w-px text-base opacity-0" />
        )}
        {course && (
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm text-content-muted">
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
        <PracticeStreak />
        <PracticeNotice />
        </div>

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
