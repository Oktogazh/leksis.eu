import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { useHelp } from "../lib/help-languages";
import { KNOWN_LANGUAGES } from "../lib/language-list";
import { useLanguageName } from "../lib/language-names";
import { changeSettings, onTranslationsChange, settings } from "../lib/translations";
import { Dialog } from "./Dialog";
import { LanguageChooser } from "./LanguageChooser";
import { Segments } from "./Segments";

/** As many languages as the API reads for one sentence. */
const MOST = 10;

/** The panel over the home of Translate (drawing 10F). */
export function TranslateSettings({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog title={t("translating.settings")} onClose={onClose} side>
      <div className="mt-5">
        <TranslateChoices heading="text-base font-semibold" />
      </div>
    </Dialog>
  );
}

/** The same choices are on the page of the settings, under smaller headings. What is chosen holds at once, and is remembered. */
export function TranslateChoices({ heading: size = "text-sm font-medium" }: { heading?: string }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { difficulty, order } = useSyncExternalStore(onTranslationsChange, settings);
  const help = useHelp();
  const [adding, setAdding] = useState(false);
  const plus = useRef<HTMLButtonElement>(null);
  const stop = useCallback(() => {
    setAdding(false);
    plus.current?.focus({ preventScroll: true });
  }, []);
  const heading = `mb-2 text-content ${size}`;
  return (
    <div className="space-y-6">
      <div>
        <h3 className={heading}>{t("translating.difficulty")}</h3>
        <Segments label={t("translating.difficulty")} value={difficulty} onChange={(x) => changeSettings({ difficulty: x })} options={[{ value: "near", name: t("translating.near") }, { value: "any", name: t("translating.anyLevel") }]} />
      </div>
      <div>
        <h3 className={heading}>{t("translating.order")}</h3>
        <Segments label={t("translating.order")} value={order} onChange={(x) => changeSettings({ order: x })} options={[{ value: "mixed", name: t("translating.mixed") }, { value: "text", name: t("translating.asInText") }]} />
      </div>
      <div>
        <h3 className={heading}>{t("translating.help")}</h3>
        <ul className="flex flex-wrap items-center gap-2">
          {help.map((l) => (
            <li key={l} className="min-w-0 max-w-full">
              <button
                type="button"
                onClick={() => {
                  changeSettings({ help: help.filter((x) => x !== l) });
                  // This button is gone: the focus stays in the panel.
                  requestAnimationFrame(() => plus.current?.focus({ preventScroll: true }));
                }}
                aria-label={t("translating.removeLanguage", { language: name(l) })}
                className="flex max-w-full items-center gap-2 rounded-full border border-primary bg-primary/10 px-3.5 py-1.5 text-start text-sm text-content focus:outline-none focus:ring-2"
              >
                <bdi lang={l} className="min-w-0 break-words">{name(l)}</bdi>
                <span aria-hidden className="text-content-muted">×</span>
              </button>
            </li>
          ))}
          {help.length < MOST && (
            <li>
              <button ref={plus} type="button" onClick={() => (adding ? stop() : setAdding(true))} aria-expanded={adding} aria-label={t("translating.addLanguage")} title={t("translating.addLanguage")} className="inline-flex h-[2.375rem] w-[2.375rem] items-center justify-center rounded-full border bg-surface text-primary hover:border-primary focus:outline-none focus:ring-2">
                <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 ${adding ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
                  <path d="M8 2.5v11M2.5 8h11" />
                </svg>
              </button>
            </li>
          )}
        </ul>
        {adding && (
          <div className="mt-3">
            <LanguageChooser
              tags={[...KNOWN_LANGUAGES.keys()].filter((l) => !help.includes(l))}
              button={plus}
              onClose={stop}
              onSelect={(l) => {
                changeSettings({ help: [...help, l] });
                stop();
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
