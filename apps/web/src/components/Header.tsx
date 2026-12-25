import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { currentEntry } from "../lib/menu";
import { useNotices } from "../lib/notices";
import { useExerciseLeft } from "../lib/play-return";
import { learnPath, playPath, translateHomePath, type Section } from "../lib/routes";
import { useAddedCourses } from "../lib/use-courses";
import { AccountMenu } from "./AccountMenu";
import { Brand } from "./Brand";
import { Link } from "./Link";
import { MenuButton } from "./Menu";

/**
 * The menu button, the way between Learn, Play and Translate, and the account. The rest is in the menu,
 * with the account and the app's name too on a phone, where the header has no room for them.
 */
export function Header({ section }: { section: Section }) {
  const { t } = useTranslation();
  const { status, reconnecting } = useSession();
  const { requestLogin } = useLoginPrompt();

  return (
    <header className="border-b bg-surface">
      <div className="mx-auto flex min-h-[3.5rem] w-full max-w-5xl items-center gap-1 px-4 py-1.5 sm:px-6 xl:max-w-none">
        <MenuButton section={section} />
        <Brand className="hidden text-lg sm:block" />
        <div className="flex min-w-0 flex-1 items-center justify-center gap-3 sm:flex-none sm:ms-auto">
          <Switch section={section} />
          <div className="hidden sm:block">
            {status === "connected" ? (
              <AccountMenu />
            ) : reconnecting ? (
              <span role="status" className="text-sm text-content-muted">{t("auth.reconnecting")}</span>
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
        {/* As wide as the menu button, so that the switch is in the middle of a phone. */}
        <span aria-hidden className="w-8 shrink sm:hidden" />
      </div>
    </header>
  );
}

/** A red dot on the ones where something waits (lib/notices.ts). Learn is for people who have a plugin with lessons. Play leads back to the exercise one left to correct it. */
function Switch({ section }: { section: Section }) {
  const { t } = useTranslation();
  const added = useAddedCourses();
  const { exercise } = useExerciseLeft();
  const current = currentEntry(section, added);
  const notices = useNotices(t);
  const entries = [
    ...(added.length ? [["learn", learnPath()] as const] : []),
    ["play", exercise?.path ?? playPath()] as const,
    ["translate", translateHomePath()] as const,
  ];
  return (
    <nav aria-label={t("nav.switch")} className="flex min-w-0 rounded-full border p-0.5 text-sm">
      {entries.map(([key, href]) => (
        <span key={key} className="relative flex min-w-0">
          <Link
            href={href}
            current={key === current}
            className={`min-w-0 truncate rounded-full px-3 py-1.5 focus:outline-none focus-visible:ring-2 sm:px-4 ${key === current ? "bg-primary font-medium text-primary-fg" : "text-content-muted hover:text-content"}`}
          >
            {t(`nav.${key}`)}
            {notices[key] && <span className="sr-only">, {notices[key]}</span>}
          </Link>
          {/* On the corner of the chip, outside the link, which cuts what overflows. */}
          {notices[key] && <span aria-hidden className="pointer-events-none absolute end-0.5 top-0 h-2.5 w-2.5 rounded-full bg-danger ring-2 ring-surface" />}
        </span>
      ))}
    </nav>
  );
}
