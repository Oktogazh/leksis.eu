import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { SentenceResponse, VoteSide } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { castVote, forgetRemoval, inOrder, offeredRemoval, versionsToJudge, withdrawVersion, type JudgedVersion } from "../lib/choosing";
import { textDirection } from "../lib/language-search";
import { formatScore } from "../lib/scores";
import { loginAsked, loginDropped, ownTexts, translations } from "../lib/translations";
import type { SentenceState } from "../lib/use-sentence";

/** A second tap meant for the sentence before must not vote on this one. */
const SETTLE_MS = 400;
/** Logging in is asked for once a visit: the next votes wait, and the pages where people translate say so. */
let asked = false;

/** One's own text on its way, in words. */
function useGoing(): (state: JudgedVersion["going"]) => string {
  const { t } = useTranslation();
  const { connected, obstacle } = translations();
  return (state) => t(state !== "waiting" ? "translating.sent" : connected && !obstacle ? "translating.saving" : "translating.waitingHere");
}

/** One's own text, as long as the others cannot be read. */
export function OwnVersion({ text, language, state }: { text: string; language: string; state: JudgedVersion["going"] }) {
  const going = useGoing();
  return (
    <div className="py-4">
      <p lang={language} dir={textDirection(language)} className="break-words font-serif text-xl leading-snug text-content">{text}</p>
      <Yours note={going(state)} />
    </div>
  );
}

function Yours({ note }: { note?: string }) {
  const { t } = useTranslation();
  return (
    <p className="mt-1.5 text-sm text-content-muted">
      <span className="inline-block rounded-full border border-primary bg-primary/10 px-2.5 py-0.5 text-content">{t("translating.yoursTag")}</span>
      {note && <> {note}</>}
    </p>
  );
}

/**
 * The versions of a sentence, the best first, each with its score between a vote for it and a vote against it
 * (drawing 6J). A vote shows at once, and is sent behind (`translations.ts`). The order stays as long as the
 * sentence is open: a version must not move away from under the finger that votes on it.
 */
export function SentenceVersions({ sentence }: { sentence: SentenceState & { details: SentenceResponse } }) {
  const { t, i18n } = useTranslation();
  const { did, status, reconnecting } = useSession();
  const { requestLogin } = useLoginPrompt();
  const going = useGoing();
  const id = useId();
  const { details, own } = sentence;
  const { language, corpus, address } = details;
  /** The version one wrote and tried to vote for again. */
  const [already, setAlready] = useState<string | null>(null);
  /** The one of one's own versions that is about to be taken out. */
  const [removing, setRemoving] = useState<string | null>(null);
  /** That one was just corrected, and the question asked without a press on "Remove". */
  const [corrected, setCorrected] = useState<string | null>(null);
  const place = `${corpus}/${language}/${address}`;
  const since = useRef(0);
  useEffect(() => {
    since.current = Date.now();
    setAlready(null);
    const old = offeredRemoval(corpus, language, address);
    if (old === null) forgetRemoval();
    setCorrected(old);
    setRemoving(old);
  }, [place, corpus, language, address]);
  const answered = () => {
    forgetRemoval();
    setCorrected(null);
    setRemoving(null);
  };

  const order = useRef<{ place: string; texts: string[] }>({ place, texts: [] });
  const versions = inOrder(order.current.place === place ? order.current.texts : [], versionsToJudge(details, own, ownTexts(corpus, language, address), did));
  useEffect(() => {
    order.current = { place, texts: versions.map((v) => v.text) };
  });

  const closed = details.closed && !(did !== null && details.owner === did);

  function say(v: JudgedVersion, side: VoteSide) {
    if (Date.now() - since.current < SETTLE_MS) return;
    const counts = castVote(details, own, v, side);
    setAlready(counts ? null : v.text);
    if (!counts || status !== "disconnected" || reconnecting || asked) return;
    asked = true;
    loginAsked();
    requestLogin(t("choosing.loginReason"), loginDropped);
  }
  return (
    <>
      <ul aria-label={t("choosing.versions")} className="divide-y">
        {versions.map((v, i) => (
          <li key={v.text} className="py-4">
            <p id={`${id}-${i}`} lang={language} dir={textDirection(language)} className="break-words font-serif text-xl leading-snug text-content">{v.text}</p>
            {v.yours && <Yours {...(v.going && v.going !== "indexed" && { note: going(v.going) })} />}
            <div className="mt-2 flex flex-wrap items-center justify-end gap-x-4 gap-y-2">
              {v.yours && removing !== v.text && (
                <button type="button" onClick={() => setRemoving(v.text)} aria-describedby={`${id}-${i}`} className="me-auto rounded-lg py-2 text-sm text-content-muted hover:text-content hover:underline">
                  {t("choosing.remove")}
                </button>
              )}
              <div role="group" aria-labelledby={`${id}-${i}`} className="flex items-stretch overflow-hidden rounded-full border bg-surface">
                <Thumb side="for" pressed={v.side === "for"} disabled={closed} onPress={() => say(v, "for")} />
                <span className="flex min-w-[4.5rem] items-center justify-center px-1 font-mono text-base tabular-nums text-content">
                  <span className="sr-only">{t("choosing.score")} </span>
                  <bdi dir="ltr">{formatScore(v.score, i18n.language)}</bdi>
                </span>
                <Thumb side="against" pressed={v.side === "against"} disabled={closed} onPress={() => say(v, "against")} />
              </div>
            </div>
            {removing === v.text && (
              <div role="group" aria-label={t("choosing.remove")} className="mt-3 rounded-xl border bg-canvas p-3 text-sm text-content">
                <p>{t(corrected === v.text ? "choosing.correctedAsk" : "choosing.removeAsk")}</p>
                <div className="mt-2 flex flex-wrap justify-end gap-2">
                  <button type="button" autoFocus={corrected !== v.text} onClick={answered} className="rounded-lg border bg-surface px-3 py-1.5 hover:border-primary">{t("choosing.keep")}</button>
                  <button type="button" onClick={() => { answered(); withdrawVersion(details, own, v.text, did); }} className="rounded-lg border border-danger px-3 py-1.5 text-danger hover:bg-danger/10">{t("choosing.remove")}</button>
                </div>
              </div>
            )}
            {already === v.text && <p role="status" className="mt-2 text-sm text-content-muted">{t("choosing.own")}</p>}
          </li>
        ))}
      </ul>
      {closed && <p className="py-3 text-sm text-content-muted">{t("translating.refused.closed")}</p>}
    </>
  );
}

/** Pressed, it is filled as well as coloured. */
function Thumb({ side, pressed, disabled, onPress }: { side: VoteSide; pressed: boolean; disabled: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const on = side === "for" ? "bg-success text-surface" : "bg-danger text-surface";
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={t(`choosing.${side}`)}
      title={t(`choosing.${side}`)}
      disabled={disabled}
      onClick={onPress}
      className={`grid h-11 w-12 shrink-0 place-items-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset disabled:opacity-50 ${pressed ? on : "text-content-muted enabled:hover:bg-surface-muted enabled:hover:text-content"}`}
    >
      <svg aria-hidden viewBox="0 0 24 24" className={`h-6 w-6 ${side === "against" ? "rotate-180" : ""}`} fill={pressed ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round">
        <path d="M3.5 10.5h3.5v10H3.5z" />
        <path d="M9 10.5 12.5 3a2.5 2.5 0 0 1 2.4 3.1L14 9.5h4.6a2 2 0 0 1 2 2.4l-1.3 7a2 2 0 0 1-2 1.6H9z" />
      </svg>
    </button>
  );
}
