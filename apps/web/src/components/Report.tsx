import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import type { ContestReason, ContestResponse } from "@leksis/types";
import { contest, type AnswerResult, type Round } from "../lib/learn-client";
import { ASK_WHICH_IS_BETTER, worthAsking } from "../lib/choosing";
import { useSession } from "../auth/SessionProvider";
import { useSentence } from "../lib/use-sentence";
import { Dialog } from "./Dialog";
import { SentenceChoice } from "./SentenceChoice";
import { SentenceDialog, type CorrectableText } from "./SentenceDialog";
import { TranslationsStatus } from "./TranslationsStatus";

type Correctable = Extract<ContestReason, "sentence" | "translation">;
const isCorrectable = (reason: ContestReason): reason is Correctable => reason === "sentence" || reason === "translation";

/** The texts of a round that can be corrected: the sentence, and the translation it was shown with. */
function textsOf(round: Round): { sentence: CorrectableText; translation: CorrectableText | null } {
  const { language } = round.item;
  const hint = round.hint && round.hint.language !== language ? round.hint.language : null;
  return {
    sentence: { language, from: hint },
    // Read beside the corpus's own text rather than the sentence played, often a translation too.
    translation: hint ? { language: hint, from: null, also: [language] } : null,
  };
}

/**
 * "Something wrong with this exercise?", after a right or a wrong answer (docs: "Saying what is wrong").
 * Choosing a reason sends it; the sentence and the translation then open for correction, over the game,
 * which stays as it is. A sentence of the dictionary has no corpus to correct.
 *
 * `onCorrecting`: the time to fetch the next exercise. `onDone`: the line that had the focus is gone.
 */
export function Report({ round, result, given, contests, onCorrecting, onDone }: {
  round: Round;
  result: AnswerResult;
  /** The learner's last answer. */
  given: string;
  contests: number;
  onCorrecting: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { status } = useSession();
  const [choosing, setChoosing] = useState(false);
  const [correcting, setCorrecting] = useState<Correctable | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<(ContestResponse & { reason: ContestReason }) | null>(null);
  const { origin } = round.item;
  const texts = textsOf(round);
  const attempt = result.server?.attempt ?? null;
  const lost = result.verdict === "wrong";
  const reasons = [
    // Only letters can fit; a right answer is the one expected.
    ...(lost && /\p{L}/u.test(given) ? ["alternative"] : []),
    "sentence",
    ...(texts.translation ? ["translation"] : []),
    "guess",
    "misplaced",
    // A gap the server refused is out of play already: only its texts can still be corrected.
  ].filter((r): r is ContestReason => !result.refused || (origin !== null && isCorrectable(r as ContestReason)));

  async function choose(reason: ContestReason) {
    setChoosing(false);
    const corrects = isCorrectable(reason) && origin !== null;
    if (corrects) {
      setCorrecting(reason);
      onCorrecting();
    }
    if (!attempt) return;
    setBusy(true);
    setError("");
    try {
      setDone({ ...(await contest(attempt, reason, round.item.language, lost)), reason });
      if (!corrects) onDone();
    } catch (err) {
      setError(t("learn.report.error", { message: errorText(err) }));
    } finally {
      setBusy(false);
    }
  }

  const correct = done && isCorrectable(done.reason) && origin ? done.reason : null;
  const correctLabel = (which: Correctable) => t(which === "sentence" ? "learn.report.correctSentence" : "learn.report.correctTranslation");
  if (!reasons.length) return null;
  return (
    <>
      {done ? (
        <div className="space-y-1 rounded-lg bg-surface-muted px-3 py-2 text-sm text-content">
          <p>
            {t(done.scope === "item" ? "learn.report.doneItem" : done.scope === "none" ? "learn.report.doneTranslation" : "learn.report.doneGap")}
            {done.takenBack && <> {t("learn.report.takenBack", { rating: Math.round(done.learner.r) })}</>}
          </p>
          {correct && !saved && (
            <button type="button" onClick={() => setCorrecting(correct)} className="font-medium text-primary hover:underline">
              {correctLabel(correct)}
            </button>
          )}
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setChoosing(true)} className="flex w-full items-center justify-between gap-3 rounded-xl border bg-surface px-3 py-3 text-start text-[0.9375rem] font-medium text-content hover:border-primary disabled:opacity-50">
          {t("learn.report.open")}
          <Chevron />
        </button>
      )}
      {/* Logged out, it is only in this browser. */}
      {saved && (status === "disconnected" ? <TranslationsStatus /> : <p className="text-sm text-content">{t("learn.report.saved")}</p>)}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {choosing && (
        <Dialog title={t("learn.report.title")} onClose={() => setChoosing(false)}>
          <ul className="mt-3 divide-y border-t">
            {reasons.map((reason) => (
              <li key={reason}>
                <button
                  type="button"
                  // Kept offline, the answer has no address to send the reason to; its texts can still be corrected.
                  disabled={!attempt && !(isCorrectable(reason) && origin)}
                  onClick={() => void choose(reason)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-start hover:text-primary disabled:opacity-50"
                >
                  <span>
                    <span className="block font-medium">{t(`learn.report.reasons.${reason}.name`)}</span>
                    <span className="block text-sm text-content-muted">{t(`learn.report.reasons.${reason}.about`)}</span>
                  </span>
                  <Chevron />
                </button>
              </li>
            ))}
          </ul>
          {result.refused ? null : !attempt ? (
            <p className="border-t pt-3 text-sm text-content-muted">{t("learn.report.offline")}</p>
          ) : (
            lost && <p className="border-t pt-3 text-sm text-content-muted">{contests > 0 ? `${t("learn.report.pointsBack")} ${t("learn.contestLeft", { count: contests })}` : t("learn.report.pointsStay")}</p>
          )}
        </Dialog>
      )}
      {correcting && origin && (
        <SentenceDialog
          corpus={origin.corpus}
          address={origin.address}
          text={texts[correcting] ?? texts.sentence}
          title={correctLabel(correcting)}
          onClose={(ok) => {
            setCorrecting(null);
            if (ok) setSaved(true);
            onDone();
          }}
        />
      )}
    </>
  );
}

const Chevron = () => <span aria-hidden className="text-xl leading-none text-content-muted rtl:-scale-x-100">›</span>;

/** "Which one is better?", when somebody is waiting for an answer about this sentence. Switched off. */
export function AskWhichIsBetter({ round }: { round: Round }) {
  return ASK_WHICH_IS_BETTER && round.item.origin && !round.offline ? <Asked round={round} origin={round.item.origin} /> : null;
}

function Asked({ round, origin }: { round: Round; origin: { corpus: string; address: number } }) {
  const { did } = useSession();
  const { sentence, translation } = textsOf(round);
  const played = useSentence(origin.corpus, sentence.language, origin.address, sentence.from);
  const translated = useSentence(origin.corpus, translation?.language ?? sentence.language, translation ? origin.address : null, null);
  const [asked, setAsked] = useState<"played" | "translated" | null>(null);
  const isWorth = (s: typeof played) => !!s.details && worthAsking(s.details, did, s.own);
  const which = isWorth(played) ? "played" : isWorth(translated) ? "translated" : null;
  // Once asked it stays, to show the choice made and take it back.
  useEffect(() => {
    if (which) setAsked((a) => a ?? which);
  }, [which]);
  if (!asked) return null;
  return (
    <div className="border-t pt-4">
      <SentenceChoice sentence={asked === "played" ? played : translated} />
    </div>
  );
}
