// The notifications of Leksis, when the app is not open (ADR-0043). A message comes empty: the words are those the app left
// here, in the language of its pages. Nothing else is done here: the app is not kept for offline use.

const WORDS = "leksis-notices";
const ENGLISH = { title: "A lesson is waiting", body: "Open Leksis to take your next lesson.", path: "/learn" };

async function words() {
  try {
    const kept = await (await caches.open(WORDS)).match("/notice-words");
    return kept ? { ...ENGLISH, ...(await kept.json()) } : ENGLISH;
  } catch {
    return ENGLISH;
  }
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  event.waitUntil(
    words().then(({ title, body, path }) =>
      Promise.all([
        self.registration.showNotification(title, { body, tag: "lesson", icon: "/icons/icon-192.png?v=2", data: { path } }),
        self.navigator.setAppBadge?.(1).catch(() => undefined),
      ]),
    ),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.path ?? "/learn", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async ([open]) => {
      if (!open) return self.clients.openWindow(url);
      await open.focus();
      return open.navigate(url).catch(() => undefined);
    }),
  );
});
