import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { navigateTo, translatePath } from "../lib/routes";
import { claimTranslations, dismiss, dismissVote, loginAsked, loginDropped, onTranslationsChange, send, translations, type Sent, type SentVote } from "../lib/translations";

const REFUSALS = ["closed", "placeholders", "unknown-sentence"] as const;

/**
 * What became of the texts that are not on the account yet, when something keeps them here. Nothing
 * shows while all goes well.
 */
export function TranslationsStatus() {
  const { t } = useTranslation();
  const { requestLogin } = useLoginPrompt();
  const { reconnecting } = useSession();
  const { waiting, unclaimed, problems, votes, obstacle, connected } = useSyncExternalStore(onTranslationsChange, translations);
  // Texts are counted; votes are only named.
  const [kept, unsigned] = [waiting.length + votes.waiting.length, unclaimed.length + votes.unclaimed.length];
  const loggedOut = kept > 0 && !reconnecting && (!connected || obstacle === "expired");

  const button = "shrink-0 rounded-lg border bg-surface px-3 py-1.5 text-sm font-medium text-content hover:border-primary";
  const box = "flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-warning/50 bg-warning/5 px-4 py-3 text-sm text-content";
  const login = () => {
    loginAsked();
    requestLogin(t("translating.loginReason"), loginDropped);
  };
  const count = (text: string, votes: readonly SentVote[]) => (votes.length ? `${text} ${t("translating.votesToo")}` : text);
  const why = (x: Sent | SentVote) => {
    const known = REFUSALS.find((r) => r === x.reason);
    return x.state === "failed" ? t("translating.failed", { message: x.reason ?? "" }) : known ? t(`translating.refused.${known}`) : t("translating.refused.other");
  };

  return (
    <div role="status" className="space-y-2 empty:hidden">
      {kept > 0 && !loggedOut && obstacle === "offline" && (
        <div className={box}>
          <p className="min-w-0 flex-1 basis-60">{waiting.length ? count(t("translating.offline", { count: waiting.length }), votes.waiting) : t("choosing.offline")}</p>
          <button type="button" onClick={() => void send()} className={button}>
            {t("translating.sendNow")}
          </button>
        </div>
      )}
      {loggedOut && (
        <div className={box}>
          <p className="min-w-0 flex-1 basis-60">{waiting.length ? count(t(connected ? "translating.expired" : "translating.loggedOut", { count: waiting.length }), votes.waiting) : t("choosing.loggedOut")}</p>
          <button type="button" onClick={login} className={button}>
            {t("auth.logIn")}
          </button>
        </div>
      )}
      {unsigned > 0 && (
        <div className={box}>
          <p className="min-w-0 flex-1 basis-60">{unclaimed.length ? count(t("translating.unclaimed", { count: unclaimed.length }), votes.unclaimed) : t("choosing.unclaimed")}</p>
          <button type="button" onClick={claimTranslations} className={button}>
            {t("translating.publish")}
          </button>
        </div>
      )}
      {votes.problems.map((x) => (
        <div key={x.id} className={box}>
          <div className="min-w-0 flex-1 basis-60">
            <p className="truncate font-medium">{t("choosing.yourChoice")} <span lang={x.record.language} dir="auto">{x.record.text}</span></p>
            <p className="text-content-muted">{x.reason === "unknown-version" ? t("choosing.refused.unknown-version") : x.state === "refused" && x.reason !== "closed" ? t("choosing.refused.other") : why(x)}</p>
          </div>
          <button type="button" onClick={() => dismissVote(x.id)} className="rounded-lg px-2 py-1.5 text-sm text-content-muted hover:text-content">
            {t("translating.discard")}
          </button>
        </div>
      ))}
      {problems.map((x) => (
        <div key={x.id} className={box}>
          <div className="min-w-0 flex-1 basis-60">
            <p lang={x.record.language} dir="auto" className="truncate font-medium">{x.record.text}</p>
            <p className="text-content-muted">{why(x)}</p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                dismiss(x.id, true);
                const { corpus, address } = x.record.renders;
                navigateTo(translatePath("write", x.record.language, corpus, { sentence: { corpus, address } }));
              }}
              className={button}
            >
              {t("translating.correct")}
            </button>
            <button type="button" onClick={() => dismiss(x.id, false)} className="rounded-lg px-2 py-1.5 text-sm text-content-muted hover:text-content">
              {t("translating.discard")}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
