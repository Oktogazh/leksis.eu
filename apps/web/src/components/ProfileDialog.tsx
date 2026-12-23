import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  LEKSIS_PROFILE_COLLECTION,
  type LanguageView,
  type LeksisProfileRecord,
} from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { languagePath, navigateTo } from "../lib/routes";
import { InterfaceLanguageRadios } from "./InterfaceLanguage";
import { LanguageInterestPicker } from "./LanguageInterestPicker";

interface ProfileDialogProps {
  languages: LanguageView[];
  onClose: () => void;
  /** Bubbled up so an open list gains a newly-registered language. */
  onLanguageCreated: (created: LanguageView) => void;
}

/**
 * Profile preferences, opened from the navbar handle. Edits the same two
 * settings as onboarding — interface language and languages of interest — and
 * writes a new version of the eu.leksis.profile record to the user's PDS.
 * `createdAt` is refreshed on each save (the record is always a full rewrite).
 */
export function ProfileDialog({ languages, onClose, onLanguageCreated }: ProfileDialogProps) {
  const { t, i18n } = useTranslation();
  const { profile, saveProfile } = useSession();

  // Until one is picked here: the one on screen.
  const [picked, setInterfaceLanguage] = useState<string | null>(null);
  const interfaceLanguage = picked ?? i18n.language;
  const [selected, setSelected] = useState<string[]>(() => profile?.languages ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSave() {
    const record: LeksisProfileRecord = {
      $type: LEKSIS_PROFILE_COLLECTION,
      interfaceLanguage,
      languages: selected,
      createdAt: new Date().toISOString(),
    };
    setSaving(true);
    setError(null);
    try {
      await saveProfile(record);
      onClose();
    } catch (err) {
      console.error("could not save profile:", err);
      setError(t("profile.error"));
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-title"
    >
      <div className="max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-t-xl border bg-surface p-4 shadow-lg sm:max-w-lg sm:rounded-xl sm:p-6">
        <h2 id="profile-title" className="text-lg font-semibold text-content">
          {t("profile.title")}
        </h2>
        <p className="mt-1 text-sm text-content-subtle">{t("profile.intro")}</p>

        <fieldset className="mt-4">
          <legend className="text-sm font-medium text-content">{t("profile.interfaceLabel")}</legend>
          <InterfaceLanguageRadios name="profile-interface-language" value={interfaceLanguage} onChange={setInterfaceLanguage} />
        </fieldset>

        <div className="mt-5">
          <p className="text-sm font-medium text-content">{t("profile.languagesLabel")}</p>
          <p className="mt-1 text-sm text-content-subtle">{t("profile.languagesHint")}</p>
          <div className="mt-2">
            <LanguageInterestPicker
              languages={languages}
              selected={selected}
              onChange={setSelected}
              onLanguageCreated={onLanguageCreated}
              copyPrefix="profile"
              onOpenDashboard={(tag) => {
                // Leave the dialog for the dashboard; unsaved preference edits
                // are dropped, matching Cancel — the primary action here is
                // reaching the language, not saving.
                onClose();
                navigateTo(languagePath(tag));
              }}
            />
          </div>
        </div>

        {error && <p className="mt-3 text-sm text-danger">{error}</p>}

        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border px-4 py-2 text-sm text-content hover:bg-surface-muted disabled:opacity-50"
          >
            {t("profile.cancel")}
          </button>
          <button
            type="button"
            onClick={() => void onSave()}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? t("profile.saving") : t("profile.save")}
          </button>
        </div>
      </div>
    </div>
  );
}
