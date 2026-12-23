import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { COURSE_LIMITS, type EditorLessonSummary, type EditorSentencesResponse, type LessonPractice } from "@leksis/types";
import { dataText } from "../../lib/data-texts";
import { useLanguageName } from "../../lib/language-names";
import { Field, FIELD } from "./parts";

/** Which sentences of the plugin's corpora a lesson introduces. */
export function PracticePicker({
  sentences,
  error,
  practice,
  others,
  own,
  onChange,
}: {
  sentences: EditorSentencesResponse | null;
  error: string;
  practice: LessonPractice | undefined;
  /** The other lessons, to say where a sentence is already used. */
  others: readonly EditorLessonSummary[];
  /** Ids of the sentences written in this lesson: practised with it anyway. */
  own: ReadonlySet<string>;
  onChange: (practice: LessonPractice | undefined) => void;
}) {
  const { t } = useTranslation();
  const name = useLanguageName();
  const [shown, setShown] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [onlyChosen, setOnlyChosen] = useState(false);

  const corpora = (sentences?.corpora ?? []).filter((c) => c.sentences.length);
  const corpus = corpora.find((c) => c.key === (shown ?? practice?.corpus)) ?? corpora[0];
  const chosen = useMemo(() => new Set(practice && practice.corpus === corpus?.key ? practice.addresses : []), [practice, corpus?.key]);
  const usedIn = useMemo(() => {
    const m = new Map<number, string[]>();
    for (const l of others) if (l.practice?.corpus === corpus?.key) for (const a of l.practice?.addresses ?? []) m.set(a, [...(m.get(a) ?? []), l.id]);
    return m;
  }, [others, corpus?.key]);

  const toggle = (address: number) => {
    const next = new Set(chosen);
    if (!next.delete(address)) next.add(address);
    // One corpus per lesson: choosing in another one starts again there.
    onChange(next.size ? { corpus: corpus!.key, addresses: [...next].sort((a, b) => a - b) } : undefined);
  };

  const q = filter.trim().toLocaleLowerCase();
  const listed = (corpus?.sentences ?? []).filter((s) => (!s.id || !own.has(s.id) || chosen.has(s.address)) && (!onlyChosen || chosen.has(s.address)) && (!q || s.text.toLocaleLowerCase().includes(q) || String(s.address) === q));

  return (
    <section>
      <h2 className="text-xl font-semibold text-content">{t("editor.practice")}</h2>
      <p className="mt-1 text-sm text-content-muted">{t("editor.practiceNote")}</p>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{t("editor.practiceError", { message: error })}</p>}
      {!error && !sentences && <p className="mt-2 text-sm text-content-muted">{t("common.loading")}</p>}
      {sentences && practice && !sentences.corpora.some((c) => c.key === practice.corpus) && (
        <p className="mt-2 text-sm text-warning">{t("editor.practiceForeign", { corpus: practice.corpus })}</p>
      )}
      {sentences && !corpus && <p className="mt-2 text-sm text-content-muted">{t("editor.practiceNone", { language: name(sentences.language) })}</p>}
      {corpus && sentences && (
        <div className="mt-3 space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            {corpora.length > 1 && (
              <Field label={t("editor.practiceCorpus")}>
                {(id) => (
                  <select id={id} value={corpus.key} onChange={(e) => setShown(e.target.value)} className={FIELD}>
                    {corpora.map((c) => (
                      <option key={c.key} value={c.key}>
                        {dataText(c.title)}
                      </option>
                    ))}
                  </select>
                )}
              </Field>
            )}
            <Field label={t("editor.practiceFilter")}>
              {(id) => <input id={id} type="search" value={filter} onChange={(e) => setFilter(e.target.value)} className={FIELD} />}
            </Field>
            <label className="flex items-center gap-2 py-2 text-sm text-content">
              <input type="checkbox" checked={onlyChosen} onChange={(e) => setOnlyChosen(e.target.checked)} />
              {t("editor.practiceOnlyChosen")}
            </label>
            <p role="status" className="py-2 text-sm text-content-muted">
              {t("editor.practiceChosen", { count: chosen.size })}
            </p>
          </div>
          <ul className="max-h-96 divide-y overflow-y-auto rounded-2xl border bg-surface">
            {listed.map((s) => (
              <li key={s.address}>
                <label className="flex cursor-pointer items-baseline gap-3 px-3 py-2 hover:bg-surface-muted">
                  <input type="checkbox" checked={chosen.has(s.address)} disabled={!chosen.has(s.address) && chosen.size >= COURSE_LIMITS.addresses} onChange={() => toggle(s.address)} />
                  <span className="w-8 shrink-0 text-right font-mono text-xs text-content-muted">{s.address}</span>
                  <span lang={sentences.language} dir="auto" className="min-w-0 flex-1 text-content">
                    {s.text}
                  </span>
                  {usedIn.has(s.address) && <span className="shrink-0 text-xs text-content-muted">{t("editor.practiceUsed", { lessons: usedIn.get(s.address)!.join(", ") })}</span>}
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
