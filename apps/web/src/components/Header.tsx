import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { currentEntry } from "../lib/menu";
import { learnPath, playPath, type Section } from "../lib/routes";
import { useAddedCourses } from "../lib/use-courses";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { Link } from "./Link";
import { MenuButton } from "./Menu";

/**
 * The menu button, the way between Learn and Play, and the account. The rest is in the menu, with
 * the account too on a phone, where the header has no room for it.
 */
export function Header({ section }: { section: Section }) {
  const { t } = useTranslation();
  const { status } = useSession();
  const { requestLogin } = useLoginPrompt();

  return (
    <header className="border-b bg-surface">
      <div className="mx-auto flex min-h-[3.5rem] w-full max-w-5xl items-center gap-1 px-4 py-1.5 sm:px-6 xl:max-w-none">
        <MenuButton section={section} />
        <Brand className="text-base sm:text-lg" />
        <div className="ml-auto flex items-center gap-3">
          <LearnOrPlay section={section} />
          <div className="hidden sm:block">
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
      </div>
    </header>
  );
}

/** For people who have a plugin with lessons; the others have nothing to switch to. */
function LearnOrPlay({ section }: { section: Section }) {
  const { t } = useTranslation();
  const added = useAddedCourses();
  if (!added.length) return null;
  const current = currentEntry(section, added);
  return (
    <nav aria-label={t("nav.switch")} className="flex overflow-hidden rounded-xl border text-sm">
      {(
        [
          ["learn", learnPath()],
          ["play", playPath()],
        ] as const
      ).map(([key, href]) => (
        <Link
          key={key}
          href={href}
          current={key === current}
          className={`px-3.5 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset ${key === current ? "bg-primary/10 font-medium text-primary" : "text-content-muted hover:text-content"}`}
        >
          {t(`nav.${key}`)}
        </Link>
      ))}
    </nav>
  );
}
