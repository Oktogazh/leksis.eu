import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { useHelpFor } from "../lib/help-languages";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { usePageTitle } from "../lib/page-title";
import { translatePath, type TranslateSection } from "../lib/routes";
import { fromDetails, knownSentence, nextToJudge, noteSentence, pass, type Place } from "../lib/translate-next";
import { onTranslationsChange, ownText, translations } from "../lib/translations";
import { useSentence } from "../lib/use-sentence";
import { Link } from "./Link";
import { Quotes } from "./Quotes";
import { SentenceChoice, useToChoose } from "./SentenceChoice";
import { SentenceDetails } from "./SentenceDetails";
import { TranslationsStatus } from "./TranslationsStatus";

const PLAIN = "rounded-xl border bg-surface px-4 py-2.5 text-center font-medium text-content hover:border-primary";
const FIRST = "rounded-xl bg-primary px-4 py-2.5 text-center font-medium text-primary-fg hover:bg-primary-hover";

/**
 * Judge, where Send always leads. A first version: the choice between the versions is the one there was
 * (`SentenceChoice`); the thumbs and scores of drawing 6J come with item 4 of the plan.
 */
export function TranslateJudge({ section, language }: { section: TranslateSection; language: string }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { did } = useSession();
  const { obstacle, connected } = useSyncExternalStore(onTranslationsChange, translations);
  const { corpus } = section;
  const [place, setPlace] = useState<Place | null>(section.sentence);
  const [sent, setSent] = useState(section.sent);
  const [phase, setPhase] = useState<"open" | "end" | "error">("open");
  const [more, setMore] = useState(false);
  const box = useRef<HTMLElement>(null);
  const help = useHelpFor(language, place);
  const wanted = { language, corpus, did, help };
  const wantedNow = useRef(wanted);
  wantedNow.current = wanted;

  const run = useRef(0);
  const next = useCallback(async () => {
    const mine = ++run.current;
    try {
      const found = await nextToJudge(wantedNow.current);
      if (mine !== run.current) return;
      setMore(false);
      setPlace(found);
      setPhase(found ? "open" : "end");
      if (found) window.history.replaceState(null, "", translatePath("judge", language, corpus, { sentence: found }));
    } catch {
      if (mine === run.current) setPhase("error");
    }
  }, [language, corpus]);
  useEffect(() => {
    setPlace(section.sentence);
    setSent(section.sent);
    setPhase("open");
    setMore(false);
    if (section.sentence) run.current++;
    else void next();
  }, [section, next]);

  const sentence = useSentence(place?.corpus ?? "", language, place?.address ?? null, null, help);
  const { details, failed, refresh } = sentence;
  const toChoose = useToChoose(sentence);
  useEffect(() => {
    if (details) noteSentence(language, fromDetails(details, help));
    // `help` is what it was read with.
  }, [details, language]);
  const known = details ? fromDetails(details, help) : place && knownSentence(language, place);

  const again = useCallback(() => {
    if (phase === "error") {
      setPhase("open");
      void next();
    } else refresh();
  }, [phase, next, refresh]);
  const stuck = phase === "error" || failed;
  useEffect(() => {
    if (!stuck) return;
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [stuck, again]);

  // The button that led here is gone: from here, Tab goes on to the versions.
  const key = place && `${place.corpus}.${place.address}`;
  useEffect(() => {
    if (key) box.current?.focus({ preventScroll: true });
  }, [key]);

  const own = place && ownText(place.corpus, language, place.address);
  /** One's own text, as long as the versions read do not have it. */
  const mine = own && !details?.versions.some((v) => v.text === own.text && (did === null || v.authors.includes(did))) ? own : null;
  const current = details?.text ?? null;
  const yours = !!details?.versions.some((v) => v.text === current && did !== null && v.authors.includes(did));

  function another() {
    if (place) pass("judge", wanted, place);
    setSent(false);
    void next();
  }

  usePageTitle(t("translating.judge"), name(language));
  const version = (text: string, tag: string | null) => (
    <div className="rounded-xl border bg-canvas p-3">
      <p lang={language} dir={textDirection(language)} className="break-words font-serif text-lg leading-relaxed text-content">{text}</p>
      {tag && <p className="mt-1 text-sm text-content-muted">{tag}</p>}
    </div>
  );
  const buttons = (
    <div className="mt-4 flex flex-wrap gap-2">
      {place && <button type="button" onClick={another} className={`${sent ? `${PLAIN} order-2` : FIRST} flex-1 basis-32`}>{t("translating.judgeAnother")}</button>}
      <Link href={translatePath("write", language, corpus)} className={`${sent || !place ? `${FIRST} order-1` : PLAIN} flex-1 basis-32`}>{t("translating.writeAnother")}</Link>
    </div>
  );

  return (
    <>
      <h1 className="sr-only">{t("translating.judgeIn", { language: name(language) })}</h1>
      {phase === "error" || (failed && !known && !mine) ? (
        <div role="alert" className="space-y-3 rounded-2xl border bg-surface p-4">
          <p className="text-content">{t("translating.noConnection")}</p>
          <button type="button" onClick={again} className="rounded-lg border px-4 py-2 text-sm text-content hover:border-primary">
            {t("learn.retry")}
          </button>
        </div>
      ) : phase === "end" ? (
        <>
          <p role="status" className="rounded-2xl border bg-surface p-4 text-content">{t("choosing.end")}</p>
          {buttons}
        </>
      ) : !place || (!known && !mine) ? (
        <p className="text-content-muted">{t("common.loading")}</p>
      ) : (
        <section ref={box} tabIndex={-1} aria-label={t("translating.judgeIn", { language: name(language) })} className="outline-none">
          <div className="px-2 sm:px-4">
            <Quotes texts={known?.texts ?? []} />
          </div>
          <div className="mt-4 space-y-3 rounded-2xl border bg-surface p-4">
            {mine && version(mine.text, `${t("translating.yoursTag")} · ${t(mine.state === "waiting" ? (connected && !obstacle ? "translating.saving" : "translating.waitingHere") : "translating.sent")}`)}
            {details && (toChoose ? <SentenceChoice sentence={sentence} /> : current !== null && current !== mine?.text && version(current, yours ? t("translating.yoursTag") : null))}
            {details && !mine && details.versions.length === 0 && <p className="text-content-muted">{t("translating.noVersion")}</p>}
            {!details && <p className="text-sm text-content-muted">{t(failed ? "translating.othersLater" : "common.loading")}</p>}
            <Link href={translatePath("write", language, corpus, { sentence: place })} className="inline-block py-1 text-primary hover:underline">
              {t("translating.better")}
            </Link>
          </div>
          {buttons}
          {details && (
            <div className="mt-4">
              <button type="button" aria-expanded={more} onClick={() => setMore((m) => !m)} className="py-2 text-sm text-content-muted hover:text-content">
                {t("translating.more")} <span aria-hidden>{more ? "▴" : "▾"}</span>
              </button>
              {more && <SentenceDetails corpus={details.corpus} language={language} row={details} sentence={sentence} scope={corpus} />}
            </div>
          )}
        </section>
      )}
      <div className="mt-4"><TranslationsStatus /></div>
    </>
  );
}
