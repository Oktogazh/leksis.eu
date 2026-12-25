import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { ContestReason } from "@leksis/types";
import { ASK_WHICH_IS_BETTER, worthAsking } from "../lib/choosing";
import type { AnswerResult, Round } from "../lib/learn-client";
import { say, useSaid } from "../lib/play-return";
import { onTranslationsChange, translations } from "../lib/translations";
import { useSession } from "../auth/SessionProvider";
import { useSentence } from "../lib/use-sentence";
import { Dialog } from "./Dialog";
import { SentenceVersions } from "./SentenceVersions";
import { TranslationsStatus } from "./TranslationsStatus";

export type Correctable = Extract<ContestReason, "sentence" | "translation">;
const isCorrectable = (reason: ContestReason): reason is Correctable => reason === "sentence" || reason === "translation";

/** The language of the translation a round was shown with, when it can be corrected. */
export const translationOf = (round: Round): string | null => (round.hint && round.hint.language !== round.item.language ? round.hint.language : null);

/**
 * "Something wrong with this exercise?", after a right or a wrong answer (docs: "Saying what is wrong").
 * Choosing a reason sends it; the sentence and the translation then open in Write (`onCorrect`), from
 * where one comes back to the exercise as it was. A sentence of the dictionary has no corpus to correct.
 *
 * `onDone`: the line that had the focus is gone.
 */
export function Report({ round, result, given, contests, onCorrect, onDone }: {
  round: Round;
  result: AnswerResult;
  /** The learner's last answer. */
  given: string;
  contests: number;
  onCorrect: (which: Correctable) => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { status, reconnecting } = useSession();
  const { obstacle } = useSyncExternalStore(onTranslationsChange, translations);
  const [choosing, setChoosing] = useState(false);
  const { busy, error, done, corrected } = useSaid(round.receivedAt);
  const { origin } = round.item;
  const attempt = result.server?.attempt ?? null;
  const lost = result.verdict === "wrong";
  const reasons = [
    // Only letters can fit; a right answer is the one expected.
    ...(lost && /\p{L}/u.test(given) ? ["alternative"] : []),
    "sentence",
    ...(translationOf(round) ? ["translation"] : []),
    "guess",
    "misplaced",
    // A gap the server refused is out of play already: only its texts can still be corrected.
  ].filter((r): r is ContestReason => !result.refused || (origin !== null && isCorrectable(r as ContestReason)));

  function choose(reason: ContestReason) {
    setChoosing(false);
    const corrects = isCorrectable(reason) && origin !== null;
    const said = attempt ? say(round.receivedAt, attempt, reason, round.item.language, lost) : null;
    if (corrects) onCorrect(reason);
    else void said?.then((ok) => ok && onDone());
  }

  const correct = done && isCorrectable(done.reason) && origin ? done.reason : null;
  if (!reasons.length) return null;
  return (
    <>
      {done ? (
        <div className="space-y-1 rounded-lg bg-surface-muted px-3 py-2 text-sm text-content">
          <p>
            {t(done.scope === "item" ? "learn.report.doneItem" : done.scope === "none" ? "learn.report.doneTranslation" : "learn.report.doneGap")}
            {done.takenBack && <> {t("learn.report.takenBack", { rating: Math.round(done.learner.r) })}</>}
          </p>
          {correct && !corrected && (
            <button type="button" onClick={() => onCorrect(correct)} className="font-medium text-primary hover:underline">
              {t(correct === "sentence" ? "learn.report.correctSentence" : "learn.report.correctTranslation")}
            </button>
          )}
        </div>
      ) : (
        <button type="button" disabled={busy} onClick={() => setChoosing(true)} className="flex w-full items-center justify-between gap-3 rounded-xl border bg-surface px-3 py-3 text-start text-[0.9375rem] font-medium text-content hover:border-primary disabled:opacity-50">
          {t("learn.report.open")}
          <Chevron />
        </button>
      )}
      {/* Logged out or offline, it is only in this browser. */}
      {corrected && reconnecting && <p role="status" className="text-sm text-content-muted">{t("auth.reconnecting")}</p>}
      {corrected && !reconnecting && (status === "disconnected" || obstacle ? <TranslationsStatus /> : <p className="text-sm text-content">{t("learn.report.saved")}</p>)}
      {error && <p role="alert" className="text-sm text-danger">{t("learn.report.error", { message: error })}</p>}
      {choosing && (
        <Dialog title={t("learn.report.title")} onClose={() => setChoosing(false)}>
          <ul className="mt-3 divide-y border-t">
            {reasons.map((reason) => (
              <li key={reason}>
                <button
                  type="button"
                  // Kept offline, the answer has no address to send the reason to; its texts can still be corrected.
                  disabled={!attempt && !(isCorrectable(reason) && origin)}
                  onClick={() => choose(reason)}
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
    </>
  );
}

const Chevron = () => <span aria-hidden className="text-xl leading-none text-content-muted rtl:-scale-x-100">›</span>;

/** "Which one is better?", when somebody is waiting for an answer about this sentence. Switched off. */
export function AskWhichIsBetter({ round }: { round: Round }) {
  return ASK_WHICH_IS_BETTER && round.item.origin && !round.offline ? <Asked round={round} origin={round.item.origin} /> : null;
}

function Asked({ round, origin }: { round: Round; origin: { corpus: string; address: number } }) {
  const { t } = useTranslation();
  const { did } = useSession();
  const { language } = round.item;
  const translation = translationOf(round);
  const played = useSentence(origin.corpus, language, origin.address, translation, undefined, true);
  const translated = useSentence(origin.corpus, translation ?? language, translation ? origin.address : null, null, undefined, true);
  const [asked, setAsked] = useState<"played" | "translated" | null>(null);
  const isWorth = (s: typeof played) => !!s.details && worthAsking(s.details, did, s.own);
  const which = isWorth(played) ? "played" : isWorth(translated) ? "translated" : null;
  // Once asked it stays, to show the choice made and take it back.
  useEffect(() => {
    if (which) setAsked((a) => a ?? which);
  }, [which]);
  const { details, ...state } = asked === "translated" ? translated : played;
  if (!asked || !details) return null;
  return (
    <div className="border-t pt-4">
      <p className="text-sm font-medium text-content">{t("choosing.title")}</p>
      <SentenceVersions sentence={{ ...state, details }} />
    </div>
  );
}
