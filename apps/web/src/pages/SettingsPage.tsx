import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { InterfaceLanguageRow } from "../components/InterfaceLanguage";
import { LanguageChooser } from "../components/LanguageChooser";
import { Link } from "../components/Link";
import { LookChoice, SettingsRow } from "../components/LookChoice";
import { Segments } from "../components/Segments";
import { TranslateChoices } from "../components/TranslateSettings";
import { KNOWN_LANGUAGES } from "../lib/language-list";
import { useLanguageName } from "../lib/language-names";
import { localState, onLocalChange, setPreference } from "../lib/learn-client";
import { usePageTitle } from "../lib/page-title";
import { userPath } from "../lib/routes";
import { useTheme } from "../theme/ThemeProvider";

/** What each person chooses, in one place (ADR-0051). It holds at once, and follows the account (ADR-0033). */
export function SettingsPage() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const { status, did } = useSession();
  const { requestLogin } = useLoginPrompt();
  usePageTitle(t("nav.settings"));
  return (
    <main id="main-content" className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-4 sm:px-6 sm:py-6">
      <h1 className="text-2xl font-semibold tracking-tight text-content">{t("nav.settings")}</h1>
      <Section title={t("settings.interface")}>
        <LookChoice />
        <SettingsRow name={t("themes.label")}>
          <Segments label={t("themes.label")} value={theme} onChange={setTheme} options={[{ value: "light", name: t("themes.light") }, { value: "dark", name: t("themes.dark") }]} />
        </SettingsRow>
        <SettingsRow name={t("settings.language")}>
          <div className="rounded-xl border bg-surface">
            <InterfaceLanguageRow named />
          </div>
        </SettingsRow>
      </Section>
      <Section title={t("settings.exercises")}>
        <Exercises />
      </Section>
      <Section title={t("settings.translation")}>
        <TranslateChoices />
      </Section>
      <Section title={t("settings.account")}>
        {status === "connected" && did !== null ? (
          <>
            <p className="text-sm text-content-muted">{t("settings.follow")}</p>
            <Link href={userPath(did)} className="inline-block rounded-lg border bg-surface px-4 py-2 text-sm font-medium text-content hover:border-primary focus:outline-none focus-visible:ring-2">
              {t("settings.yourPage")}
            </Link>
          </>
        ) : (
          <>
            <p className="text-sm text-content-muted">{t("settings.here")}</p>
            <button type="button" onClick={() => requestLogin()} className="rounded-lg border bg-surface px-4 py-2 text-sm font-medium text-content hover:border-primary focus:outline-none focus-visible:ring-2">
              {t("auth.logIn")}
            </button>
          </>
        )}
      </Section>
    </main>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-5 rounded-2xl border bg-surface p-4 sm:p-5">
      <h2 className="text-lg font-semibold text-content">{title}</h2>
      {children}
    </section>
  );
}

/** The language of the translations shown, and the keyboard on the screen: on a touch screen it is asked for language by language, in Play. */
function Exercises() {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { hint, keyboard } = useSyncExternalStore(onLocalChange, localState);
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Nothing chosen: the languages of `hintLanguages`, by themselves.
  const shown = hint === null ? t("settings.automatic") : hint ? name(hint) : t("learn.noHintLanguage");
  const choose = (language: string | null) => {
    setPreference({ hint: language });
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <SettingsRow name={t("learn.hintIn")}>
        <button ref={button} type="button" aria-label={`${t("learn.hintIn")}: ${shown}`} aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center rounded-xl border bg-surface px-3 py-2.5 text-start text-sm text-content hover:border-primary focus:outline-none focus:ring-2">
          {shown}
          <span aria-hidden className="ms-auto text-xs text-content-subtle">▾</span>
        </button>
      </SettingsRow>
      {open && (
        <LanguageChooser tags={[...(hint ? [hint] : []), ...[...KNOWN_LANGUAGES.keys()].filter((l) => l !== hint)]} button={button} onSelect={choose} onClose={() => setOpen(false)}>
          {([[null, t("settings.automatic")], ["", t("learn.noHintLanguage")]] as const).map(([value, text]) => (
            <button key={text} type="button" aria-pressed={hint === value} onClick={() => choose(value)} className="w-full rounded-lg border px-3 py-2 text-start text-sm text-content hover:border-primary hover:bg-surface-muted">
              {text}
            </button>
          ))}
        </LanguageChooser>
      )}
      {window.matchMedia("(pointer: fine)").matches && (
        <SettingsRow name={t("settings.keyboard")}>
          <Segments label={t("settings.keyboard")} value={keyboard ? "on" : "off"} onChange={(x) => setPreference({ keyboard: x === "on" })} options={[{ value: "on", name: t("settings.shown") }, { value: "off", name: t("settings.hidden") }]} />
        </SettingsRow>
      )}
    </>
  );
}
