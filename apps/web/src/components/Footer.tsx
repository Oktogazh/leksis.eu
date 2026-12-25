import { useTranslation } from "react-i18next";
import { Link } from "./Link";
import { activityPath, DICTIONARY_BASE, docsPath, navigateTo } from "../lib/routes";

export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="border-t">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap justify-between gap-2 px-4 py-4 text-xs text-content-subtle sm:px-6">
        <span>{t("common.poweredBy")}</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
        <Link href={activityPath()} onFollow={() => window.scrollTo(0, 0)} className="hover:text-primary hover:underline">{t("nav.activity")}</Link>
        <Link href={docsPath("privacy")} onFollow={() => window.scrollTo(0, 0)} className="hover:text-primary hover:underline">{t("nav.privacy")}</Link>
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
        </span>
      </div>
    </footer>
  );
}
