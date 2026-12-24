import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { fetchSentenceLanguages } from "../lib/corpus-client";
import { translatedName, useLanguageName } from "../lib/language-names";
import { fold, textDirection } from "../lib/language-search";
import type { KnownSentence } from "../lib/translate-next";

type Text = { language: string; text: string };

/** What a sentence says in other languages, one under the other. */
export function Quotes({ texts, id }: { texts: readonly Text[]; id?: string }) {
  const name = useLanguageName();
  if (!texts.length) return null;
  return (
    <dl id={id} className="space-y-3">
      {texts.map((x) => (
        <div key={x.language} className="border-s-4 ps-3">
          <dt className="break-words text-sm text-content-muted">
            <bdi lang={x.language}>{name(x.language)}</bdi>
          </dt>
          <dd lang={x.language} dir={textDirection(x.language)} className="break-words font-serif text-lg leading-snug text-content">{x.text}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The languages that help, then all those that have the sentence, read once asked for. */
export function SentenceInLanguages({ sentence, language, id }: { sentence: KnownSentence; language: string; id: string }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const more = sentence.languages - sentence.texts.length;
  if (open) return <Everywhere sentence={sentence} language={language} id={id} />;
  return (
    <div>
      <Quotes id={id} texts={sentence.texts} />
      {more > 0 && (
        <button type="button" onClick={() => setOpen(true)} className="mt-2 py-1.5 text-start text-primary hover:underline">
          {t("translating.moreLanguages", { count: more })}
        </button>
      )}
    </div>
  );
}

function Everywhere({ sentence, language, id }: { sentence: KnownSentence; language: string; id: string }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { corpus, address, texts } = sentence;
  const [all, setAll] = useState<Text[] | null>(null);
  const [failed, setFailed] = useState(0);
  const [again, setAgain] = useState(0);
  const [query, setQuery] = useState("");
  useEffect(() => {
    let stale = false;
    fetchSentenceLanguages(corpus, language, address).then(
      (r) => !stale && setAll(r.languages),
      () => !stale && setFailed((n) => n + 1),
    );
    const retry = () => setAgain((n) => n + 1);
    window.addEventListener("online", retry);
    return () => {
      stale = true;
      window.removeEventListener("online", retry);
    };
  }, [corpus, language, address, again]);
  const list = useMemo(() => {
    const first = texts.map((x) => x.language);
    return [...texts, ...(all ?? []).filter((x) => !first.includes(x.language)).sort((a, b) => name(a.language).localeCompare(name(b.language)))];
  }, [all, texts, name]);
  const q = fold(query);
  const shown = q ? list.filter((x) => x.language.startsWith(query.trim().toLowerCase()) || [name(x.language), translatedName(x.language, i18n.language) ?? ""].some((n) => fold(n).includes(q))) : list;
  return (
    <div className="space-y-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label={t("translating.findLanguage")}
        placeholder={t("translating.findLanguage")}
        className="block w-full min-w-0 rounded-xl border bg-surface px-3 py-2.5 text-base text-content outline-none placeholder:text-content-subtle focus:border-primary focus:ring-2"
      />
      <Quotes id={id} texts={shown} />
      {!all && <p className="text-sm text-content-muted">{t(failed ? "translating.noConnection" : "common.loading")}</p>}
      {all && !shown.length && <p className="text-sm text-content-muted">{t("translating.noSuchLanguage")}</p>}
    </div>
  );
}
