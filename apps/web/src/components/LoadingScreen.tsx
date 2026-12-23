import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { interfaceReady, subscribeInterface } from "../i18n";

export function LoadingScreen() {
  const { t } = useTranslation();
  const textsReady = useSyncExternalStore(subscribeInterface, interfaceReady);
  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas">
      <div className="flex flex-col items-center gap-3 text-content-muted">
        <span
          className="h-6 w-6 animate-spin rounded-full border-2 border-t-primary"
          aria-hidden
        />
        <span className={`text-sm ${textsReady ? "" : "invisible"}`}>{t("common.loading")}</span>
      </div>
    </div>
  );
}
