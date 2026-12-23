import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_LISTED_FROM, INTERFACE_SOURCE, type InterfaceLanguage } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { chooseInterfaceLanguage, knownInterfaceLanguages, subscribeInterface } from "../i18n";
import { useLanguageName } from "../lib/language-names";

/** The languages the corpus really has, named in themselves, with their completion when partial. */
function useOffered(): (InterfaceLanguage & { label: string })[] {
  const { i18n } = useTranslation();
  const name = useLanguageName();
  const known = useSyncExternalStore(subscribeInterface, knownInterfaceLanguages);
  const listed = known.filter((l) => l.completion >= INTERFACE_LISTED_FROM || l.tag === i18n.language);
  const all = listed.some((l) => l.tag === INTERFACE_SOURCE) ? listed : [{ tag: INTERFACE_SOURCE, completion: 100 }, ...listed];
  return all.map((l) => ({ ...l, label: l.completion < 100 ? `${name(l.tag)} (${l.completion}\u00a0%)` : name(l.tag) }));
}

/**
 * The interface language, in the header: one tap, logged in or not. The choice goes where this
 * person's settings are: their profile if they have one, this browser otherwise.
 */
export function InterfaceLanguageSelect() {
  const { t, i18n } = useTranslation();
  const { status, profile, saveProfile } = useSession();
  const offered = useOffered();
  const [error, setError] = useState<string | null>(null);

  async function choose(tag: string) {
    setError(null);
    if (!(await chooseInterfaceLanguage(tag))) return setError(t("interfaceLanguage.loadError"));
    if (!profile) return;
    try {
      await saveProfile({ ...profile, interfaceLanguage: tag, createdAt: new Date().toISOString() });
    } catch (err) {
      console.error("could not save the interface language:", err);
      setError(i18n.t("profile.error"));
    }
  }

  return (
    <div className="relative">
      <div className="relative flex h-9 items-center gap-1 rounded-lg border px-2 text-content-muted focus-within:ring-2 hover:bg-surface-muted hover:text-content">
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z" />
        </svg>
        <span aria-hidden="true" className="text-xs font-medium uppercase">{i18n.language}</span>
        {/* The device's own list of choices, laid over the button. */}
        <select
          value={i18n.language}
          onChange={(e) => void choose(e.target.value)}
          // Until the profile is read, its language would replace the choice.
          disabled={status === "connected" && profile === undefined}
          aria-label={t("profile.interfaceLabel")}
          title={t("profile.interfaceLabel")}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {offered.map((l) => (
            <option key={l.tag} value={l.tag} lang={l.tag}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert" className="absolute right-0 top-full z-40 mt-1 w-56 rounded-lg border bg-surface px-3 py-2 text-xs text-danger shadow-lg">
          {error}
        </p>
      )}
    </div>
  );
}

/** The same choice inside a form: the preferences, the first steps of an account. */
export function InterfaceLanguageRadios({ name, value, onChange }: { name: string; value: string; onChange: (tag: string) => void }) {
  const offered = useOffered();
  return (
    <ul className="mt-2 flex flex-col gap-1.5">
      {offered.map((l) => (
        <li key={l.tag}>
          <label
            className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2 text-sm ${
              value === l.tag ? "border-primary bg-primary/5 text-content" : "text-content hover:bg-surface-muted"
            }`}
          >
            <input type="radio" name={name} checked={value === l.tag} onChange={() => onChange(l.tag)} className="h-4 w-4 shrink-0 accent-primary" />
            <span lang={l.tag}>{l.label}</span>
          </label>
        </li>
      ))}
    </ul>
  );
}
