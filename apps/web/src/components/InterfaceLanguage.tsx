import { useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { INTERFACE_LISTED_FROM, INTERFACE_SOURCE, type InterfaceLanguage } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { chooseInterfaceLanguage, knownInterfaceLanguages, subscribeInterface } from "../i18n";
import { useLanguageName } from "../lib/language-names";
import { MENU_ROW } from "../lib/menu";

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
 * The interface language, in the menu: one tap, logged in or not. The choice goes where this
 * person's settings are: their profile if they have one, this browser otherwise.
 */
export function InterfaceLanguageRow({ named = false }: { /** What it is, is written beside it. */ named?: boolean }) {
  const { t, i18n } = useTranslation();
  const { status, reconnecting, profile, saveProfile } = useSession();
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

  const current = offered.find((l) => l.tag === i18n.language)?.label ?? i18n.language;
  return (
    <>
      <div className={`${MENU_ROW} text-content focus-within:ring-2 hover:bg-surface-muted`}>
        <span aria-hidden="true">{named ? current : t("nav.interface", { language: current })}</span>
        <span aria-hidden="true" className="ml-auto text-xs text-content-subtle">▾</span>
        {/* The device's own list of choices, laid over the row. */}
        <select
          value={i18n.language}
          onChange={(e) => void choose(e.target.value)}
          // Until the profile is read, its language would replace the choice.
          disabled={reconnecting || (status === "connected" && profile === undefined)}
          aria-label={t("profile.interfaceLabel")}
          className="absolute inset-0 w-full cursor-pointer opacity-0"
        >
          {offered.map((l) => (
            <option key={l.tag} value={l.tag} lang={l.tag}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
      {error && <p role="alert" className="px-2.5 py-1 text-xs text-danger">{error}</p>}
    </>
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
