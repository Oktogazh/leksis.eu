import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { version } from "../../package.json";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { currentEntry, mainEntries, MENU_ROW, type MenuEntry } from "../lib/menu";
import { useExerciseLeft } from "../lib/play-return";
import { activityPath, DICTIONARY_BASE, docsPath, leaderboardsPath, learnPath, playPath, progressPath, settingsPath, storePath, teachPath, translateHomePath, userPath, type Section } from "../lib/routes";
import { useLearnShown } from "../lib/open-courses";
import { useAddedCourses } from "../lib/use-courses";
import { InterfaceLanguageRow } from "./InterfaceLanguage";
import { Link } from "./Link";
import { ThemeRow } from "./ThemeToggle";

/** Under the main screens, after a line. */
const OTHER = ["progress", "leaderboards", "activity", "store", "teach", "docs"] as const;

const HREF: Record<MenuEntry, string> = {
  learn: learnPath(),
  play: playPath(),
  translate: translateHomePath(),
  progress: progressPath(),
  leaderboards: leaderboardsPath(),
  activity: activityPath(),
  store: storePath(),
  teach: teachPath(),
  docs: docsPath(),
  dictionary: DICTIONARY_BASE,
  settings: settingsPath(),
};

/** What the menu holds, over the page or beside it. `onFollow`: something was chosen that leaves the menu. */
function MenuContents({ section, onFollow }: { section: Section; onFollow?: () => void }) {
  const { t } = useTranslation();
  const { status, reconnecting, did, handle, signOut } = useSession();
  const { requestLogin } = useLoginPrompt();
  const added = useAddedCourses();
  const learn = useLearnShown();
  const current = currentEntry(section, added, learn);
  const { exercise } = useExerciseLeft();

  const entry = (key: MenuEntry) => (
    <li key={key}>
      <Link
        href={(key === "play" && exercise?.path) || HREF[key]}
        current={key === current}
        onFollow={() => {
          onFollow?.();
          window.scrollTo(0, 0);
        }}
        className={`${MENU_ROW} ${key === current ? "bg-primary/10 font-medium text-primary" : "text-content hover:bg-surface-muted"}`}
      >
        {t(`nav.${key}`)}
      </Link>
    </li>
  );
  const row = `${MENU_ROW} text-content hover:bg-surface-muted`;

  return (
    <>
      <nav aria-label={t("nav.label")}>
        <ul>{mainEntries(learn).map(entry)}</ul>
        <ul className="mt-2 border-t pt-2">{OTHER.map(entry)}</ul>
        <ul className="mt-2 border-t pt-2">{entry("dictionary")}</ul>
      </nav>
      <InterfaceLanguageRow />
      <ThemeRow />
      <ul>{entry("settings")}</ul>
      {/* From `sm` up, the account is in the header. */}
      <div className="mt-2 border-t pt-2 sm:hidden">
        {status === "connected" && did !== null && (
          <>
            <Link href={userPath(did)} onFollow={onFollow} className={row}>
              <span className="min-w-0">
                <span className="block">{t("accountMenu.profile")}</span>
                {handle !== null && <span className="block truncate text-xs text-content-muted">@{handle}</span>}
              </span>
            </Link>
            <button
              type="button"
              onClick={() => {
                onFollow?.();
                void signOut();
              }}
              className={`${MENU_ROW} text-danger hover:bg-surface-muted`}
            >
              {t("auth.disconnect")}
            </button>
          </>
        )}
        {reconnecting && <p role="status" className="px-2.5 py-2 text-sm text-content-muted">{t("auth.reconnecting")}</p>}
        {status === "disconnected" && !reconnecting && (
          <button
            type="button"
            onClick={() => {
              onFollow?.();
              requestLogin();
            }}
            className={row}
          >
            {t("auth.logIn")}
          </button>
        )}
      </div>
      <p className="mt-2 border-t px-2.5 pt-2 text-xs text-content-muted">v{version}</p>
    </>
  );
}

/** On a wide screen the menu stays open beside the page. */
export function MenuColumn({ section }: { section: Section }) {
  return (
    <div className="hidden w-56 shrink-0 border-r bg-surface xl:block">
      <div className="sticky top-0 max-h-screen overflow-y-auto p-3">
        <MenuContents section={section} />
      </div>
    </div>
  );
}

/** Elsewhere, a button at the top left opens it over the page. */
export function MenuButton({ section }: { section: Section }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  // Safari's own dialog gives the focus back to nothing: a click did not give it to the button.
  const giveBack = () => {
    const here = document.activeElement;
    if (!here || here === document.body || here.closest("dialog")) button.current?.focus({ preventScroll: true });
  };
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={t("nav.openMenu")}
        className="-ml-2.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-content hover:bg-surface-muted focus:outline-none focus-visible:ring-2 xl:hidden"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
          <path d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>
      {open && <MenuDrawer section={section} giveBack={giveBack} onClosed={() => {
        setOpen(false);
        giveBack();
      }} />}
    </>
  );
}

/**
 * The browser's own modal dialog: Escape closes it, the page behind cannot be reached, and the focus
 * goes back to the button.
 */
function MenuDrawer({ section, giveBack, onClosed }: { section: Section; giveBack: () => void; onClosed: () => void }) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  // At once, not at the "close" event: "Log in" opens its window in between, and must find the focus on the button.
  const close = () => {
    dialog.current?.close();
    giveBack();
  };

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    // The page changed behind it ("back"), or the menu now has its place beside the page.
    const wide = window.matchMedia("(min-width: 1280px)");
    window.addEventListener("popstate", close);
    wide.addEventListener("change", close);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("popstate", close);
      wide.removeEventListener("change", close);
    };
  }, []);

  /** Tab goes round inside the menu, instead of on to the browser's own buttons. */
  function keepInside(e: KeyboardEvent) {
    if (e.key !== "Tab") return;
    const all = [...(dialog.current?.querySelectorAll<HTMLElement>("a[href], button, select:not(:disabled)") ?? [])].filter((x) => x.getClientRects().length > 0);
    const [first, last] = [all[0], all.at(-1)];
    if (document.activeElement !== (e.shiftKey ? first : last)) return;
    e.preventDefault();
    (e.shiftKey ? last : first)?.focus();
  }

  return (
    <dialog
      ref={dialog}
      aria-label={t("nav.menu")}
      onClose={onClosed}
      onKeyDown={keepInside}
      // The contents fill the dialog: what reaches it directly was beside it.
      onClick={(e) => e.target === e.currentTarget && close()}
      className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-surface p-0 text-content shadow-lg backdrop:bg-black/40"
    >
      <div className="min-h-full px-3.5 py-3">
        <div className="mb-2 flex items-center gap-1 border-b pb-2">
          <button type="button" onClick={close} aria-label={t("nav.closeMenu")} className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-content-muted hover:bg-surface-muted hover:text-content focus:outline-none focus-visible:ring-2">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.4">
              <path d="M5 5l14 14M19 5L5 19" />
            </svg>
          </button>
          <span className="font-semibold tracking-tight">{t("app.name")}</span>
        </div>
        <MenuContents section={section} onFollow={close} />
      </div>
    </dialog>
  );
}
