import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type FormEvent, type MouseEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useTranslation } from "react-i18next";
import type { PlayableLanguage, PluginSummary } from "@leksis/types";
import { onSettingsApplied } from "../lib/account-settings";
import { useSession } from "../auth/SessionProvider";
import { evenLetters, GapText } from "../components/GapText";
import { LanguageBar } from "../components/LanguageBar";
import { LanguageChooser } from "../components/LanguageChooser";
import { Link } from "../components/Link";
import { AskWhichIsBetter, Report, translationOf, type Correctable } from "../components/Report";
import { VirtualKeyboard } from "../components/VirtualKeyboard";
import {
  fetchPlayableLanguages,
  fetchPlugin,
  HttpError,
  nearly,
  type AnswerResult,
  type Round,
} from "../lib/learn-client";
import { courseTitle } from "../lib/course-client";
import { dataText, errorText } from "../lib/data-texts";
import { phoneSystem, touchScreen } from "../lib/device";
import { hintLanguages } from "../lib/hint-language";
import { useLanguageName } from "../lib/language-names";
import { useLearner } from "../lib/learner";
import { textDirection } from "../lib/language-search";
import { foreignLetters } from "../lib/alphabet";
import { joinAt, ZWJ } from "../lib/gap-text";
import { graphemes, splitAtMaskWord } from "../lib/learn-masks";
import { pluginLanguages, roundAction, sentenceSize, WIDE } from "../lib/play-screen";
import { exerciseLeft, forgetExercise, leaveExercise } from "../lib/play-return";
import { leaveLinkedLanguage, navigateTo, playPluginPath, translatePath } from "../lib/routes";
import { knownSentence, noteSentence } from "../lib/translate-next";
import { useLanguageKeyboards } from "../lib/language-keyboards";
import { useVirtualKeyboard } from "../lib/virtual-keyboard";
import { usePageTitle } from "../lib/page-title";

type Phase = "loading" | "answer" | "done" | "empty" | "error" | "closed" | "unknown";

const ROUND_BUTTON = "ms-1 inline-block rounded-lg border px-3.5 py-1.5 align-middle font-sans text-sm font-medium leading-5 disabled:opacity-50";

/** Why a course gives no exercise, by the status of GET /learn/next. */
const CLOSED: Record<number, "notAdded" | "noLessonDone" | "noSentence"> = { 403: "notAdded", 409: "noLessonDone", 404: "noSentence" };

/**
 * Play, the home (ADR-0022): one sentence at a time, drawn by the server near the learner's level;
 * the gap is chosen here, among the stored ones or a new one. On a phone the sentence and its one
 * button come first, above the keyboard; the rest is below.
 *
 * Three steps: the sentence alone; after a miss or a skip, a second try with the translation; then the
 * answer, and only there what may be wrong with the exercise. Without a translation there is no second try.
 *
 * Left to correct its sentence or its translation, the exercise is found again as it was (lib/play-return.ts).
 *
 * `course`: practise only the sentences of the lessons done in that course (plugin plan §4).
 *
 * `plugin`: only the sentences of that plugin, until one asks for the others (ADR-0045).
 *
 * `linked`: the language of a link sent to somebody, `/#cy`. Nothing to play in it is said, never replaced by
 * another language.
 */
