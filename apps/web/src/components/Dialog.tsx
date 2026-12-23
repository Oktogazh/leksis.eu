import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { opener } from "../lib/focus-return";

/**
 * A window over the page, from the bottom of the screen on a phone. Escape, the × and a click beside it
 * close it, and the focus goes back to where one was.
 */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const heading = useId();

  useEffect(() => {
    const before = opener();
    box.current?.focus({ preventScroll: true });
    const { overflow } = document.body.style;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = overflow;
      before?.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      // Not the login prompt's, when it is open over this one.
      const over = document.activeElement?.closest('[role="dialog"]');
      if (e.key === "Escape" && !e.isComposing && (!over || over === box.current)) onClose();
    };
    // While going down: `keepInside` stops the keys typed in the dialog on their way up.
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  function keepInside(e: KeyboardEvent) {
    e.stopPropagation();
    if (e.key !== "Tab") return;
    const all = [...(box.current?.querySelectorAll<HTMLElement>("a[href], button:not(:disabled), textarea, summary") ?? [])].filter((x) => x.offsetParent !== null);
    const [first, last] = [all[0], all.at(-1)];
    const here = document.activeElement;
    if (e.shiftKey ? here === first || here === box.current : here === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  }

  // Outside the page: what opens it may be inside a form, and events still climb to it through React.
  return createPortal(
    <div onSubmit={(e) => e.stopPropagation()} className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby={heading} tabIndex={-1} onKeyDown={keepInside} className="max-h-[calc(100dvh-2rem)] w-full overflow-y-auto rounded-t-2xl border bg-surface p-4 shadow-lg outline-none sm:max-w-xl sm:rounded-2xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id={heading} className="text-lg font-semibold text-content">{title}</h2>
          <button type="button" onClick={onClose} aria-label={t("choosing.closeDialog")} className="-mr-1 -mt-1 rounded-lg px-2.5 py-1 text-xl leading-none text-content-muted hover:bg-surface-muted hover:text-content">
            <span aria-hidden>×</span>
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}
