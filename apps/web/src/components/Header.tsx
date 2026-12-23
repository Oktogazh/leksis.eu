import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { InterfaceLanguageSelect } from "./InterfaceLanguage";
import { ThemeToggle } from "./ThemeToggle";
import { docsPath, learnPath, navigateTo, progressPath, storePath, type Section } from "../lib/routes";

/**
 * The header is the same for a reader and a contributor except for its last
 * control: the account menu once connected, the invitation to connect before
 * (ADR-0017). The theme switch sits on both sides of that line, because how the
 * page looks is a property of the browser rather than of an account.
 */
export function Header({ section }: { section: Section }) {
  const { t } = useTranslation();
  const { status } = useSession();
  const { requestLogin } = useLoginPrompt();

  return (
    <header className="border-b bg-surface">
      {/* On a phone the navigation takes its own row: one row for everything is wider than the screen. */}
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:flex-nowrap sm:px-6">
        <Brand className="text-base sm:text-lg" />
        {/* Main navigation (ADR-0022): Learn, progress, the store and the docs. The dictionary is reached from the footer. */}
        <nav aria-label={t("nav.label")} className="order-last -mx-2.5 flex w-[calc(100%+1.25rem)] flex-wrap items-center gap-1 text-sm sm:order-none sm:mx-0 sm:w-auto">
          {(
            [
              ["learn", learnPath(), section.kind === "learn"],
              ["progress", progressPath(), section.kind === "progress"],
              ["store", storePath(), ["store", "plugin", "lesson", "edit", "corpus", "translate"].includes(section.kind)],
              ["docs", docsPath(), section.kind === "docs"],
            ] as const
          ).map(([key, href, active]) => (
            <a
              key={key}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={(e) => {
                e.preventDefault();
                navigateTo(href);
              }}
              className={`rounded-lg px-2.5 py-1 ${active ? "bg-primary/10 font-medium text-primary" : "text-content-muted hover:text-content"}`}
            >
              {t(`nav.${key}`)}
            </a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <InterfaceLanguageSelect />
          <ThemeToggle />
          {status === "connected" ? (
            <AccountMenu />
          ) : (
            // Rendered only once the session is known: offering "Log in" while
            // a stored session is still restoring makes the header flicker
            // between the two states on every load.
            status === "disconnected" && (
              <button
                type="button"
                onClick={() => requestLogin()}
                className="rounded-lg border px-3 py-1.5 text-sm font-medium text-content hover:border-primary hover:text-primary focus:outline-none focus:ring-2"
              >
                {t("auth.logIn")}
              </button>
            )
          )}
        </div>
      </div>
    </header>
  );
}
