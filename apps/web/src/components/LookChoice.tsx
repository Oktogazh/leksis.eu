import { useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MAIN_HUES, turnHue, type LookColours } from "@leksis/types";
import { EVERY_HUE, hues, MIXES, sameColours } from "../theme/colours";
import { colours, look, LOOKS, onLookChange, onPaint, paintOf, paints, setColours, setLook } from "../theme/look";

const HEADING = "mb-2 text-sm font-medium text-content";

const Tick = () => (
  <svg viewBox="0 0 16 16" className="h-4 w-4 shrink-0 text-primary" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 8.5l3.2 3.2L13 5" />
  </svg>
);

/** The looks, each with a small drawing of an exercise; then the colours, for the one that has a choice of them. */
export function LookChoice() {
  const { t } = useTranslation();
  const now = useSyncExternalStore(onLookChange, look);
  const mix = useSyncExternalStore(onLookChange, colours);
  // The drawings follow the brightness.
  useSyncExternalStore(onPaint, paints);
  return (
    <>
      <div>
        <h3 className={HEADING}>{t("look.label")}</h3>
        <div role="group" aria-label={t("look.label")} className="grid grid-cols-2 gap-3">
          {LOOKS.map((id) => (
            <button key={id} type="button" aria-pressed={id === now} onClick={() => setLook(id)} className="look-choice overflow-hidden rounded-xl border text-start focus:outline-none focus-visible:ring-2">
              <span data-look={id} className="mini" aria-hidden style={id === "daylight" ? (paintOf(mix) as CSSProperties) : undefined}>
                <span className="mini-pills"><i>Brezhoneg</i><b>Cymraeg</b></span>
                <span className="mini-card"><span className="mini-word">Dem<i /><i /></span></span>
              </span>
              <span className="flex items-center justify-between px-3 py-2 text-sm text-content">
                {t(`look.${id}`)}
                {id === now && <Tick />}
              </span>
            </button>
          ))}
        </div>
      </div>
      {now === "daylight" && <Colours now={mix} />}
    </>
  );
}

const MAIN_SAMPLE = "#1185fe";
const LIGHT_SAMPLE = "#a5d0ff";

function Colours({ now }: { now: LookColours }) {
  const { t } = useTranslation();
  const [making, setMaking] = useState(false);
  const own = making || !MIXES.some((m) => sameColours(m, now));
  const drawing = ({ main, light }: LookColours) => ({ background: `linear-gradient(100deg, ${turnHue(LIGHT_SAMPLE, light)}, ${turnHue(MAIN_SAMPLE, main)})` });
  return (
    <div className="space-y-4">
      <div>
        <h3 className={HEADING}>{t("look.colours")}</h3>
        <div role="group" aria-label={t("look.colours")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          {MIXES.map((m) => (
            <Mix key={m.name} name={t(`look.mixes.${m.name}`)} on={!own && sameColours(m, now)} drawing={drawing(m)} onClick={() => {
              setMaking(false);
              setColours({ main: m.main, light: m.light });
            }} />
          ))}
          <Mix name={t("look.mixes.own")} on={own} drawing={own ? drawing(now) : { background: hues(MAIN_SAMPLE, MAIN_HUES) }} onClick={() => setMaking(true)} />
        </div>
      </div>
      {own && (
        <>
          <Hue label={t("look.main")} value={now.main} sample={MAIN_SAMPLE} range={MAIN_HUES} onChange={(main) => setColours({ ...now, main })} />
          <Hue label={t("look.light")} value={now.light} sample={LIGHT_SAMPLE} range={EVERY_HUE} onChange={(light) => setColours({ ...now, light })} />
        </>
      )}
      <p className="text-sm text-content-muted">{t("look.icon")}</p>
    </div>
  );
}

function Mix({ name, on, drawing, onClick }: { name: string; on: boolean; drawing: CSSProperties; onClick: () => void }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick} className="mix-choice rounded-xl border p-1.5 text-start focus:outline-none focus-visible:ring-2">
      <span aria-hidden className="mix-chip" style={drawing} />
      <span className="flex min-h-[1.75rem] items-center justify-between gap-1 px-1 pt-1 text-sm text-content">
        <span className="min-w-0 break-words">{name}</span>
        {on && <Tick />}
      </span>
    </button>
  );
}

function Hue({ label, value, sample, range, onChange }: { label: string; value: number; sample: string; range: readonly [number, number]; onChange: (hue: number) => void }) {
  return (
    <SettingsRow name={label}>
      <input type="range" aria-label={label} min={range[0]} max={range[1]} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="mix-slider block" style={{ "--hues": hues(sample, range), "--here": turnHue(sample, value) } as CSSProperties} />
    </SettingsRow>
  );
}

/** A setting: its name, then the choice, side by side where there is room. */
export function SettingsRow({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-center sm:gap-4">
      <h3 className="text-sm font-medium text-content">{name}</h3>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
