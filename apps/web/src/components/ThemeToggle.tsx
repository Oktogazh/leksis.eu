import { useTranslation } from "react-i18next";
import { useTheme } from "../theme/ThemeProvider";
import { MENU_ROW } from "../lib/menu";

/**
 * Light/dark switch, in the menu, reachable without an account: appearance is a property of this
 * browser, not of a contributor (ADR-0017). It names, and draws, the theme one would get.
 */
export function ThemeRow() {
  const { t } = useTranslation();
  const { theme, setTheme } = useTheme();
  const next = theme === "dark" ? "light" : "dark";

  return (
    <button type="button" onClick={() => setTheme(next)} className={`${MENU_ROW} text-content hover:bg-surface-muted`}>
      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[18px] shrink-0 text-content-muted" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {next === "dark" ? (
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
      {t(next === "dark" ? "themes.toDark" : "themes.toLight")}
    </button>
  );
}
