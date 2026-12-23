import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSession } from "../auth/SessionProvider";
import { fetchActorProfile } from "../lib/actor-profile";
import { userPath } from "../lib/routes";
import { Link } from "./Link";

/** Who wrote a version: an account by its handle, or the corpus itself (`import`). */
export function SentenceAuthor({ author, link = false }: { author: string; link?: boolean }) {
  const { t } = useTranslation();
  const { did } = useSession();
  const [handle, setHandle] = useState<{ of: string; name: string | null } | null>(null);
  const someone = author.startsWith("did:") && author !== did;
  useEffect(() => {
    if (!someone) return;
    let stale = false;
    fetchActorProfile(author).then((p) => !stale && setHandle({ of: author, name: p.handle }), () => undefined);
    return () => {
      stale = true;
    };
  }, [author, someone]);
  if (author === did) return <>{t("choosing.you")}</>;
  if (!someone) return <>{t("choosing.corpus")}</>;
  const name = (handle?.of === author && handle.name) || t("choosing.someone");
  return link ? <Link href={userPath(author)} className="break-all text-primary hover:underline">{name}</Link> : <span className="break-all">{name}</span>;
}
