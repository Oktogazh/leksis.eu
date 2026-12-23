// What the page needs to know of the device it is on.

/** The phone's system, for the way to change its keyboard. An iPad says it is a Mac, but Macs have no touch screen. */
export function phoneSystem(nav: Pick<Navigator, "userAgent" | "maxTouchPoints"> = navigator): "ios" | "android" | null {
  if (/Android/.test(nav.userAgent)) return "android";
  if (/iPhone|iPad|iPod/.test(nav.userAgent) || (/Macintosh/.test(nav.userAgent) && nav.maxTouchPoints > 1)) return "ios";
  return null;
}

/** A screen used mainly with a finger: a keyboard of its own opens on a field. */
export const touchScreen = (): boolean => phoneSystem() !== null || (window.matchMedia?.("(pointer: coarse)").matches ?? false);
