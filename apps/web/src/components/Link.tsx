import type { ReactNode } from "react";
import { navigateTo } from "../lib/routes";

/** A link inside the app. A modified click opens the address elsewhere, as anywhere on the web. */
export function Link({ href, className, current, onFollow, children }: {
  href: string;
  className?: string;
  /** It leads to where one already is. */
  current?: boolean;
  /** Just before the page changes. */
  onFollow?: () => void;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onFollow?.();
        navigateTo(href);
      }}
      aria-current={current ? "page" : undefined}
      className={className}
    >
      {children}
    </a>
  );
}
