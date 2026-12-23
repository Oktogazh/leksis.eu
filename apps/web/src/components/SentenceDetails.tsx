import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, type SentenceResponse, type SentenceRow } from "@leksis/types";
import { fetchSentence } from "../lib/corpus-client";
import { textDirection } from "../lib/language-search";
import { ownText } from "../lib/translations";

/** The state of a sentence's text, in words. */
export function useSentenceState(): (row: Pick<SentenceRow, "address" | "state" | "outdated" | "disputed">, corpus: string, language: string) => { label: string; tone: string } {
  const { t } = useTranslation();
  return (row, corpus, language) => {
    const own = ownText(corpus, language, row.address);
    if (own?.version === "waiting") return { label: t("translating.state.proposed"), tone: "text-content-muted" };
    if (own) return { label: t("translating.state.yours"), tone: "text-primary" };
    if (row.outdated) return { label: t("translating.state.outdated"), tone: "text-warning" };
    if (row.disputed) return { label: t("translating.state.disputed"), tone: "text-warning" };
    if (row.state === "to-verify") return { label: t("translating.state.to-verify"), tone: "text-warning" };
    if (row.state === "translated") return { label: t("translating.state.translated"), tone: "text-content-muted" };
    return { label: t("translating.state.to-translate"), tone: "text-content-subtle" };
  };
}

/**
 * What "More" opens under a sentence: its neighbours and the state of its text. The competing versions
 * and their votes, the history and the other languages belong here too (plan §5.3): `versions`,
 * `history` and `others` come in the same answer.
 */
export function SentenceDetails({ corpus, language, row, from }: { corpus: string; language: string; row: SentenceRow; from: string }) {
  const { t } = useTranslation();
  const stateOf = useSentenceState();
  const [details, setDetails] = useState<SentenceResponse | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let stale = false;
    setFailed(false);
    fetchSentence(corpus, language, row.address, from).then(
      (d) => !stale && setDetails(d),
      () => !stale && setFailed(true),
    );
    return () => {
      stale = true;
    };
  }, [corpus, language, row.address, from]);

  const current = details?.address === row.address ? details : null;
  const state = stateOf(row, corpus, language);
  return (
    <section aria-label={t("translating.more")} className="mt-4 rounded-2xl border bg-surface p-5">
      <p className="text-sm text-content">
        <span className="text-content-muted">{t("translating.stateLabel")}</span> <span className={`font-medium ${state.tone}`}>{state.label}</span>
      </p>
      {row.label && <p className="mt-1 break-words text-xs text-content-subtle">{t(corpus === INTERFACE_CORPUS ? "translating.interfaceKey" : "translating.origin", { label: row.label })}</p>}

      <h2 className="mt-4 text-sm font-semibold text-content">{t("translating.neighbours")}</h2>
      {failed && <p className="mt-2 text-sm text-content-muted">{t("translating.neighboursError")}</p>}
      {!failed && !current && <p className="mt-2 text-sm text-content-muted">{t("common.loading")}</p>}
      {current && (
        <ol className="mt-2 space-y-3">
          {[...current.neighbours, null]
            .sort((a, b) => (a?.address ?? row.address) - (b?.address ?? row.address))
            .map((n) => {
              if (!n) return <li key="here" className="border-l-2 border-primary pl-3 text-sm font-medium text-content" lang={row.source.language} dir={textDirection(row.source.language)}>{row.source.text}</li>;
              const text = ownText(corpus, language, n.address)?.text ?? n.text;
              return (
                <li key={n.address} className="border-l-2 pl-3 text-sm">
                  <p lang={n.source.language} dir={textDirection(n.source.language)} className="text-content-muted">{n.source.text}</p>
                  {text && <p lang={language} dir={textDirection(language)} className="mt-0.5 text-content">{text}</p>}
                </li>
              );
            })}
        </ol>
      )}
    </section>
  );
}
