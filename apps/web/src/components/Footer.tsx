import { useTranslation } from "react-i18next";
import { DICTIONARY_BASE, navigateTo } from "../lib/routes";

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-content-subtle sm:px-6">
        <span>{t("common.poweredBy")}</span>
        {/* The dictionary, out of the main navigation (ADR-0022): kept, reachable from here. */}
        <a
          href={DICTIONARY_BASE}
          title={t("nav.dictionaryNote")}
          onClick={(e) => {
            e.preventDefault();
            navigateTo(DICTIONARY_BASE);
          }}
          className="hover:text-primary hover:underline"
        >
          {t("nav.dictionary")}
        </a>
      </div>
    </footer>
  );
}
