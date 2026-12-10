// Die frühere Version der App hatte einen Service Worker, der alte Dateien aus dem Cache auslieferte.
// Dieser Ersatz löscht alle Caches, meldet sich ab und lädt offene Fenster neu. Danach kommt alles direkt vom Server.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil((async () => {
  for (const k of await caches.keys()) await caches.delete(k);
  await self.registration.unregister();
  for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
})()));
