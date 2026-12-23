import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { Round } from "../lib/learn-client";
import { ASK_WHICH_IS_BETTER, worthAsking } from "../lib/choosing";
import { useSession } from "../auth/SessionProvider";
import { useSentence } from "../lib/use-sentence";
import { SentenceChoice } from "./SentenceChoice";
import { SentenceDialog, type CorrectableText } from "./SentenceDialog";

/** The texts of a round that can be improved: the sentence, and the translation it was shown with. */
function textsOf(round: Round, t: (key: "choosing.sentence" | "choosing.translation") => string): CorrectableText[] {
  const { language } = round.item;
  const hint = round.hint && round.hint.language !== language ? round.hint.language : null;
  return [
    { language, from: hint, label: t("choosing.sentence") },
    // Read beside the corpus's own text rather than the sentence played, often a translation too.
    ...(hint ? [{ language: hint, from: null, label: t("choosing.translation") }] : []),
  ];
}

/**
 * After an answer: correct the sentence or its translation, over the game, which stays as it is.
 * `onOpen`: the time to fetch the next exercise. A sentence of the dictionary has no corpus to correct.
 */
export function Improve({ round, onOpen }: { round: Round; onOpen: () => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const { origin } = round.item;
  if (!origin) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          onOpen();
        }}
        className="ml-auto rounded-lg px-3 py-2 text-sm text-content-subtle hover:text-content"
      >
        {t(saved ? "choosing.improved" : "choosing.improve")}
      </button>
      {open && (
        <SentenceDialog
          corpus={origin.corpus}
          address={origin.address}
          texts={textsOf(round, t)}
          title={t("choosing.improveTitle")}
          onClose={(done) => {
            setOpen(false);
            if (done) setSaved(true);
          }}
        />
      )}
    </>
  );
}

/** "Which one is better?", when somebody is waiting for an answer about this sentence. Switched off. */
export function AskWhichIsBetter({ round }: { round: Round }) {
  return ASK_WHICH_IS_BETTER && round.item.origin && !round.offline ? <Asked round={round} origin={round.item.origin} /> : null;
}

function Asked({ round, origin }: { round: Round; origin: { corpus: string; address: number } }) {
  const { t } = useTranslation();
  const { did } = useSession();
  const [text, other] = textsOf(round, t);
  const played = useSentence(origin.corpus, text!.language, origin.address, text!.from);
  const translated = useSentence(origin.corpus, other?.language ?? text!.language, other ? origin.address : null, null);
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
