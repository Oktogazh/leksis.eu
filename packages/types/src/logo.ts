// The logo: an L and the dash of what is still to find, on the shape of the masked word, two round corners and two nearly
// sharp ones, all of it puffed and lit from the top left. Its blue, or the main colour somebody chose. Drawn as PNG by the
// API (apps/api/src/icons): what follows is the shape and the colours, the light is there.

import { MAIN_HUES, SKY, turnHue } from "./colours.js";

const BLUES = ["#2f95ff", "#0859b8", "#8ccbff", "#053f8a", "#d3e7ff"] as const;
/** The top, the bottom, where the light falls, where it does not, and the shade of the letters. */
export const logoColours = (main: number = SKY.main): readonly string[] => (main === SKY.main ? BLUES : BLUES.map((hex) => turnHue(hex, main)));
/** Browsers and phones keep an icon for long: one more each time the drawing changes, here and in index.html, manifest.json and sw.js. */
export const LOGO_VERSION = 2;
/** The address of an icon, which changes with the drawing. */
export const logoAddress = (path: string): string => `${path}?v=${LOGO_VERSION}`;
/** In a square of 100: the radius of the round corners (top left, bottom right), then of the two others. */
export const LOGO_CORNERS = [36, 8] as const;
/** The L, then the dash: x, y, width, height. */
export const LOGO_LETTERS = [[20, 20, 14, 59], [34, 66, 14, 13], [57, 71, 24, 8]] as const;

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
  const png = (src: string, size: number) => ({ src: logoAddress(src), sizes: `${size}x${size}`, type: "image/png" });
  return {
    id: "/", name: "Leksis", short_name: "Leksis", start_url: "/", scope: "/", display: "standalone", background_color: "#fafafa", theme_color: "#ffffff",
    icons: [png(icons.small, 192), png(icons.large, 512), { ...png(icons.maskable, 512), purpose: "maskable" }],
  };
}
