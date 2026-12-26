// Notifications on this device (ADR-0043): a number on the icon of the installed app, and a message once a day while a lesson
// waits. Accepted for each device, from Learn. `public/sw.js` shows the message; the server only wakes it up.

import { useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { fetchNoticeKey, localState, onLocalChange, removeDevice, saveDevice } from "./learn-client";
import { learnPath } from "./routes";

/** `install`: an iPhone or an iPad allows it only to an app of the home screen. `none`: this browser cannot. */
export type NoticeState = "unknown" | "none" | "install" | "off" | "on" | "refused";

let state: NoticeState = "unknown";
const listeners = new Set<() => void>();
const set = (s: NoticeState): void => {
  state = s;
  listeners.forEach((f) => f());
};
export const useNoticeState = (): NoticeState => useSyncExternalStore((f) => (listeners.add(f), () => void listeners.delete(f)), () => state);

/** What the browser has decides, never its name alone. An iPad says it is a Mac, with a screen one touches. */
export function possible(w: Pick<Window, "navigator"> & { PushManager?: unknown; Notification?: unknown }): "yes" | "install" | "none" {
  if ("serviceWorker" in w.navigator && w.PushManager && w.Notification) return "yes";
  const { userAgent, maxTouchPoints } = w.navigator;
  const apple = /iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
  return apple && (w.navigator as { standalone?: boolean }).standalone !== true ? "install" : "none";
}

const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const subscription = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager?.getSubscription()) ?? null;

export interface NoticeWords {
  title: string;
  body: string;
}
/** Kept where the message is shown from, which does not see the pages. */
async function keepWords(words: NoticeWords): Promise<void> {
  const cache = await caches.open("leksis-notices");
  await cache.put("/notice-words", new Response(JSON.stringify({ ...words, path: learnPath() }), { headers: { "content-type": "application/json" } }));
}

const save = (s: PushSubscription) => saveDevice({ endpoint: s.endpoint, timeZone: timeZone() });

/** Leksis was opened by its account, or its language changed: a device that accepted says that it is still there. Never throws. */
export async function keepDevice(words: NoticeWords): Promise<void> {
  try {
    const can = possible(window);
    if (can !== "yes") return set(can);
    if (Notification.permission === "denied") return set("refused");
    const kept = Notification.permission === "granted" ? await subscription() : null;
    if (!kept) return set("off");
    set("on");
    await keepWords(words);
    await save(kept);
  } catch (err) {
    console.warn("notifications: this device was not confirmed", err);
    if (state === "unknown") set("off");
  }
}

/** At each opening, once this browser's session is known to be the account's, and in the language of the pages. */
export function useKeepDevice(did: string | null): void {
  const { t, i18n } = useTranslation();
  const linked = useSyncExternalStore(onLocalChange, () => localState().me?.did ?? null);
  const theirs = did !== null && linked === did;
  useEffect(() => {
    if (theirs) void keepDevice({ title: t("notices.lesson.title"), body: t("notices.lesson.body") });
  }, [theirs, t, i18n.language]);
}

/** Asked by a press on a button, as browsers want. Throws when it could not be done. */
export async function turnOn(words: NoticeWords): Promise<void> {
  // First: a phone shows its question only right after the press.
  const said = await Notification.requestPermission();
  if (said !== "granted") return set(said === "denied" ? "refused" : "off");
  await navigator.serviceWorker.register("/sw.js");
  const { pushManager } = await navigator.serviceWorker.ready;
  await keepWords(words);
  const { key } = await fetchNoticeKey();
  await save(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
  set("on");
}

export async function turnOff(): Promise<void> {
  const kept = await subscription();
  if (kept) {
    // The browser's own address is what counts: without it, a message goes nowhere.
    await kept.unsubscribe();
    await removeDevice(kept.endpoint).catch(() => undefined);
  }
  set("off");
}

/** Logged out: the lessons are no longer those of whoever uses this device. Never throws. */
export async function leaveDevice(): Promise<void> {
  showOnIcon(false);
  try {
    if ("serviceWorker" in navigator) await (await subscription())?.unsubscribe();
  } catch (err) {
    console.warn("notifications: not turned off", err);
  }
  set("unknown");
}

/** The number on the icon of the installed app: 1 while something waits. Browsers without it, or without the permission, do nothing. */
export function showOnIcon(waits: boolean): void {
  if (typeof navigator === "undefined" || !("setAppBadge" in navigator)) return;
  void (waits ? navigator.setAppBadge(1) : navigator.clearAppBadge()).catch(() => undefined);
}
