// The logo: an L and the dash of what is still to find, on the shape of the masked word, two round corners and two nearly
// sharp ones. Its blue, or the main colour somebody chose. Drawn by the browser as SVG, and by the API as the PNG a
// phone's home screen needs (apps/api/src/icons).

import { MAIN_HUES, SKY, turnHue } from "./colours.js";

/** From top to bottom. */
export const logoColours = (main: number = SKY.main): readonly [string, string] => (main === SKY.main ? ["#2f95ff", "#0859b8"] : [turnHue("#2f95ff", main), turnHue("#0859b8", main)]);
/** In a square of 100: the radius of the round corners (top left, bottom right), then of the two others. */
export const LOGO_CORNERS = [36, 8] as const;
/** The L, then the dash: x, y, width, height. */
export const LOGO_LETTERS = [[20, 20, 14, 59], [34, 66, 14, 13], [57, 71, 24, 8]] as const;

export function logoSvg(main?: number): string {
  const [top, bottom] = logoColours(main);
  const letters = LOGO_LETTERS.map(([x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="${top}"/><stop offset="1" stop-color="${bottom}"/></linearGradient></defs><path fill="url(#g)" d="M36 0H92a8 8 0 0 1 8 8V64a36 36 0 0 1-36 36H8a8 8 0 0 1-8-8V36A36 36 0 0 1 36 0z"/><path fill="#fff" d="${letters}"/></svg>`;
}

/** The PNG files of a logo in somebody's colours: `/icons/<main>/<name>`. `ground`: on white, the logo that share of the width. */
export const LOGO_FILES: Readonly<Record<string, { size: number; ground?: number }>> = {
  "192.png": { size: 192 },
  "512.png": { size: 512 },
  // An Android phone may cut a circle in it.
  "maskable-512.png": { size: 512, ground: 0.56 },
  "apple-180.png": { size: 180, ground: 0.61 },
};
export const isMainHue = (n: number): boolean => Number.isInteger(n) && n >= MAIN_HUES[0] && n <= MAIN_HUES[1];

/** What a phone reads to install the app. `icons`: next to this file, or the ones of apps/web/public. */
export function appManifest(icons: { small: string; large: string; maskable: string }): object {
  const png = (src: string, size: number) => ({ src, sizes: `${size}x${size}`, type: "image/png" });
  return {
    id: "/", name: "Leksis", short_name: "Leksis", start_url: "/", scope: "/", display: "standalone", background_color: "#fafafa", theme_color: "#ffffff",
    icons: [png(icons.small, 192), png(icons.large, 512), { ...png(icons.maskable, 512), purpose: "maskable" }],
  };
}
