import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { cleanSegmentText, INTERFACE_CORPUS, segmentRecord, voteRecord } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { touchScreen } from "../lib/device";
import { offerRemoval } from "../lib/choosing";
import { useHelpFor } from "../lib/help-languages";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { usePageTitle } from "../lib/page-title";
import { noteSent, useExerciseLeft } from "../lib/play-return";
import { corpusPath, navigateTo, translatePath, type TranslateSection } from "../lib/routes";
import { oneLine, whyNot } from "../lib/segment-check";
import { difference } from "../lib/text-diff";
import { fromDetails, knownSentence, nameOf, nextToWrite, noteSentence, pageOf, pass, prepareNext, type Place } from "../lib/translate-next";
import { draft, keepDraft, loginAsked, loginDropped, onTranslationsChange, ownText, ownTexts, placeOf, saveTranslation, stopAt, translations, vote } from "../lib/translations";
import { useSentence } from "../lib/use-sentence";
import { Link } from "./Link";
import { PublicNotice } from "./PublicNotice";
import { SentenceInLanguages } from "./Quotes";
import { TranslationsStatus } from "./TranslationsStatus";

/** Logging in is asked for once a visit: the next texts wait here, and Judge says so. */
let asked = false;

const FIELD = "block w-full whitespace-pre-wrap break-words px-3 py-2.5 font-serif text-xl leading-relaxed";

/**
 * Write (drawing 5K), one screen for every case: the field, then what the sentence says elsewhere.
 * A sentence that has a text says so, and shows it on demand: one says it better, or skips it. The field is empty, or holds the text to correct (`section.fix`).
 */
