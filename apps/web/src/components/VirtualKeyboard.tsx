import { useTranslation } from "react-i18next";
import type { KeyboardLayout } from "../lib/virtual-keyboard";

/** On-screen keys for the play screen. Keys never take focus, so the input keeps its caret. */
export function VirtualKeyboard({
  layout,
  language,
  onKey,
  onBackspace,
  onEnter,
  onHide,
}: {
  layout: KeyboardLayout;
  language: string;
  onKey: (text: string) => void;
  onBackspace: () => void;
  onEnter: () => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const key = "h-10 min-w-0 flex-1 overflow-x-clip rounded-md bg-surface-muted text-lg text-content shadow-sm active:bg-primary active:text-primary-fg";
  const keep = (e: React.MouseEvent) => e.preventDefault();
  return (
    <div role="group" aria-label={t("learn.keyboard")} lang={language} className="select-none space-y-1.5 rounded-xl border bg-surface p-2">
      {layout.map((row, i) => (
        <div key={i} className="mx-auto flex max-w-xl gap-1">
          {row.map((k, j) => (
            <button key={j} type="button" tabIndex={-1} onMouseDown={keep} onClick={() => onKey(k)} className={key}>
              {k}
            </button>
          ))}
        </div>
      ))}
      <div className="mx-auto flex max-w-xl gap-1">
        <button type="button" tabIndex={-1} onMouseDown={keep} onClick={onHide} aria-label={t("learn.keyboardHide")} className={`${key} max-w-[4rem] text-sm`}>
          ⌨↓
        </button>
        <button type="button" tabIndex={-1} onMouseDown={keep} onClick={() => onKey(" ")} className={`${key} flex-[4] text-sm text-content-muted`}>
          {t("learn.space")}
        </button>
        <button type="button" tabIndex={-1} onMouseDown={keep} onClick={onBackspace} aria-label={t("learn.delete")} className={`${key} max-w-[4rem]`}>
          ⌫
        </button>
        <button type="button" tabIndex={-1} onMouseDown={keep} onClick={onEnter} aria-label={t("learn.check")} className={`${key} max-w-[5rem] !bg-primary !text-primary-fg`}>
          ↵
        </button>
      </div>
    </div>
  );
}
