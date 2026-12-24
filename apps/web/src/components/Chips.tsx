import type { ReactNode, RefObject } from "react";

export const ROUND = "inline-flex h-[2.375rem] w-[2.375rem] shrink-0 items-center justify-center rounded-full border text-primary hover:border-primary focus:outline-none focus:ring-2";

/** One choice in a row of them: a language, most often. */
export function Chip({ here, onClick, children }: { here: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={here}
      onClick={onClick}
      className={`flex max-w-full items-baseline gap-2 rounded-full border px-3.5 py-1.5 text-start text-sm focus:outline-none focus:ring-2 ${here ? "border-primary bg-primary/10 font-medium text-content" : "bg-surface text-content-muted hover:border-primary hover:text-content"}`}
    >
      {children}
    </button>
  );
}

/** The round plus after them; it turns into a cross while what it opened is open. */
export function PlusChip({ label, open, onClick, button }: { label: string; open: boolean; onClick: () => void; button: RefObject<HTMLButtonElement> }) {
  return (
    <button ref={button} type="button" onClick={onClick} aria-label={label} title={label} aria-expanded={open} className={`${ROUND} ${open ? "border-primary bg-primary/10" : "bg-surface"}`}>
      <svg aria-hidden viewBox="0 0 16 16" className={`h-4 w-4 ${open ? "rotate-45" : ""}`} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round">
        <path d="M8 2.5v11M2.5 8h11" />
      </svg>
    </button>
  );
}
