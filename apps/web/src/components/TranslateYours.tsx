import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { WrittenResponse } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { fetchWritten } from "../lib/corpus-client";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { usePageTitle } from "../lib/page-title";
import { translatePath } from "../lib/routes";
import { onTranslationsChange, translations } from "../lib/translations";
import { Link } from "./Link";
import { TranslationsStatus } from "./TranslationsStatus";

/**
 * What one wrote in a language, the last first; each opens in Judge. A first version: the sentence each
 * renders and its score (drawing 9C) come with item 4 of the plan.
 */
export function TranslateYours({ language, corpus }: { language: string; corpus: string | null }) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const { did, status } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { outbox } = useSyncExternalStore(onTranslationsChange, translations);
  const [found, setFound] = useState<WrittenResponse | null>(null);
  const [failed, setFailed] = useState(false);
  usePageTitle(t("translating.yours"), name(language));

  const load = useCallback((before: number | null) => {
    if (!did) return;
    setFailed(false);
    fetchWritten(did, language, before).then(
      (r) => setFound((was) => (before === null || !was ? r : { texts: [...was.texts, ...r.texts], next: r.next })),
      () => setFailed(true),
    );
  }, [did, language]);
  useEffect(() => {
    setFound(null);
    load(null);
    const again = () => load(null);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [load]);

  const here = (c: string) => corpus === null || c === corpus;
  // Those refused are under the list, with their reason and what to do of them.
  const going = outbox.filter((x) => x.record.language === language && here(x.record.renders.corpus) && (x.did === null || x.did === did) && (x.state === "waiting" || x.state === "written")).reverse();
  const texts = [
    ...going.map((x) => ({ key: x.id, corpus: x.record.renders.corpus, address: x.record.renders.address, text: x.record.text, note: t(x.state === "waiting" ? "translating.waitingHere" : "translating.sent") })),
    ...(found?.texts ?? []).filter((x) => here(x.corpus) && !going.some((y) => x.uri.endsWith(`/${y.id}`))).map((x) => ({
      key: x.uri, corpus: x.corpus, address: x.address, text: x.text,
      note: x.version === null ? t("translating.refusedText") : t(x.shown === null && x.version.status === "current" ? "translating.theOneShown" : "translating.anotherShown"),
    })),
  ];
  const loading = did !== null && !found && !failed;
  return (
    <>
      <h1 className="sr-only">{t("translating.yours")}</h1>
      {status === "disconnected" && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4 text-sm text-content">
          <p className="min-w-0 flex-1 basis-52">{t("translating.logInForYours")}</p>
          <button type="button" onClick={() => requestLogin(t("translating.logInForYours"))} className="rounded-lg border px-3 py-1.5 font-medium hover:border-primary">{t("auth.logIn")}</button>
        </div>
      )}
      {texts.length > 0 && (
        <ul className="divide-y rounded-2xl border bg-surface">
          {texts.map((x) => (
            <li key={x.key}>
              <Link href={translatePath("judge", language, corpus, { sentence: { corpus: x.corpus, address: x.address } })} className="block px-4 py-3 hover:bg-surface-muted">
                <span lang={language} dir={textDirection(language)} className="block break-words font-serif text-lg leading-snug text-content">{x.text}</span>
                <span className="block text-sm text-content-muted">{x.note}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {loading && <p className="mt-3 text-content-muted">{t("common.loading")}</p>}
      {failed && <p role="alert" className="mt-3 text-sm text-content">{t("translating.noConnection")} <button type="button" onClick={() => load(null)} className="text-primary hover:underline">{t("learn.retry")}</button></p>}
      {!texts.length && !loading && !failed && status !== "disconnected" && <p className="rounded-2xl border bg-surface p-4 text-content-muted">{t("translating.noneYours")}</p>}
      {found?.next != null && (
        <button type="button" onClick={() => load(found.next)} className="mt-3 rounded-lg border bg-surface px-4 py-2 text-sm text-content hover:border-primary">{t("translating.showMore")}</button>
      )}
      <div className="mt-4"><TranslationsStatus /></div>
    </>
  );
}
