import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../lib/data-texts";
import type { SentenceVersion } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { choose, presentChoice, versionsToChoose, withdraw } from "../lib/choosing";
import { settleSentence } from "../lib/corpus-client";
import { textDirection } from "../lib/language-search";
import { difference, type Piece } from "../lib/text-diff";
import { loginAsked, loginDropped } from "../lib/translations";
import type { SentenceState } from "../lib/use-sentence";
import { SentenceAuthor } from "./SentenceAuthor";

/** A second click meant for the sentence before must not choose in this one. */
const SETTLE_MS = 400;
/** Logging in is asked for once a visit: the next choices wait, and the pages where people translate say so. */
let asked = false;

/** Whether this person has something to choose, or to take back, in a sentence. */
export function useToChoose({ details, own }: SentenceState): boolean {
  const { did } = useSession();
  return !!details && versionsToChoose(details, did, presentChoice(details, own)).length > 0;
}

/**
 * The versions of a sentence side by side, and the person's choice between them; with a single one to
 * verify, whether it is right. Nothing when there is nothing to choose.
 */
export function SentenceChoice({ sentence, focus = false, onChosen }: { sentence: SentenceState; focus?: boolean; onChosen?: (text: string) => void }) {
  const { t } = useTranslation();
  const { agent, did, status } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { details, own, refresh } = sentence;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const since = useRef(0);
  const place = details ? `${details.corpus}/${details.language}/${details.address}` : null;
  useEffect(() => {
    since.current = Date.now();
    setError("");
    if (place && focus) box.current?.focus({ preventScroll: true });
  }, [place, focus]);
  if (!details) return null;

  const choice = presentChoice(details, own);
  const versions = versionsToChoose(details, did, choice);
  const [current, ...waiting] = versions;
  if (!current) return null;
  const several = waiting.length > 0;
  const isOwner = did !== null && details.owner === did;
  const mayVote = !details.closed || isOwner;
  const { language } = details;

  const login = () => {
    if (status !== "disconnected" || asked) return;
    asked = true;
    loginAsked();
    requestLogin(t("choosing.loginReason"), loginDropped);
  };
  const prefer = (text: string) => {
    if (Date.now() - since.current < SETTLE_MS) return;
    choose(details, own, text);
    onChosen?.(text);
    login();
  };
  async function settle(text: string) {
    if (!agent || busy || !details) return;
    setBusy(true);
    setError("");
    try {
      await settleSentence(agent, details.corpus, details.address, { language, text });
      refresh();
      onChosen?.(text);
    } catch (err) {
      setError(t("choosing.settleError", { message: errorText(err) }));
    } finally {
      setBusy(false);
    }
  }

  const effect = (v: SentenceVersion): string => {
    const e = details.effects.find((x) => x.text === v.text);
    if (!several) return t("choosing.effect.right");
    if (!e) return "";
    if (v === current) return t(e.settled ? "choosing.effect.stays" : "choosing.effect.staysOpen");
    return t(e.shown ? "choosing.effect.replaces" : "choosing.effect.counts");
  };

  return (
    <div ref={box} role="group" tabIndex={-1} aria-label={t(several ? "choosing.title" : "choosing.titleOne")} className="outline-none">
      <p className="text-sm font-medium text-content">{t(several ? "choosing.title" : "choosing.titleOne")}</p>
      <ul className={`mt-2 grid gap-3 ${several ? "sm:grid-cols-2" : ""}`}>
        {versions.map((v) => {
          const [mine, theirs] = several ? difference(current.text, (v === current ? waiting[0]! : v).text, language) : [[{ text: v.text, own: false }], []];
          const isMine = did !== null && v.authors.includes(did);
          const chosen = choice === v.text;
          return (
            <li key={v.text} className={`flex flex-col rounded-xl border p-3 ${chosen ? "border-primary bg-primary/5" : "bg-canvas"}`}>
              <p className="text-xs text-content-muted">
                {several && <>{t(v === current ? "choosing.shown" : "choosing.proposed")} · </>}
                <SentenceAuthor author={v.authors[0]!} />
              </p>
              <p lang={language} dir={textDirection(language)} className="mt-1 break-words font-serif text-lg leading-relaxed text-content">
                <Marked pieces={v === current ? mine : theirs} />
              </p>
              <div className="mt-auto pt-2">
                {isMine ? (
                  <p className="text-sm text-content-muted">{t("choosing.own")}</p>
                ) : chosen ? (
                  <p role="status" className="flex flex-wrap items-baseline gap-x-3 text-sm">
                    <span className="font-medium text-primary">{t(several ? "choosing.chosen" : "choosing.chosenRight")}</span>
                    {mayVote && (
                      <button type="button" onClick={() => withdraw(details, own)} className="text-content-muted underline-offset-2 hover:text-content hover:underline">
                        {t("choosing.withdraw")}
                      </button>
                    )}
                  </p>
                ) : (
                  mayVote && (
                    <>
                      <button type="button" onClick={() => prefer(v.text)} className={`rounded-lg px-3 py-2 text-sm font-medium ${several ? "border bg-surface text-content hover:border-primary" : "bg-primary text-primary-fg hover:bg-primary-hover"}`}>
                        {t(several ? "choosing.prefer" : "choosing.right")}
                      </button>
                      <p className={`mt-1.5 text-xs text-content-muted ${several ? "sm:min-h-[2rem]" : ""}`}>{effect(v)}</p>
                    </>
                  )
                )}
                {isOwner && several && (
                  <button type="button" disabled={busy} onClick={() => void settle(v.text)} className="mt-2 block text-left text-xs text-content-muted underline underline-offset-2 hover:text-content disabled:opacity-50">
                    {t("choosing.settle")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {!mayVote && <p className="mt-2 text-sm text-content-muted">{t("translating.refused.closed")}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </div>
  );
}

function Marked({ pieces }: { pieces: Piece[] }) {
  return (
    <>
      {pieces.map((p, i) =>
        p.own ? (
          <mark key={i} className="rounded bg-primary/15 px-0.5 text-content underline decoration-primary decoration-2 underline-offset-4">
            {p.text}
          </mark>
        ) : (
          p.text
        ),
      )}
    </>
  );
}
