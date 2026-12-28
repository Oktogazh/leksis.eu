// The look of the app and the colours of Daylight, as chosen here or on the account (lib/account-settings.ts). The look is
// `data-look` on <html>; another mix than Sky is a set of variables on it, over those of daylight.css.

import { allowedColours, SKY, type LookColours } from "@leksis/types";
import { BOTH, LIGHT, MAIN, mixed, sameColours } from "./colours";

export const LOOKS = ["daylight", "classic"] as const;
export type Look = (typeof LOOKS)[number];
const LOOK_KEY = "leksis.look";
const COLOURS_KEY = "leksis.colours";

const read = (key: string): string | null => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const keep = (key: string, value: string): void => {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Known as long as the page is open.
  }
};
const isLook = (x: unknown): x is Look => LOOKS.includes(x as Look);
function readColours(): LookColours | null {
  try {
    const { main, light } = JSON.parse(read(COLOURS_KEY) ?? "{}") as Partial<LookColours>;
    return Number.isInteger(main) && Number.isInteger(light) ? allowedColours({ main: main!, light: light! }) : null;
  } catch {
    return null;
  }
}

/** Null as long as nothing was chosen. */
let chosen: { look: Look | null; colours: LookColours | null } = { look: ((l) => (isLook(l) ? l : null))(read(LOOK_KEY)), colours: readColours() };
export const chosenLook = (): Look | null => chosen.look;
export const chosenColours = (): LookColours | null => chosen.colours;
export const look = (): Look => chosen.look ?? "daylight";
export const colours = (): LookColours => chosen.colours ?? SKY;

const listeners = new Set<() => void>();
export function onLookChange(f: () => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

export function setLook(to: string): void {
  if (!isLook(to)) return;
  chosen = { ...chosen, look: to };
  keep(LOOK_KEY, to);
  paint();
  listeners.forEach((f) => f());
}
export function setColours(to: LookColours): void {
  chosen = { ...chosen, colours: allowedColours(to) };
  keep(COLOURS_KEY, JSON.stringify(chosen.colours));
  paint();
  listeners.forEach((f) => f());
}

/** Daylight in Sky, in the brightness of the page, whatever is painted over it now. */
function sky(): (name: string) => string {
  const probe = document.createElement("i");
  probe.dataset.look = "daylight";
  probe.hidden = true;
  document.documentElement.append(probe);
  const style = getComputedStyle(probe);
  const all = Object.fromEntries([...LIGHT, ...BOTH, ...MAIN].map((n) => [n, style.getPropertyValue(n)]));
  probe.remove();
  return (n) => all[n]!;
}
/** What a mix paints, for a small drawing of it; nothing for Sky. */
export const paintOf = (c: LookColours): Record<string, string> | undefined => (sameColours(c, SKY) ? undefined : mixed(sky(), c));

let painted: string[] = [];
let times = 0;
const watchers = new Set<() => void>();
/** For a drawing worked out from what is on the page: how many times it was painted. */
export const paints = (): number => times;
export function onPaint(f: () => void): () => void {
  watchers.add(f);
  return () => watchers.delete(f);
}
function paint(): void {
  if (typeof document === "undefined") return;
  const { style, dataset } = document.documentElement;
  dataset.look = look();
  for (const name of painted) style.removeProperty(name);
  const now = look() === "daylight" ? paintOf(colours()) : undefined;
  painted = Object.keys(now ?? {});
  for (const [name, value] of Object.entries(now ?? {})) style.setProperty(name, value);
  times++;
  watchers.forEach((f) => f());
}
/** Once the styles are there. The brightness changes what a mix is worked out from. */
export function startLook(): void {
  paint();
  new MutationObserver(paint).observe(document.documentElement, { attributeFilter: ["data-theme"] });
}
