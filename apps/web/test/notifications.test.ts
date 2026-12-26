// Notifications on a device (src/lib/notifications.ts, public/sw.js).
import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import en from "../src/i18n/locales/en.json";
import { possible } from "../src/lib/notifications";

test("which devices can: an iPhone only from its home screen", () => {
  const w = (userAgent: string, more: object = {}, push = false) => possible({ navigator: { userAgent, maxTouchPoints: 0, ...(push ? { serviceWorker: {} } : {}), ...more } as never, ...(push ? { PushManager: class {}, Notification: class {} } : {}) });
  assert.equal(w("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "install");
  assert.equal(w("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", { maxTouchPoints: 5 }), "install", "an iPad");
  assert.equal(w("Mozilla/5.0 (iPhone; CPU iPhone OS 15_0 like Mac OS X)", { standalone: true }), "none", "too old");
  assert.equal(w("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)", { standalone: true }, true), "yes");
  assert.equal(w("Mozilla/5.0 (Linux; Android 15)", {}, true), "yes");
  assert.equal(w("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), "none");
});

/** The script of the messages, run with stand-ins for what a browser gives it. */
function worker(kept: object | null, windows: { focus(): Promise<void>; navigate(url: string): Promise<void> }[] = []) {
  const on: Record<string, (e: object) => void> = {};
  const did: unknown[][] = [];
  const self = {
    location: { origin: "https://leksis.eu" },
    addEventListener: (type: string, f: (e: object) => void) => (on[type] = f),
    registration: { showNotification: async (title: string, options: { body: string; data: { path: string } }) => void did.push(["shown", title, options.body, options.data.path]) },
    navigator: { setAppBadge: async (n: number) => void did.push(["badge", n]) },
    clients: { matchAll: async () => windows, openWindow: async (url: string) => void did.push(["opened", url]) },
  };
  const caches = { open: async () => ({ match: async () => (kept ? new Response(JSON.stringify(kept)) : undefined) }) };
  vm.runInNewContext(readFileSync(new URL("../public/sw.js", import.meta.url), "utf-8"), { self, caches, URL, Promise });
  const fire = async (type: string, more: object = {}) => {
    let done: Promise<unknown> = Promise.resolve();
    on[type]!({ waitUntil: (p: Promise<unknown>) => (done = p), ...more });
    await done;
    return did.splice(0);
  };
  return fire;
}

test("an empty message shows the words kept on the device, and a number", async () => {
  assert.deepEqual(await worker({ title: "Une leçon vous attend", body: "Ouvrez", path: "/learn" })("push"), [["shown", "Une leçon vous attend", "Ouvrez", "/learn"], ["badge", 1]]);
  assert.deepEqual((await worker(null)("push"))[0], ["shown", en.notices.lesson.title, en.notices.lesson.body, "/learn"], "in English when nothing was kept, as the app says it");
});

test("pressing it opens Learn, in the window that is open if there is one", async () => {
  const notification = { close: () => undefined, data: { path: "/learn" } };
  assert.deepEqual(await worker(null)("notificationclick", { notification }), [["opened", "https://leksis.eu/learn"]]);
  const went: string[] = [];
  assert.deepEqual(await worker(null, [{ focus: async () => void went.push("focus"), navigate: async (url) => void went.push(url) }])("notificationclick", { notification }), []);
  assert.deepEqual(went, ["focus", "https://leksis.eu/learn"]);
});
