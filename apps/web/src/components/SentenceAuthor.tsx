import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { userPath } from "../lib/routes";
import { useHandle } from "../lib/use-handle";
import { Link } from "./Link";

/** Who wrote a version: an account by its handle, or the corpus itself (`import`). */
export function SentenceAuthor({ author, link = false }: { author: string; link?: boolean }) {
  const { t } = useTranslation();
  const { did } = useSession();
  const someone = author.startsWith("did:") && author !== did;
  const handle = useHandle(someone ? author : null);
  if (author === did) return <>{t("choosing.you")}</>;
  if (!someone) return <>{t("choosing.corpus")}</>;
  const name = handle || t("choosing.someone");
  return link ? <Link href={userPath(author)} className="break-all text-primary hover:underline">{name}</Link> : <span className="break-all">{name}</span>;
}
