import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LEKSIS_PROFILE_COLLECTION,
  type LanguageView,
  type LeksisProfileRecord,
} from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { readLocalPrefs } from "../lib/local-prefs";
import { InterfaceLanguageRadios } from "./InterfaceLanguage";
import { LanguageInterestPicker } from "./LanguageInterestPicker";

const DONE_KEY = "leksis.onboarded";
/** They answered here, maybe with no language at all: not asked again in this browser. */
export function wasOnboarded(): boolean {
  try {
    return localStorage.getItem(DONE_KEY) !== null;
  } catch {
    return true;
  }
}
function noteOnboarded(): void {
  try {
    localStorage.setItem(DONE_KEY, "1");
  } catch {
    // Never asked twice without storage: see above.
  }
}

interface OnboardingFlowProps {
  languages: LanguageView[];
  /** Bubbled up so HomePage's language list gains a newly-registered language. */
  onLanguageCreated: (created: LanguageView) => void;
}

/**
 * First-run onboarding, shown inside HomePage when a connected user has no
 * eu.leksis.profile record yet. Two steps — interface language, then languages
 * of interest — then writes the profile to the user's PDS via saveProfile.
 */
export function OnboardingFlow({ languages, onLanguageCreated }: OnboardingFlowProps) {
  const { t, i18n } = useTranslation();
  const { saveProfile } = useSession();

  const [step, setStep] = useState<1 | 2>(1);
  // Until one is picked here: the one on screen.
  const [picked, setInterfaceLanguage] = useState<string | null>(null);
  const interfaceLanguage = picked ?? i18n.language;
  // Seeded from what this browser collected while logged out: somebody who
  // picked their languages as a reader and then signed up should find them
  // already chosen, not be asked the same question twice (ADR-0017).
  const [selected, setSelected] = useState<string[]>(() => readLocalPrefs()?.languages ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finish = useMemo(
    () => async () => {
      const record: LeksisProfileRecord = {
        $type: LEKSIS_PROFILE_COLLECTION,
        interfaceLanguage,
        languages: selected,
        createdAt: new Date().toISOString(),
      };
      setSaving(true);
      setError(null);
      try {
        // Before: what follows the save looks at it.
        noteOnboarded();
        await saveProfile(record);
        // On success the profile is set in context; HomePage swaps onboarding
        // out for the search surface. No local navigation needed.
      } catch (err) {
        console.error("could not save profile:", err);
        setError(t("onboarding.error"));
        setSaving(false);
      }
    },
    [interfaceLanguage, selected, saveProfile, t],
  );

  return (
    <section className="mt-6 rounded-2xl border bg-surface p-5 shadow-sm sm:p-6">
      <p className="text-xs font-medium uppercase tracking-wide text-content-subtle">
        {t("onboarding.step", { current: step, total: 2 })}
      </p>
      <h1 className="mt-1 text-2xl font-semibold tracking-tight text-content">
        {t("onboarding.title")}
      </h1>
      <p className="mt-1 text-sm text-content-muted">{t("onboarding.intro")}</p>

      {step === 1 ? (
        <div className="mt-5">
          <h2 className="text-base font-medium text-content">{t("onboarding.interfaceTitle")}</h2>
          <p className="mt-1 text-sm text-content-subtle">{t("onboarding.interfaceHint")}</p>
          <InterfaceLanguageRadios name="onboarding-interface-language" value={interfaceLanguage} onChange={setInterfaceLanguage} />
        </div>
      ) : (
        <div className="mt-5">
          <h2 className="text-base font-medium text-content">{t("onboarding.languagesTitle")}</h2>
          <p className="mt-1 text-sm text-content-subtle">{t("onboarding.languagesHint")}</p>
          <p className="mt-2 mb-2 text-xs text-content-subtle">
            {t("onboarding.selectedCount", { count: selected.length })}
          </p>
          <LanguageInterestPicker
            languages={languages}
            selected={selected}
            onChange={setSelected}
            onLanguageCreated={onLanguageCreated}
            copyPrefix="onboarding"
          />
        </div>
      )}

      {error && <p className="mt-3 text-sm text-danger">{error}</p>}

      <div className="mt-6 flex justify-end gap-3">
        {step === 2 && (
          <button
            type="button"
            onClick={() => setStep(1)}
            disabled={saving}
            className="rounded-lg border px-4 py-2 text-sm text-content hover:bg-surface-muted disabled:opacity-50"
          >
            {t("onboarding.back")}
          </button>
        )}
        {step === 1 ? (
          <button
            type="button"
            onClick={() => setStep(2)}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover"
          >
            {t("onboarding.next")}
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void finish()}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? t("onboarding.saving") : t("onboarding.finish")}
          </button>
        )}
      </div>
    </section>
  );
}
