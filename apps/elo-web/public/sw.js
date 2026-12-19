// Service worker minimal : l'application (HTML, JS, documentation) reste disponible hors ligne ; l'API n'est jamais mise en cache.
const CACHE = "elo-v1";
const FICHIERS = ["./", "index.html", "api.js", "plus.js", "glicko.js", "algorithme.html", "manifest.webmanifest"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== CACHE).map((x) => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.pathname.startsWith("/api/")) return;
  // réseau d'abord (pour recevoir les nouvelles versions), cache si hors ligne
  e.respondWith(fetch(e.request).then((r) => { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); return r; }).catch(() => caches.match(e.request)));
});
