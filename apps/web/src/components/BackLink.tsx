import { useTranslation } from "react-i18next";
import { Link } from "./Link";

/**
 * The way back, the same on every page that is not in the menu: first in `<main>`, at the top left, "← " and the name of the
 * page this one belongs to. No page draws its own (test/preview.test.ts).
 */
export function BackLink({ href, to, onFollow }: { href: string; to: string; onFollow?: () => void }) {
  const { t } = useTranslation();
  return (
    <p data-back className="mb-4 min-w-0 text-sm">
      <Link href={href} onFollow={onFollow} className="inline-block max-w-full break-words py-1 text-primary hover:underline">
        {t("nav.back", { page: to })}
      </Link>
    </p>
  );
}