export function PlayPage({ course, plugin = null, linked = null, welcome }: { course: string | null; plugin?: string | null; linked?: string | null; /** Above the exercise, in the welcome, where nothing counts (pages/WelcomePage.tsx). */ welcome?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const { preview, paths, answer, fetchCourse, fillReserve, knownCourse, localState, nextRound, noteRound, onLocalChange, setPreference, syncLessons } = useLearner();
  /** Null until the list has come. */
  const [languages, setLanguages] = useState<PlayableLanguage[] | null>(null);
  const [listError, setListError] = useState("");
  const [left] = useState(() => {
    const exercise = preview ? null : exerciseLeft(window.location.pathname + window.location.search);
    return linked && exercise?.study !== linked ? null : exercise;
  });
  // A linked language is played once it is known that it can be.
  const [study, setStudy] = useState<string | null>(() => left?.study ?? (linked ? null : (new URLSearchParams(window.location.search).get("study") ?? localState().study)));
  const { profile, did } = useSession();
  /** The language the lessons of the course are written in. */
  const [lessons, setLessons] = useState<string | null>(left?.lessons ?? null);
  const [round, setRound] = useState<Round | null>(left?.round ?? null);
  const [phase, setPhase] = useState<Phase>(left ? "done" : "loading");
  const [error, setError] = useState("");
  const [closed, setClosed] = useState<(typeof CLOSED)[number]>("noSentence");
  const [ofCourse, setOfCourse] = useState(() => (course ? knownCourse(course) : undefined));
  const [ofPlugin, setOfPlugin] = useState<PluginSummary | null>(null);
  const [value, setValue] = useState("");
  /** On the second try, the translation is shown. */
  const [helped, setHelped] = useState(left?.helped ?? false);
  /** Whether the first try was skipped: found with the translation then, the round brings nothing. */
  const [helpedSkip, setHelpedSkip] = useState(left?.skipped ?? false);
  const [result, setResult] = useState<AnswerResult | null>(left?.result ?? null);
  /** What the learner submitted last, shown beside the correction. */
  const [given, setGiven] = useState(left?.given ?? "");
  const [busy, setBusy] = useState(false);
  const [contests, setContests] = useState(() => localState().contests);
  const input = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const linkedRef = useRef(linked);
  linkedRef.current = linked;
  /** The list of languages open: to practise another one, or for the hint. */
  const [picking, setPicking] = useState<"study" | "hint" | null>(null);
  const plus = useRef<HTMLButtonElement>(null);
  const hintButton = useRef<HTMLButtonElement>(null);
  /** Once the round changes, and once a language is chosen: in the gap, or on Next after an answer. */
  const focusRound = () => (input.current ?? nextButton.current)?.focus({ preventScroll: true });
  const closePicker = useCallback(() => {
    (picking === "hint" ? hintButton : plus).current?.focus({ preventScroll: true });
    setPicking(null);
  }, [picking]);
  const { me, hint: chosenHint, keyboard: keyboardOn, ownKeyboards } = useSyncExternalStore(onLocalChange, localState);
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
  const recordKeyboards = useLanguageKeyboards(typing);
  const keyboard = useVirtualKeyboard(typing, input, setLimited, {
    recordKeyboards,
    shown: touch ? typing !== null && ownKeyboards.includes(typing) : keyboardOn,
    onShownChange: (shown) => {
      if (!touch) setPreference({ keyboard: shown });
      else if (typing) setPreference({ ownKeyboards: [...ownKeyboards.filter((l) => l !== typing), ...(shown ? [typing] : [])] });
    },
  });
  /** Holds the phone's keyboard open from the tap on Next until the next gap is there. */
  const holder = useRef<HTMLInputElement>(null);

  useEffect(() => onLocalChange(() => setContests(localState().contests)), [localState, onLocalChange]);

  const loadLanguages = useCallback(() => {
    setListError("");
    fetchPlayableLanguages()
      .then((r) => {
        setLanguages(r.languages);
        setStudy((s) => {
          if (linkedRef.current) return s;
          // A draft may teach a language nobody can play yet.
          if (s && preview) return s;
          if (s && r.languages.some((l) => l.language === s)) return s;
          // No stored choice: the most complete playable language that is not the reader's own.
          const own = (navigator.language || "").split("-")[0];
          return r.languages.find((l) => l.language.split("-")[0] !== own)?.language ?? r.languages[0]?.language ?? null;
        });
        if (!r.languages.length && !preview) setPhase("empty");
      })
      .catch((err) => {
        setListError(errorText(err));
        // Offline: keep the stored choice, the reserve may still hold items.
        if (!localState().study && !linkedRef.current) setPhase("empty");
      });
  }, [preview, localState]);
  useEffect(loadLanguages, [loadLanguages]);

  // Also when the address changes on an open page.
  useEffect(() => {
    if (!linked || !(languages || listError)) return;
    // Without the list, offline mostly, the reserve may still hold some of it.
    if (!languages || languages.some((l) => l.language === linked)) {
      setPicking(null);
      return setStudy(linked);
    }
    loadId.current++;
    setStudy(null);
    setPhase("unknown");
    setPicking("study");
  }, [linked, languages, listError]);

  // The link left the address, by Play in the menu for one, and nothing was chosen: back to what was played before.
  useEffect(() => {
    if (linked || phase !== "unknown" || study) return;
    setPicking(null);
    setStudy(localState().study);
    loadLanguages();
  }, [linked, phase, study, localState, loadLanguages]);

  // The language last practised, on another device perhaps, has come from the account: unless an exercise is under way.
  const underWay = !!course || !!plugin || !!linked || preview || phase === "done" || helped || value !== "";
  const underWayRef = useRef(underWay);
  underWayRef.current = underWay;
  useEffect(() => onSettingsApplied(() => {
    const own = localState().study;
    if (own && !underWayRef.current) setStudy(own);
  }), [localState]);

  // From the end of a lesson, the exercise is at the top; one left is where it was.
  // Braces matter: scrollTo returns a Promise in recent Chrome, and React would call it as a clean-up.
  useEffect(() => {
    window.scrollTo(0, left?.scroll ?? 0);
  }, [left]);

  useEffect(() => {
    if (course) fetchCourse(course).then(setOfCourse, () => undefined);
  }, [course, fetchCourse]);

  useEffect(() => {
    if (plugin) fetchPlugin(plugin).then(setOfPlugin, () => undefined);
  }, [plugin]);
  /** Those one can choose: within a plugin, its own. */
  const choices = (languages ?? []).map((l) => l.language).filter((l) => !ofPlugin || pluginLanguages(ofPlugin).includes(l));

  // Choosing a language leaves the course: its exercises are in the language it teaches.
  const choose = (language: string) => {
    // The focus goes to the exercise, not to the button that opens the list: Enter would open it again.
    // Another language's round takes it once it comes.
    flushSync(() => setPicking(null));
    if (language === study) focusRound();
    if (!course) {
      setStudy(language);
      // The address says what is played: it is the one an exercise left is found again at.
      if (plugin) window.history.replaceState(null, "", playPluginPath(language, plugin));
      if (linked && language !== linked) {
        // Known before the address changes: somebody who has never played would be shown the welcome in its place.
        setPreference({ study: language });
        leaveLinkedLanguage();
      }
      return;
    }
    setPreference({ study: language });
    navigateTo(paths.playPath());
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
  /** The language of an exercise found again, until another one is asked for. */
  const found = useRef(left?.study ?? null);
  const load = useCallback(async () => {
    if (!study) return;
    // A newer load (language changed meanwhile) wins over a slower older one.
    const id = ++loadId.current;
    found.current = null;
    if (!preview) forgetExercise();
    setPhase("loading");
    setPicking((p) => (p === "hint" ? null : p));
    setValue("");
    setComposing(false);
    setHelped(false);
    setHelpedSkip(false);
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
      const r = await nextRound({ language: study, course, plugin }, hintsRef.current);
      if (id !== loadId.current) return;
      setRound(r);
      setPhase(r ? "answer" : "empty");
      if (!r) holder.current?.blur();
    } catch (err) {
      if (id !== loadId.current) return;
      const why = course && err instanceof HttpError ? CLOSED[err.status] : plugin && err instanceof HttpError && err.status === 404 ? "noSentence" : undefined;
      if (why) setClosed(why);
      setError(errorText(err));
      setPhase(why ? "closed" : "error");
      holder.current?.blur();
    }
  }, [study, course, plugin, preview, fetchCourse, localState, nextRound, syncLessons]);

  useEffect(() => {
    if (study) setPreference({ study });
    if (found.current === null || found.current !== study) void load();
  }, [study, load, setPreference]);

  // Nothing was left for want of a connection: once it is back, there is.
  useEffect(() => {
    if (phase !== "empty") return;
    const again = () => (study ? void load() : loadLanguages());
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [phase, study, load, loadLanguages]);

  // With the screen, not in a frame asked for before it: that frame could come first and find no button.
  const received = round?.receivedAt;
  useLayoutEffect(() => {
    if (received !== undefined && (phase === "answer" || phase === "done")) focusRound();
  }, [phase, helped, received]);

  async function submit(text: string) {
    if (!round || busy || !text.trim()) return;
    setBusy(true);
    const id = loadId.current;
    try {
      const res = await answer(round, text, helped, helpedSkip);
      const again = res.verdict === "retry" || res.verdict === "almost";
      if (!again) noteRound();
      // The language was switched meanwhile: the answer is saved, its round is off the screen.
      if (id !== loadId.current) return;
      setResult(res);
      setGiven(text);
      setPicking((p) => (p === "hint" ? null : p));
      if (again) {
        setValue("");
        setHelped(true);
        setHelpedSkip(text === "?");
      } else {
        setPhase("done");
        if (study) void fillReserve({ language: study, course, plugin }, hintsRef.current);
      }
    } catch (err) {
      if (id !== loadId.current) return;
      setError(errorText(err));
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

  /** To Write, on the sentence or its translation, and back here. What the round knows is there without a network. */
  function correct(which: Correctable) {
    if (!round?.item.origin || !result || !study) return;
    const { origin, language, text } = round.item;
    const { corpus, address } = origin;
    const other = translationOf(round);
    const [target, beside] = which === "translation" && other ? [other, language] : [language, other];
    const texts = { [language]: text, ...(other && round.hint && { [other]: round.hint.text }) };
    // Even when more is known of the sentence already: the text to correct is the one that was shown here.
    const known = knownSentence(target, origin);
    noteSentence(target, {
      corpus, address, label: null, licence: undefined, texts: beside ? [{ language: beside, text: texts[beside]! }] : [], languages: 0,
      sourceLanguage: null, closed: false, owner: null, ...(known?.readWith && known), text: texts[target]!, readWith: null,
    });
    leaveExercise({
      path: window.location.pathname + window.location.search, course, did, study, lessons, round, result, given, helped, skipped: helpedSkip, scroll: window.scrollY,
      place: { corpus, address, language: target }, beside,
    });
    navigateTo(translatePath("write", target, corpus, { sentence: { corpus, address }, fix: true }));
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
  const name = useLanguageName();
  const source = course ? (ofCourse ? courseTitle(ofCourse, i18n.language) : course) : plugin && (ofPlugin ? dataText(ofPlugin.title) : plugin);
  usePageTitle(course && !ofCourse ? study && name(study) : (source ?? (study && name(study))), t("nav.play"));
  const parts = round ? splitAtMaskWord(round.item.text, round.item.language, round.mask) : null;
  slotsRef.current = parts?.slots ?? 0;
  const action = roundAction(value, slotsRef.current);
  const typedBefore = given.trim() !== "?" && given.trim();
  const missed = phase === "done" && result?.verdict === "wrong" && typedBefore;
  const answering = phase === "answer";
  const foreign = answering && parts ? foreignLetters(value, parts.hidden, composing) : [];
  const wordLetters = answering ? "text-primary-hover" : undefined;
  const joinBefore = parts !== null && joinAt(parts.wordBefore, parts.hidden);
  const joinAfter = parts !== null && joinAt(parts.hidden, parts.wordAfter);
  // Chosen by hand, or else the language of the hint this round has.
  const hint = chosenHint ?? round?.hint?.language ?? hints[0] ?? "";
  const before = result?.server?.learner.before.r;
  const after = result?.server?.learner.after.r;
  const points = before === undefined || after === undefined ? 0 : Math.round(after) - Math.round(before);
  const chooseHint = (language: string) => {
    setPreference({ hint: language });
    flushSync(() => setPicking(null));
    focusRound();
  };
  /** Without its list, the chooser would hold the current language alone and look complete. */
  const listState = languages ? null : listError ? (
    <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
      <p className="text-danger">{t("learn.languagesError", { message: listError })}</p>
      <button type="button" onClick={loadLanguages} className="rounded-lg border px-3 py-1.5 text-content hover:border-primary">
        {t("learn.retry")}
      </button>
    </div>
  ) : (
    <p className="text-sm text-content-muted">{t("learn.languagesLoading")}</p>
  );
  const hintElsewhere = round?.hint && round.hint.language !== hint ? round.hint.language : null;

  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 px-4 py-3 sm:px-6 sm:py-6">
      <h1 className="sr-only">{t("nav.play")}</h1>
      {!preview && <LanguageBar scored={busy || result !== null} current={study} onSelect={choose} among={plugin ? choices : undefined} picker={{ open: picking === "study", onToggle: () => (picking === "study" ? closePicker() : setPicking("study")), button: plus }} />}
      {welcome}
      {/* Where the sentences come from, said before the first one: never another plugin's until one leaves it. */}
      {(course || plugin) && source && (
        <div className="mb-3 flex items-center gap-3 rounded-xl border border-primary/40 bg-primary/10 px-3 py-2 text-sm">
          <p className="min-w-0 flex-1 text-content">
            {t(course ? "course.practising" : "learn.onlyPlugin")}{" "}
            <Link href={paths.pluginPath((course ?? plugin)!)} className="font-medium text-content hover:text-primary hover:underline">
              {source}
            </Link>
          </p>
          <Link href={paths.playPath()} className="shrink-0 font-medium text-primary hover:underline">
            {t("learn.playEverything")}
          </Link>
        </div>
      )}
      <div className="space-y-4">
        {picking === "study" && (
          <section className="rounded-2xl border bg-surface p-4 sm:p-5" aria-label={t("learn.addLanguage")}>
            <LanguageChooser tags={[...(study ? [study] : []), ...choices]} button={plus} onSelect={choose} onClose={closePicker}>
              {phase === "unknown" && linked && <p className="text-content">{t("learn.nothingLinked", { language: name(linked) })}</p>}
              {listState}
            </LanguageChooser>
          </section>
        )}
        {/* Kept as it is under the list of languages: closing it goes back to the same round. */}
        <section hidden={picking === "study"} className="space-y-4 rounded-2xl border bg-surface p-4 sm:p-5" aria-live="polite">
          {phase === "loading" && <p className="py-8 text-content-muted">{t("learn.loading")}</p>}
          {phase === "empty" && <p className="py-8 text-content-muted">{navigator.onLine === false ? t("learn.offlineEmpty") : t("learn.nothing")}</p>}
          {phase === "unknown" && linked && (
            <div className="space-y-4 py-6">
              <p className="text-content">{t("learn.nothingLinked", { language: name(linked) })}</p>
              <button type="button" onClick={() => setPicking("study")} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                {t("learn.addLanguage")}
              </button>
            </div>
          )}
          {phase === "closed" && course && (
            <div className="space-y-4 py-6">
              <p className="text-content">{t(`course.closed.${closed}`)}</p>
              <Link href={paths.pluginPath(course)} className="inline-block rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                {t("course.see")}
              </Link>
            </div>
          )}
          {phase === "closed" && plugin && (
            <div className="space-y-4 py-6">
              <p className="text-content">{t("learn.pluginEmpty", { language: study ? name(study) : "" })}</p>
              <button type="button" onClick={() => setPicking("study")} className="rounded-lg bg-primary px-4 py-2 font-medium text-primary-fg hover:bg-primary-hover">
                {t("learn.addLanguage")}
              </button>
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

          {round && parts && (answering || phase === "done") && (
            <form onSubmit={onSubmit} className="space-y-3">
              <p lang={round.item.language} dir={textDirection(round.item.language)} onClick={onSentenceTap} className={`break-words font-serif text-content ${sentenceSize(round.item.text, parts.slots)}`}>
                {parts.before}
                {/* The masked word is one unit: it goes whole to the next line, and breaks only when
                    longer than a line. Its visible letters, then one dash per hidden character, framed
                    so where the word starts and ends is plain. What is written against it, an "l'" or a
                    comma, stays with it. The word is coloured: a lone "l" beside a parenthesis must not
                    read as one more sign. */}
                <span className="inline-block max-w-full [overflow-wrap:anywhere]">
                {parts.against.before}
                <span className={parts.framed ? "look-word mx-0.5 rounded-md bg-primary/10 box-decoration-clone px-1 ring-1 ring-primary/40" : ""}>
                  <span className={wordLetters}>{parts.wordBefore}{joinBefore && ZWJ}</span>
                  {answering ? (
                    <span className="relative inline-block max-w-full text-primary-hover">
                      <GapText typed={value} slots={parts.slots} wide={WIDE.test(parts.hidden)} joinBefore={joinBefore} joinAfter={joinAfter} />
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
                        style={evenLetters(value)}
                        className="absolute inset-0 h-full w-full bg-transparent p-0 text-transparent caret-content selection:bg-primary/20 selection:text-transparent focus:outline-none"
                      />
                    </span>
                  ) : (
                    <>
                    {missed && <del className="mr-0.5 rounded bg-danger/10 px-0.5 text-content-muted decoration-danger">{given.trim()}</del>}
                    <mark className={`rounded px-0.5 ${result?.verdict === "correct" ? "bg-primary/20 text-content" : "bg-danger/20 text-content"}`}>
                      {joinBefore && ZWJ}{result?.solution ?? parts.hidden}{joinAfter && ZWJ}
                    </mark>
                    </>
                  )}
                  <span className={wordLetters}>{joinAfter && ZWJ}{parts.wordAfter}</span>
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
                  <button key="skip" type="button" disabled={busy} onMouseDown={(e) => e.preventDefault()} lang={i18n.language} onClick={() => void submit("?")} className={`${ROUND_BUTTON} bg-surface text-content hover:border-primary`}>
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
              {answering && helped && (
                <p className="font-medium text-warning">
                  {typedBefore ? (
                    <>
                      {nearly(round, given) ? t("learn.almost") : t("learn.wrong")} {t("learn.youWrote")}{" "}
                      <del className="decoration-danger" lang={round.item.language} dir={textDirection(round.item.language)}>{typedBefore}</del>.{" "}
                    </>
                  ) : null}
                  {t("learn.second")}
                </p>
              )}
              {/* `dir` on the words keeps an Arabic one apart from the points after it. */}
              {phase === "done" && result && (
                <p className={result.verdict === "correct" ? "font-medium text-primary" : "font-medium text-danger"}>
                  {result.verdict === "correct"
                    ? helped && !welcome
                      ? t(helpedSkip ? "learn.draw" : "learn.half")
                      : t("learn.correct")
                    : missed
                      ? <>{t("learn.wrong")} {t("learn.youWrote")} <del className="decoration-danger" lang={round.item.language} dir={textDirection(round.item.language)}>{given.trim()}</del>, {t("learn.answerWas")} <strong lang={round.item.language} dir={textDirection(round.item.language)}>{result.solution ?? parts.hidden}</strong>.</>
                      : <>{t("learn.wrong")} {t("learn.theAnswerWas")} <strong lang={round.item.language} dir={textDirection(round.item.language)}>{result.solution ?? parts.hidden}</strong>.</>}
                  {points !== 0 && <> {new Intl.NumberFormat(i18n.language, { signDisplay: "always" }).format(points)}</>}
                </p>
              )}
              {(helped || phase === "done") && (
                <div className="space-y-1">
                  {round.hint && <p lang={round.hint.language} dir={textDirection(round.hint.language)} className="text-content">{round.hint.text}</p>}
                  {helped && answering && !welcome && <p className="text-xs text-content-subtle">{t(helpedSkip ? "learn.hintCost" : "learn.hintHalf")}</p>}
                  <p className="flex flex-wrap items-baseline gap-x-2 text-sm text-content-muted">
                    <button
                      ref={hintButton}
                      type="button"
                      onClick={() => (picking === "hint" ? closePicker() : setPicking("hint"))}
                      aria-label={`${t("learn.hintIn")}: ${hint ? name(hint) : t("learn.noHintLanguage")}`}
                      title={t("learn.hintIn")}
                      aria-expanded={picking === "hint"}
                      className="rounded hover:text-content focus:outline-none focus-visible:ring-2"
                    >
                      {hint ? name(hint) : t("learn.noHintLanguage")} <span className="text-xs">{picking === "hint" ? "▴" : "▾"}</span>
                    </button>
                    {hint && (!round.hint || (hintElsewhere && round.hintLanguage === hint)) && <span>{t("learn.hintUnavailable")}</span>}
                  </p>
                </div>
              )}
              {(helped || phase === "done") && picking === "hint" && (
                <LanguageChooser
                  tags={[...(hint ? [hint] : []), ...(languages ?? []).map((l) => l.language)].filter((l) => l !== study)}
                  button={hintButton}
                  onSelect={chooseHint}
                  onClose={closePicker}
                >
                  <button type="button" aria-pressed={hint === ""} onClick={() => chooseHint("")} className="w-full rounded-lg border px-3 py-2 text-left text-sm text-content hover:border-primary hover:bg-surface-muted">
                    {t("learn.noHintLanguage")}
                  </button>
                  {listState}
                </LanguageChooser>
              )}
              {phase === "done" && round.item.origin && (
                <p className="text-xs text-content-subtle">{t("learn.origin", { corpus: round.item.origin.corpus, address: round.item.origin.address })}</p>
              )}
              {round.offline && <p className="text-xs text-content-subtle">{t("learn.offlineRound")}</p>}

              {/* A report or a vote would count for everybody. */}
              {!preview && phase === "done" && result && (
                <Report key={`report ${round.receivedAt}`} round={round} result={result} given={given} contests={contests} onCorrect={correct} onDone={() => requestAnimationFrame(() => nextButton.current?.focus({ preventScroll: true }))} />
              )}
              {answering && keyboard.layout && !keyboard.shown && foreign.length === 0 && (
                <button type="button" onClick={() => keyboard.setShown(true)} className="rounded-lg border px-3 py-1.5 text-sm text-content-muted">
                  ⌨ {t("learn.keyboardShow")}
                </button>
              )}

              {!preview && phase === "done" && <AskWhichIsBetter key={round.receivedAt} round={round} />}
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
      </div>
    </main>
  );
}
