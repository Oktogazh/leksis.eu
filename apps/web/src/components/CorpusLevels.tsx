import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { isLevelRange, LEVEL_RANGE_MAX, type CorpusSummary, type LevelRange } from "@leksis/types";
import { useSession } from "../auth/SessionProvider";
import { setCorpusLevels } from "../lib/corpus-client";
import { errorText } from "../lib/data-texts";

/** The levels a corpus is for (ADR-0050). */
export function LevelsText({ corpus: { levels } }: { corpus: Pick<CorpusSummary, "levels"> }) {
  const { t, i18n } = useTranslation();
  const n = (x: number) => x.toLocaleString(i18n.language);
  return <>{levels ? t("corpusLevels.range", { from: n(levels.from), to: n(levels.to) }) : t("corpusLevels.everybody")}</>;
}

/** The difficulties its files give to its sentences. */
export function DifficultiesText({ corpus: { difficulties: d } }: { corpus: Pick<CorpusSummary, "difficulties"> }) {
  const { t, i18n } = useTranslation();
  if (!d) return <>–</>;
  const n = (x: number) => x.toLocaleString(i18n.language);
  if (!d.graded || d.lowest === null || d.highest === null) return <>{t("corpusLevels.noDifficulty")}</>;
  const range = t("corpusLevels.range", { from: n(d.lowest), to: n(d.highest) });
  return <>{d.graded === d.sentences ? range : t("corpusLevels.some", { range, graded: n(d.graded), sentences: n(d.sentences) })}</>;
}

/** Changing the levels of a corpus, for those who may edit it. */
export function EditLevels({ corpus, levels, onChanged }: { corpus: string; levels: LevelRange | null; onChanged: (levels: LevelRange | null) => void }) {
  const { t } = useTranslation();
  const { agent } = useSession();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const button = "rounded-lg border px-3 py-1.5 text-sm text-content hover:border-primary disabled:opacity-50";
  const start = () => {
    setFrom(levels ? String(levels.from) : "0");
    setTo(levels ? String(levels.to) : "500");
    setError("");
    setOpen(true);
  };
  async function save(next: LevelRange | null) {
    if (!agent) return;
    if (next && !isLevelRange(next)) return setError(t("corpusLevels.invalid", { max: LEVEL_RANGE_MAX }));
    setBusy(true);
    setError("");
    try {
      onChanged((await setCorpusLevels(agent, corpus, next)).levels);
      setOpen(false);
    } catch (err) {
      setError(t("choosing.settleError", { message: errorText(err) }));
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save({ from: from.trim() === "" ? NaN : Number(from), to: to.trim() === "" ? NaN : Number(to) });
  };
  if (!open) return <button type="button" onClick={start} className={`${button} mt-2`}>{t("corpusLevels.change")}</button>;
  const field = (label: string, value: string, set: (x: string) => void) => (
    <label className="text-xs text-content-muted">
      {label}
      <input type="number" inputMode="numeric" min={0} max={LEVEL_RANGE_MAX} step={1} value={value} onChange={(e) => set(e.target.value)} className="mt-1 block w-24 rounded-lg border bg-surface px-2 py-1.5 text-sm text-content outline-none focus:ring-2" />
    </label>
  );
  return (
    <form onSubmit={submit} noValidate className="mt-2 rounded-lg bg-surface-muted p-3">
      <div className="flex flex-wrap gap-3">
        {field(t("corpusLevels.from"), from, setFrom)}
        {field(t("corpusLevels.to"), to, setTo)}
      </div>
      <p className="mt-2 text-xs text-content-muted">{t("corpusLevels.note")}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-fg hover:bg-primary-hover disabled:opacity-50">{t("corpusLevels.save")}</button>
        {levels && <button type="button" disabled={busy} onClick={() => void save(null)} className={button}>{t("corpusLevels.remove")}</button>}
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className={button}>{t("editor.cancel")}</button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
    </form>
  );
}