export function TranslateWrite({ section, language }: { section: TranslateSection; language: string }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { did, status, reconnecting } = useSession();
  const { requestLogin } = useLoginPrompt();
  useSyncExternalStore(onTranslationsChange, translations);
  const { near, exercise } = useExerciseLeft();
  const { corpus } = section;

  const [at, setAt] = useState<{ place: Place; fix: boolean } | null>(section.sentence && { place: section.sentence, fix: section.fix });
  const [phase, setPhase] = useState<"open" | "end" | "error">("open");
  /** Null: nothing typed. */
  const [input, setInput] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [, noted] = useState(0);
  /** The sentence whose present text was asked for: it is not shown before, so that one finds one's own words. */
  const [seen, setSeen] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const whole = useRef<HTMLDivElement>(null);

  const help = useHelpFor(language, at?.place ?? null);
  const wanted = { language, corpus, did, help };
  const wantedNow = useRef(wanted);
  wantedNow.current = wanted;

  // ---- the sentence

  /** The draft as this page last left it. */
  const kept = useRef<string | null>(null);
  const show = useCallback((place: Place, fix: boolean) => {
    setAt({ place, fix });
    setInput((kept.current = draft(placeOf(place.corpus, language, place.address))));
    setProblem("");
    setPhase("open");
    if (!fix) stopAt(pageOf("write", language, corpus), language, nameOf(place));
  }, [language, corpus]);

  /** Several may be asked for before the first has come: the last one counts. */
  const run = useRef(0);
  const next = useCallback(async () => {
    const mine = ++run.current;
    try {
      const place = await nextToWrite(wantedNow.current);
      if (mine !== run.current) return;
      if (!place) return setPhase("end");
      show(place, false);
      prepareNext(wantedNow.current);
      window.history.replaceState(null, "", translatePath("write", language, corpus, { sentence: place }));
    } catch {
      if (mine === run.current) setPhase("error");
    }
  }, [language, corpus, show]);

  useEffect(() => {
    if (section.sentence) {
      run.current++;
      show(section.sentence, section.fix);
      // For whoever goes on from here once the network is gone.
      prepareNext(wantedNow.current);
    } else {
      setAt(null);
      void next();
    }
  }, [section, show, next]);

  const place = at?.place ?? null;
  const known = place && knownSentence(language, place);
  // A text to correct is read again: somebody may have changed it since.
  const { details, failed, gone, refresh } = useSentence(place?.corpus ?? "", language, place && (at?.fix || known?.readWith !== help.join()) ? place.address : null, null, help);
  useEffect(() => {
    if (!details) return;
    noteSentence(language, fromDetails(details, help));
    noted((n) => n + 1);
    // `help` is what it was read with.
  }, [details, language]);

  const missing = phase === "open" && gone && !known;
  const unread = !missing && (phase === "error" || (failed && !known));
  const again = useCallback(() => {
    if (phase === "error") {
      setPhase("open");
      void next();
    } else refresh();
  }, [phase, next, refresh]);
  // The network is back: what an exercise knew of the sentence is completed too.
  useEffect(() => {
    if (!unread && !failed) return;
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [unread, failed, again]);

  // ---- the field

  const own = place && ownText(place.corpus, language, place.address);
  // The text shown now: one's own as long as the server has not worked it out, else the one it shows, whatever it
  // had made of one's own by the time it arrived.
  const settled = own && details
    ? own.state === "indexed" || details.versions.some((v) => v.text === own.text && did !== null && v.authors.includes(did))
    : own?.state === "indexed" && (known?.readWith === null || own.version !== "current");
  // Another version beside it is written from the one shown: one's own last one is not that one for being the last.
  const current = (settled || !own || !at?.fix ? known?.text : own.text) ?? own?.text ?? null;
  const base = at?.fix ? (current ?? "") : "";
  const value = input ?? base;
  const typed = cleanSegmentText(value);
  const unchanged = at?.fix === true && typed === cleanSegmentText(base);
  const closed = known?.closed === true && known.owner !== did;
  const shown = phase === "open" && known !== null && !closed;

  // A text that was not accepted comes back from the list under the page.
  const stored = place && draft(placeOf(place.corpus, language, place.address));
  useEffect(() => {
    if (stored === null || stored === kept.current) return;
    setInput((kept.current = stored));
    setProblem("");
  }, [stored]);

  // A finger would open the keyboard over a page not read yet: only a real keyboard gets the field at once.
  const key = place && nameOf(place);
  useEffect(() => {
    const el = field.current;
    if (!shown || !el || touchScreen()) return;
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
  }, [shown, key]);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value, shown]);

  /** On a phone, the field, its buttons and what is to be written stay together above the keyboard. */
  const reveal = useCallback(() => {
    const box = whole.current?.getBoundingClientRect();
    const seen = window.visualViewport;
    if (!touchScreen() || !box || !seen || document.activeElement !== field.current) return;
    // No further than the field: it is what one looks at.
    const by = Math.min(box.top - seen.offsetTop - 8, box.bottom - (seen.offsetTop + seen.height) + 8);
    if (by > 4) window.scrollBy({ top: by, behavior: "smooth" });
  }, []);
  useEffect(() => {
    const seen = window.visualViewport;
    seen?.addEventListener("resize", reveal);
    return () => seen?.removeEventListener("resize", reveal);
  }, [reveal]);

  function type(text: string) {
    // One sentence, one line: a pasted line break is a space.
    const line = oneLine(text);
    setInput(line);
    setProblem("");
    kept.current = cleanSegmentText(line) === cleanSegmentText(base) ? null : line;
    if (place) keepDraft(placeOf(place.corpus, language, place.address), kept.current);
  }

  // The sentence itself when it is an original, or the one played; else what it was read in, its original first.
  const original = known?.sourceLanguage === language || (at?.fix && !known?.sourceLanguage && near && exercise?.study === language);
  const itself = known && { language, text: known.text ?? "" };
  const read = known && (original ? itself : (known.texts.find((x) => x.language === known.sourceLanguage) ?? known.texts[0] ?? itself));
  /** Another text for an original: what is translated from it depends on what it means. */
  const rewritten = known?.sourceLanguage === language && current !== null;
  const marks = place?.corpus === INTERFACE_CORPUS && read ? [...new Set(read.text.match(/\{\{\s*[^{}]+?\s*\}\}/g) ?? [])] : [];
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

  function skip() {
    if (!place) return;
    // Nothing to go back to there.
    if (missing) keepDraft(placeOf(place.corpus, language, place.address), null);
    pass("write", wanted, place, !at?.fix);
    void next();
    // The keyboard stays open from one sentence to the next, if it was.
    if (!touchScreen()) field.current?.focus({ preventScroll: true });
  }

  function send() {
    if (!place || !known || !read || !typed || unchanged) return;
    const judge = translatePath("judge", language, corpus, { sentence: place, sent: true });
    const texts = ownTexts(place.corpus, language, place.address);
    const mine = texts.some((x) => x.text === current) || details?.versions.some((v) => v.text === current && did !== null && v.authors.includes(did));
    if (!texts.some((x) => x.text === typed)) {
      const wrong = whyNot(t, place.corpus, known.label, language, typed);
      if (wrong) return setProblem(wrong);
      const renders = { corpus: place.corpus, address: place.address, language: read.language, text: read.text, url: window.location.origin + corpusPath(place.corpus), ...(known.label && { label: known.label }) };
      saveTranslation(segmentRecord({ text: typed, language, renders, replaces: current }), current === null, known.licence);
      // To correct somebody else's text is to say that it is wrong. One may find several of one's own right: the former one
      // is only offered to be taken out, in Judge (ADR-0045). Not known yet whose it is, nothing is said of it.
      if (at?.fix && current !== null) {
        if (mine) offerRemoval(place.corpus, language, place.address, current);
        else if (did === null || details) vote([voteRecord({ language, renders, text: current, vote: "against" })], []);
      }
    } else keepDraft(placeOf(place.corpus, language, place.address), null);
    pass("write", wanted, place, !at?.fix);
    noteSent(language, place);
    navigateTo(judge);
    if (status === "disconnected" && !reconnecting && !asked) {
      asked = true;
      loginAsked();
      // Once Judge is there: the focus goes back to it.
      requestAnimationFrame(() => requestLogin(t("translating.loginReason"), loginDropped));
    }
  }

  function onKeyDown(e: KeyboardEvent) {
    // Enter also ends the composition of a character (229: Safari says it no other way).
    if (e.key !== "Enter" || e.altKey || e.nativeEvent.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    if (!e.repeat) send();
  }

  const label = t("translating.field", { language: name(language) });
  usePageTitle(t("translating.write"), name(language));
  const pieces = at?.fix && value !== base ? difference(base, value, language)[1] : [];

  return (
    <>
      <h1 className="sr-only">{label}</h1>
      {unread && (
        <div role="alert" className="space-y-3 rounded-2xl border bg-surface p-4">
          <p className="text-content">{t("translating.noConnection")}</p>
          <button type="button" onClick={again} className="rounded-lg border px-4 py-2 text-sm text-content hover:border-primary">
            {t("learn.retry")}
          </button>
        </div>
      )}
      {phase === "open" && !known && !unread && !missing && <p className="text-content-muted">{t("common.loading")}</p>}
      {phase === "end" && (
        <div className="rounded-2xl border bg-surface p-4">
          <p role="status" className="text-content">{t("translating.nothingToWrite")}</p>
          <Link href={translatePath("judge", language, corpus)} className="mt-3 inline-block rounded-xl bg-primary px-4 py-2.5 font-medium text-primary-fg hover:bg-primary-hover">{t("translating.judge")}</Link>
        </div>
      )}
      {(missing || (phase === "open" && closed)) && (
        <div className="space-y-3 rounded-2xl border bg-surface p-4">
          <p className="text-content">{t(missing ? "translating.refused.unknown-sentence" : "translating.refused.closed")}</p>
          <button type="button" onClick={skip} className="rounded-lg border px-4 py-2 text-sm text-content hover:border-primary">
            {t("translating.skip")}
          </button>
        </div>
      )}

      {shown && known && place && (
        <div ref={whole}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="rounded-2xl border bg-surface p-4"
          >
            {!at?.fix && known.text !== null && (
              <div className="mb-3 text-sm text-content-muted">
                <p>
                  {t("translating.writtenAlready")}{" "}
                  <button type="button" aria-expanded={seen === key} onMouseDown={(e) => e.preventDefault()} onClick={() => setSeen(seen === key ? null : key)} className="text-primary hover:underline">{t("translating.seeIt")}</button>
                </p>
                {seen === key && <p lang={language} dir={textDirection(language)} className="mt-1 break-words font-serif text-lg leading-snug text-content">{known.text}</p>}
              </div>
            )}
            {rewritten && <p className="mb-3 text-sm text-content">{t("choosing.originalNotice")}</p>}
            <div className="relative rounded-xl border bg-canvas focus-within:border-primary focus-within:ring-2">
              {/* The words changed, behind the field: a field cannot show them itself. */}
              {pieces.length > 0 && (
                <div aria-hidden lang={language} dir={textDirection(language)} className={`${FIELD} pointer-events-none absolute inset-0 overflow-hidden text-transparent`}>
                  {pieces.map((p, i) => (p.own ? <mark key={i} className="rounded bg-primary/15 text-transparent ring-1 ring-primary/40">{p.text}</mark> : p.text))}
                </div>
              )}
              <textarea
                ref={field}
                value={value}
                onChange={(e) => type(e.target.value)}
                onFocus={reveal}
                onKeyDown={onKeyDown}
                rows={2}
                lang={language}
                dir={textDirection(language)}
                enterKeyHint="send"
                aria-label={label}
                aria-describedby={problem ? "to-write write-problem" : "to-write"}
                aria-invalid={problem !== ""}
                className={`${FIELD} relative resize-none overflow-hidden bg-transparent text-content outline-none`}
              />
            </div>
            {marks.length > 0 && (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-content-muted">
                {t("translating.keepMarks")}
                {marks.map((m) => (
                  <button key={m} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insert(m)} title={t("translating.insertMark")} className="max-w-full break-all rounded border bg-canvas px-1.5 py-0.5 font-mono text-content hover:border-primary">
                    {m}
                  </button>
                ))}
              </div>
            )}
            {problem && <p id="write-problem" role="alert" className="mt-2 text-sm text-danger">{problem}</p>}
            <PublicNotice licence={known.licence ?? null} />
            {/* The field keeps the focus, so the keyboard stays open from one sentence to the next. */}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={skip} onMouseDown={(e) => e.preventDefault()} className="rounded-xl border bg-surface px-4 py-2.5 text-content hover:border-primary">
                {t("translating.skip")}
              </button>
              <button type="submit" disabled={!typed || unchanged} className="rounded-xl bg-primary px-5 py-2.5 font-medium text-primary-fg hover:bg-primary-hover focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50">
                {t("translating.send")}
              </button>
            </div>
          </form>
          <div className="mt-4 px-2 sm:px-4">
            <SentenceInLanguages key={key} sentence={known} language={language} id="to-write" />
          </div>
        </div>
      )}
      {/* Judge says it after each text; here, once one no longer comes from there. */}
      {!near && <div className="mt-4"><TranslationsStatus /></div>}
    </>
  );
}
