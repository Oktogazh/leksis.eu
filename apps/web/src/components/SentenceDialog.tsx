import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { cleanSegmentText, INTERFACE_CORPUS, segmentRecord, type SentenceResponse } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { corpusPath } from "../lib/routes";
import { oneLine, whyNot } from "../lib/segment-check";
import { draft, keepDraft, loginAsked, loginDropped, onTranslationsChange, ownText, placeOf, saveTranslation, translations } from "../lib/translations";
import { useSentence } from "../lib/use-sentence";
import { Dialog } from "./Dialog";
import { PublicNotice } from "./PublicNotice";
import { SentenceComments } from "./SentenceComments";
import { SentenceChoice } from "./SentenceChoice";
import { OtherLanguages, SentenceHistory } from "./SentenceRecord";

/** A text of a sentence that can be corrected here: its language, and the one it is read beside. */
export interface CorrectableText {
  language: string;
  /** Null: the corpus's own. */
  from: string | null;
  /** Others are translated from it on this page: say what correcting it does to them. */
  read?: boolean;
  /** Languages to show it in, before the person's own. */
  also?: readonly string[];
}

/**
 * One sentence of a corpus over the page, to correct it or choose between its versions, and go back to
 * where one was: after an exercise, and for the original of a translation. `onClose(true)`: saved.
 */
export function SentenceDialog({ corpus, address, text, title, onClose }: { corpus: string; address: number; text: CorrectableText; title: string; onClose: (saved: boolean) => void }) {
  return (
    <Dialog title={title} onClose={() => onClose(false)}>
      <OneText corpus={corpus} address={address} text={text} onSaved={() => onClose(true)} />
    </Dialog>
  );
}

const NONE: readonly string[] = [];

function OneText({ corpus, address, text, onSaved }: { corpus: string; address: number; text: CorrectableText; onSaved: () => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const sentence = useSentence(corpus, text.language, address, text.from, text.also ?? NONE);
  const { details, failed } = sentence;
  if (!details) return <p className="mt-4 text-sm text-content-muted">{failed ? t("choosing.loadError") : t("common.loading")}</p>;
  return (
    <>
      {details.source.language !== text.language && (
        <p className="mt-4 text-sm text-content-muted">
          {name(details.source.language)}
          <span lang={details.source.language} dir={textDirection(details.source.language)} className="mt-0.5 block break-words font-serif text-lg leading-relaxed text-content">{details.source.text}</span>
        </p>
      )}
      {/* Before the field: what the others say helps to correct. */}
      <OtherLanguages details={details} shown={[text.language, details.source.language]} />
      <Correction details={details} read={text.read === true} onSaved={onSaved} />
      <div className="mt-5 empty:hidden">
        <SentenceChoice sentence={sentence} />
      </div>
      <SentenceHistory details={details} />
      <SentenceComments details={details} folded />
    </>
  );
}

function Correction({ details, read, onSaved }: { details: SentenceResponse; read: boolean; onSaved: () => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { did, status } = useSession();
  const { requestLogin } = useLoginPrompt();
  useSyncExternalStore(onTranslationsChange, translations);
  const { corpus, language, address, source, sourceLanguage, licence } = details;
  const place = placeOf(corpus, language, address);
  const own = ownText(corpus, language, address);
  const current = own?.text ?? details.text ?? "";
  const [value, setValue] = useState(() => draft(place) ?? current);
  const [problem, setProblem] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const problemId = useId();
  const isOriginal = language === sourceLanguage;
  const typed = cleanSegmentText(value);

  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);

  if (corpus === INTERFACE_CORPUS && isOriginal) return <p className="mt-4 text-sm text-content">{t("translating.refused.source-in-code")}</p>;
  if (details.closed && details.owner !== did) return <p className="mt-4 text-sm text-content">{t("translating.refused.closed")}</p>;

  function type(v: string) {
    const line = oneLine(v);
    setValue(line);
    setProblem("");
    keepDraft(place, cleanSegmentText(line) === current ? null : line);
  }
  function save() {
    if (!typed || typed === current) return;
    const wrong = whyNot(t, corpus, details.label, language, typed);
    if (wrong) return setProblem(wrong);
    const renders = { corpus, address, language: source.language, text: source.text, url: window.location.origin + corpusPath(corpus), ...(details.label && { label: details.label }) };
    saveTranslation(segmentRecord({ text: typed, language, renders, replaces: current || null }), details.text === null, licence);
    onSaved();
    if (status === "disconnected") {
      loginAsked();
      // Once this window has closed and given the focus back: the prompt then takes it, and returns it there.
      requestAnimationFrame(() => requestLogin(t("translating.loginReason"), loginDropped));
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="mt-4"
    >
      {(isOriginal || read) && <p className="mb-2 text-sm text-content">{t(isOriginal ? "choosing.originalNotice" : "choosing.readNotice")}</p>}
      <textarea
        ref={field}
        value={value}
        onChange={(e) => type(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.nativeEvent.isComposing || e.keyCode === 229) return;
          e.preventDefault();
          if (!e.repeat) save();
        }}
        rows={2}
        lang={language}
        dir={textDirection(language)}
        aria-label={t("choosing.field", { language: name(language) })}
        aria-invalid={problem !== ""}
        aria-describedby={problem ? problemId : undefined}
        className="block w-full resize-none overflow-hidden rounded-xl border bg-canvas px-3 py-2.5 font-serif text-lg leading-relaxed text-content outline-none focus:border-primary focus:ring-2"
      />
      {problem && <p id={problemId} role="alert" className="mt-2 text-sm text-danger">{problem}</p>}
      {own?.version === "waiting" && <p className="mt-2 text-sm text-content-muted">{t("translating.state.proposed")}</p>}
      <PublicNotice licence={licence} />
      <button type="submit" disabled={!typed || typed === current} className="mt-3 rounded-lg bg-primary px-4 py-2.5 font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50">
        {t("choosing.save")}
      </button>
    </form>
  );
}
