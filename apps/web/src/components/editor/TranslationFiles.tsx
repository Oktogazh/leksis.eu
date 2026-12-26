import { useState, type ChangeEvent } from "react";
import { useTranslation } from "react-i18next";
import { IMPORT_MAX_BYTES, type ImportTranslationsResponse, type OwnCorpus } from "@leksis/types";
import { useSession } from "../../auth/SessionProvider";
import { importTranslations } from "../../lib/corpus-client";
import { errorText } from "../../lib/data-texts";
import { useLanguageName } from "../../lib/language-names";
import { docsPath } from "../../lib/routes";
import { Link } from "../Link";
import { CARD, Field, FIELD, PRIMARY } from "./parts";

/** Translations of a whole corpus, one file for each language (ADR-0046): checked as soon as they are chosen, written after a yes. */
export function TranslationFiles({ corpus, onWritten }: { corpus: OwnCorpus; onWritten: () => Promise<void> }) {
  const { t, i18n } = useTranslation();
  const name = useLanguageName();
  const { agent } = useSession();
  const [files, setFiles] = useState<Record<string, string> | null>(null);
  const [found, setFound] = useState<ImportTranslationsResponse | null>(null);
  const [busy, setBusy] = useState<"checking" | "adding" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const send = async (these: Record<string, string>, check: boolean) => {
    if (!agent) return;
    setBusy(check ? "checking" : "adding");
    setError(null);
    try {
      const res = await importTranslations(agent, corpus.key, these, check);
      setFound(res);
      if (res.written) await onWritten();
    } catch (err) {
      setError(t("addPlugin.failed", { message: errorText(err) }));
    }
    setBusy(null);
  };
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const field = e.target;
    const chosen = [...(field.files ?? [])];
    if (!chosen.length) return;
    setFiles(null);
    setFound(null);
    setError(null);
    if (chosen.reduce((n, f) => n + f.size, 0) > IMPORT_MAX_BYTES * 0.9) setError(t("addPlugin.tooLarge"));
    else {
      const read = await Promise.all(chosen.map(async (f) => [f.name, await f.text()] as const)).then(Object.fromEntries<string>, () => null);
      if (!read) setError(t("addPlugin.unreadable"));
      else {
        setFiles(read);
        await send(read, true);
      }
    }
    // The same file, corrected, can be chosen again.
    field.value = "";
  };

  const n = (count: number) => ({ count, n: count.toLocaleString(i18n.language) });
  return (
    <div className={`${CARD} mt-3 space-y-3`}>
      <p className="text-sm text-content-muted">
        {t("translationFiles.intro")} <Link href={`${docsPath("corpus-format")}#translations-from-files`} className="text-primary hover:underline">{t("addPlugin.format")}</Link>
      </p>
      <Field label={t("translationFiles.files")} note={t("translationFiles.note")}>
        {(id, noteId) => <input id={id} aria-describedby={noteId} type="file" multiple accept=".jsonl" disabled={busy !== null} onChange={(e) => void choose(e)} className={FIELD} />}
      </Field>
      <p role="status" className="text-sm text-content-muted">{busy ? t(`addPlugin.${busy}`) : found?.written ? t("translationFiles.done") : ""}</p>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {found && (
        <>
          {found.errors.length > 0 ? (
            <div role="alert">
              <p className="text-content">{t("addPlugin.problems")}</p>
              <ul lang="en" className="mt-1 list-disc space-y-1 ps-5 text-sm text-danger">{found.errors.map((e) => <li key={e} className="break-words">{e}</li>)}</ul>
            </div>
          ) : (
            <ul className="space-y-2">
              {found.languages.map((l) => (
                <li key={l.language} className="text-sm text-content-muted">
                  <span className="block font-medium text-content">{name(l.language)}{l.new && ` · ${t("translationFiles.new")}`}</span>
                  {(["added", "changed", "same", "missing"] as const).filter((k) => l[k]).map((k) => t(`translationFiles.${k}`, n(l[k]))).join(", ")}
                  {l.contributed > 0 && <span className="block">{t("translationFiles.contributed", n(l.contributed))}</span>}
                </li>
              ))}
            </ul>
          )}
          {files && !found.errors.length && !found.written && (
            <button type="button" disabled={busy !== null} onClick={() => void send(files, false)} className={PRIMARY}>{t("translationFiles.add")}</button>
          )}
        </>
      )}
    </div>
  );
}
