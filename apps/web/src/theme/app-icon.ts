// The icon of the app in the colours chosen: the one of the browser's tab, and the one a phone takes when the app is put on
// its home screen. The blue one is what index.html names.

import { logoSvg, SKY } from "@leksis/types";
import { API_BASE } from "../lib/api";
import { colours, look, onLookChange } from "./look";

const LINKS = ['link[rel="icon"][type="image/svg+xml"]', 'link[rel="icon"][type="image/png"]', 'link[rel="apple-touch-icon"]', 'link[rel="manifest"]'] as const;
let blue: (string | null)[] | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let shown: number | null = null;

/** After a pause: a colour being looked for changes many times a second. */
function show(): void {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const main = look() === "daylight" && colours().main !== SKY.main ? colours().main : null;
    if (main === shown) return;
    const links = LINKS.map((x) => document.querySelector(x));
    blue ??= links.map((l) => l?.getAttribute("href") ?? null);
    const of = (file: string) => `${API_BASE}/icons/${main}/${file}`;
    const now = main === null ? blue : [`data:image/svg+xml,${encodeURIComponent(logoSvg(main))}`, of("192.png"), of("apple-180.png"), of("manifest.json")];
    links.forEach((l, i) => now[i] && l?.setAttribute("href", now[i]!));
    shown = main;
  }, 600);
}

export function startIcon(): void {
  show();
  onLookChange(show);
}
