import type { ReactNode } from "react";
import { navigateTo } from "../lib/routes";

/** A link inside the app. A modified click opens the address elsewhere, as anywhere on the web. */
export function Link({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigateTo(href);
      }}
      className={className}
    >
      {children}
    </a>
  );
}
