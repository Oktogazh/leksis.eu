import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { DEFAULT_THEME, THEME_STORAGE_KEY, THEMES, type ThemeId } from "./themes";

interface ThemeContextValue {
  theme: ThemeId;
  themes: typeof THEMES;
  setTheme: (id: ThemeId) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemeId(value: string | null): value is ThemeId {
  return value != null && THEMES.some((t) => t.id === value);
}

/**
 * The theme to open on: what this browser last chose, else what the operating
 * system asks for, else the default.
 *
 * The stored value wins over `prefers-color-scheme` because it was *stated* —
 * someone who switched to light on a dark system meant it, and re-imposing the
 * system preference on the next visit would make the control look broken.
 */
function readInitialTheme(): ThemeId {
  const stored = chosenTheme();
  if (stored) return stored;
  try {
    if (window.matchMedia("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
    // matchMedia is absent in some embedded webviews.
  }
  return DEFAULT_THEME;
}

let current: ThemeId | null = null;
const listeners = new Set<() => void>();
const theme = (): ThemeId => (current ??= readInitialTheme());
export function onThemeChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** What was chosen here, by hand or on the account; null as long as the system's preference holds. */
export function chosenTheme(): ThemeId | null {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeId(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function setTheme(id: string): void {
  if (!isThemeId(id)) return;
  current = id;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore persistence failures
  }
  listeners.forEach((f) => f());
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const shown = useSyncExternalStore(onThemeChange, theme);

  useEffect(() => {
    document.documentElement.dataset.theme = shown;
  }, [shown]);

  const value = useMemo<ThemeContextValue>(() => ({ theme: shown, themes: THEMES, setTheme }), [shown]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within <ThemeProvider>");
  return ctx;
}
