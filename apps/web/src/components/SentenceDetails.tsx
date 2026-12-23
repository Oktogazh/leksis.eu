import { useState } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_CORPUS, type SentenceRow } from "@leksis/types";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { ownText } from "../lib/translations";
import type { SentenceState } from "../lib/use-sentence";
import { SentenceChoice, useToChoose } from "./SentenceChoice";
import { SentenceComments } from "./SentenceComments";
import { SentenceDialog } from "./SentenceDialog";
import { OtherLanguages, SentenceHistory } from "./SentenceRecord";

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
 * What "More" opens under a sentence: the state of its text, the choice between its versions unless the
 * page already shows it (`choosing`), its neighbours, its other languages, its history, its comments.
 */
export function SentenceDetails({ corpus, language, row, sentence, choosing }: { corpus: string; language: string; row: SentenceRow; sentence: SentenceState; choosing: boolean }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const stateOf = useSentenceState();
  const { details, failed } = sentence;
  const toChoose = useToChoose(sentence);
  const [correcting, setCorrecting] = useState(false);

  const state = stateOf(row, corpus, language);
  const inCode = corpus === INTERFACE_CORPUS && row.source.language === details?.sourceLanguage;
  return (
    <section aria-label={t("translating.more")} className="mt-4 rounded-2xl border bg-surface p-5">
      <p className="text-sm text-content">
        <span className="text-content-muted">{t("translating.stateLabel")}</span> <span className={`font-medium ${state.tone}`}>{state.label}</span>
      </p>
      {row.label && <p className="mt-1 break-words text-xs text-content-subtle">{t(corpus === INTERFACE_CORPUS ? "translating.interfaceKey" : "translating.origin", { label: row.label })}</p>}
      {details && !inCode && (
        <button type="button" onClick={() => setCorrecting(true)} className="mt-2 text-sm text-primary hover:underline">
          {t("choosing.correctOriginal", { language: name(row.source.language) })}
        </button>
      )}
      {correcting && <SentenceDialog corpus={corpus} address={row.address} texts={[{ language: row.source.language, from: null, read: true }]} title={t("choosing.correctOriginal", { language: name(row.source.language) })} onClose={() => setCorrecting(false)} />}

      {!choosing && toChoose && (
        <div className="mt-4">
          <SentenceChoice sentence={sentence} />
        </div>
      )}

      <h2 className="mt-4 text-sm font-semibold text-content">{t("translating.neighbours")}</h2>
      {failed && !details && <p className="mt-2 text-sm text-content-muted">{t("translating.neighboursError")}</p>}
      {!failed && !details && <p className="mt-2 text-sm text-content-muted">{t("common.loading")}</p>}
      {details && (
        <>
          <ol className="mt-2 space-y-3">
            {[...details.neighbours, null]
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
          <OtherLanguages details={details} shown={[language, row.source.language]} />
          <SentenceHistory details={details} />
          <SentenceComments details={details} />
        </>
      )}
    </section>
  );
}
