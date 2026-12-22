import { useState } from "react";
import { useTranslation } from "react-i18next";
import { formatTimecode, type LessonMedia } from "@leksis/types";
import { testMedia, type MediaTest } from "../../lib/media-test";
import { Confirm, Field, FIELD, SECONDARY } from "./parts";

/** The link to a lesson's recording: used only once this browser has played it and read its length. */
export function RecordingField({ media, onChange }: { media: LessonMedia | undefined; onChange: (media: LessonMedia | undefined) => void }) {
  const { t } = useTranslation();
  const [typed, setTyped] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<MediaTest | null>(null);
  const url = typed ?? media?.url ?? "";

  const test = async () => {
    setTesting(true);
    setResult(null);
    const r = await testMedia(url.trim());
    setTesting(false);
    setResult(r);
    if ("media" in r) {
      setTyped(null);
      onChange(r.media);
    }
  };

  return (
    <div className="space-y-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void test();
        }}
      >
        <Field label={t("editor.recordingLink")} note={t("editor.recordingNote")}>
          {(id, noteId) => (
            <div className="flex flex-wrap items-center gap-2">
              <input
                id={id}
                type="url"
                inputMode="url"
                aria-describedby={noteId}
                value={url}
                placeholder="https://"
                spellCheck={false}
                onChange={(e) => {
                  setTyped(e.target.value);
                  setResult(null);
                }}
                className={`${FIELD} min-w-0 flex-1 basis-64 font-mono text-sm`}
              />
              <button type="submit" disabled={testing || !url.trim()} className={SECONDARY}>
                {t(testing ? "editor.testing" : "editor.test")}
              </button>
              {media && (
                <Confirm
                  label={t("editor.removeRecording")}
                  question={`${t("editor.removeRecording")}?`}
                  onConfirm={() => {
                    setTyped(null);
                    setResult(null);
                    onChange(undefined);
                  }}
                />
              )}
            </div>
          )}
        </Field>
      </form>
      <div role="status" className="text-sm">
        {result && "failure" in result && <p className="text-danger">{t(`editor.recordingFailure.${result.failure}`)}</p>}
        {result && "media" in result && (
          <p className={result.warning ? "text-warning" : "text-content"}>
            {result.warning ? t(`editor.recordingWarning.${result.warning}`) : `✓ ${t("editor.recordingOk", { duration: formatTimecode(result.media.duration) })}`}
          </p>
        )}
      </div>
    </div>
  );
}
