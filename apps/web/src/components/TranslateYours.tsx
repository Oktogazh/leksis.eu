import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { WrittenResponse } from "@leksis/types";
import { useLoginPrompt } from "../auth/LoginPrompt";
import { useSession } from "../auth/SessionProvider";
import { fetchWritten } from "../lib/corpus-client";
import { useHelpFor } from "../lib/help-languages";
import { useLanguageName } from "../lib/language-names";
import { textDirection } from "../lib/language-search";
import { usePageTitle } from "../lib/page-title";
import { translatePath } from "../lib/routes";
import { formatScore } from "../lib/scores";
import { knownSentence } from "../lib/translate-next";
import { leftToArrive, onTranslationsChange, translations, type Sent } from "../lib/translations";
import { Link } from "./Link";
import { TranslationsStatus } from "./TranslationsStatus";

/** What one wrote in a language, the last first (drawing 9C): the sentence, one's text, its score, and whether it is the one shown. Each opens in Judge. */
export function TranslateYours({ language, corpus }: { language: string; corpus: string | null }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { did, status, reconnecting } = useSession();
  const { requestLogin } = useLoginPrompt();
  const { outbox } = useSyncExternalStore(onTranslationsChange, translations);
  const [found, setFound] = useState<WrittenResponse | null>(null);
  const [failed, setFailed] = useState(false);
  const help = useHelpFor(language, null).join();
  usePageTitle(t("translating.yours"), name(language));

  /** One's texts on their way, the last first. Those refused are under the list, with their reason and what to do of them. */
  const going = outbox.filter((x) => x.record.language === language && (corpus === null || corpus === x.record.renders.corpus) && (x.did === null || x.did === did) && (x.state === "waiting" || x.state === "written")).reverse();
  /** Those that arrived stay until the list has been read with them. */
  const held = useRef<Sent[]>([]);
  held.current = [...going, ...held.current.filter((x) => !outbox.some((y) => y.id === x.id) && x.did === did)];

  const run = useRef(0);
  const load = useCallback((before: number | null) => {
    const mine = ++run.current;
    if (!did) return;
    setFailed(false);
    fetchWritten({ author: did, language, corpus, help: help ? help.split(",") : [], before }).then(
      (r) => mine === run.current && setFound((was) => (before === null || !was ? r : { texts: [...was.texts, ...r.texts], next: r.next })),
      () => mine === run.current && setFailed(true),
    );
  }, [did, language, corpus, help]);
  useEffect(() => setFound(null), [did]);
  // Read again once what one wrote or voted has arrived: the scores have changed.
  const left = useSyncExternalStore(onTranslationsChange, leftToArrive);
  useEffect(() => {
    load(null);
    const again = () => load(null);
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [load, left]);

  const read = found?.texts ?? [];
  const texts = [
    ...held.current.filter((x) => !read.some((y) => y.uri.endsWith(`/${x.id}`))).map((x) => {
      const { renders } = x.record;
      return {
        key: x.id, corpus: renders.corpus, address: renders.address, text: x.record.text, score: null,
        source: knownSentence(language, renders)?.texts[0] ?? (renders.language === language ? null : renders),
        note: t(x.state === "waiting" ? "translating.waitingHere" : "translating.sent"),
      };
    }),
    ...read.map((x) => ({
      key: x.uri, corpus: x.corpus, address: x.address, text: x.text, source: x.source, score: x.version?.score ?? null,
      note: t(x.version === null ? "translating.refusedText" : x.shown !== null ? "translating.anotherShown" : x.version.status === "current" ? "translating.theOneShown" : "translating.notShown"),
    })),
  ];
  const loading = did !== null && !found && !failed;
  return (
    <>
      <h1 className="sr-only">{t("translating.yours")}</h1>
      {reconnecting && <p role="status" className="mb-3 rounded-2xl border bg-surface p-4 text-sm text-content-muted">{t("auth.reconnecting")}</p>}
      {status === "disconnected" && !reconnecting && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-surface p-4 text-sm text-content">
          <p className="min-w-0 flex-1 basis-52">{t("translating.logInForYours")}</p>
          <button type="button" onClick={() => requestLogin(t("translating.logInForYours"))} className="rounded-lg border px-3 py-1.5 font-medium hover:border-primary">{t("auth.logIn")}</button>
        </div>
      )}
      {texts.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-surface">
          {texts.map((x) => (
            <li key={x.key}>
              <Link href={translatePath("judge", language, corpus, { sentence: { corpus: x.corpus, address: x.address } })} className="flex items-center gap-3 px-4 py-3 hover:bg-surface-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-inset">
                <span className="min-w-0 flex-1">
                  {x.source && <span lang={x.source.language} dir={textDirection(x.source.language)} className="block break-words text-sm text-content-muted">{x.source.text}</span>}
                  <span lang={language} dir={textDirection(language)} className="block break-words font-serif text-lg leading-snug text-content">{x.text}</span>
                  <span className="block text-sm text-content-muted">{x.note}</span>
                </span>
                {x.score !== null && (
                  <span className={`shrink-0 font-mono text-sm tabular-nums ${x.score > 0 ? "text-success" : x.score < 0 ? "text-danger" : "text-content-muted"}`}>
                    <span className="sr-only">{t("choosing.score")} </span>
                    <bdi dir="ltr">{formatScore(x.score, i18n.language)}</bdi>
                  </span>
                )}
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
