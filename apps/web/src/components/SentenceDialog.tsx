import { useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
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
  /** The name of its tab, when there are several. */
  label?: string;
}

/**
 * One sentence of a corpus over the page, to correct it or choose between its versions, and go back to
 * where one was: after an exercise, and for the original of a translation. `onClose(true)`: saved.
 */
export function SentenceDialog({ corpus, address, texts, title, onClose }: { corpus: string; address: number; texts: CorrectableText[]; title: string; onClose: (saved: boolean) => void }) {
  const { t } = useTranslation();
  const [at, setAt] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const heading = useId();
  const text = texts[at] ?? texts[0]!;

  // Where one was: the focus goes back to it, whatever closed the dialog.
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      before?.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // Not the login prompt's, when it is open over this one.
      const over = document.activeElement?.closest('[role="dialog"]');
      if (e.key === "Escape" && !e.isComposing && (!over || over === box.current)) onClose(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  function keepInside(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key !== "Tab") return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), textarea, summary") ?? [])].filter((x) => x.offsetParent !== null);
    const [first, last] = [all[0], all.at(-1)];
    const here = document.activeElement;
    if (e.shiftKey ? here === first || here === box.current : here === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  }

  // Outside the page: what opens it may be inside a form, and events still climb to it through React.
  return createPortal(
    <div onSubmit={(e) => e.stopPropagation()} className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1} onKeyDown={keepInside} className="max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-t-2xl border bg-surface p-4 shadow-lg outline-none sm:max-w-xl sm:rounded-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={heading} className="text-lg font-semibold text-content">{title}</h2>
          <button type="button" onClick={() => onClose(false)} aria-label={t("choosing.closeDialog")} className="-mr-1 -mt-1 rounded-lg px-2.5 py-1 text-xl leading-none text-content-muted hover:bg-surface-muted hover:text-content">
            <span aria-hidden>×</span>
          </button>
        </div>
        {texts.length > 1 && (
          <div role="group" aria-label={t("choosing.which")} className="mt-3 flex flex-wrap gap-2">
            {texts.map((x, i) => (
              <button key={x.language} type="button" aria-pressed={i === at} onClick={() => setAt(i)} className={`rounded-full border px-3 py-1 text-sm ${i === at ? "border-primary bg-primary/10 font-medium text-content" : "text-content-muted hover:border-primary"}`}>
                {x.label}
              </button>
            ))}
          </div>
        )}
        <OneText key={text.language} corpus={corpus} address={address} text={text} onSaved={() => onClose(true)} />
      </div>
    </div>,
    document.body,
  );
}

function OneText({ corpus, address, text, onSaved }: { corpus: string; address: number; text: CorrectableText; onSaved: () => void }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const sentence = useSentence(corpus, text.language, address, text.from);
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
      <Correction details={details} read={text.read === true} onSaved={onSaved} />
      <div className="mt-5 empty:hidden">
        <SentenceChoice sentence={sentence} />
      </div>
      <OtherLanguages details={details} shown={[text.language, details.source.language]} />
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
      requestLogin(t("translating.loginReason"), loginDropped);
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
