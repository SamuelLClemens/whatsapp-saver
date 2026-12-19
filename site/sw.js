// Offline shell. The page registers sw.js?v=<manifest version>; that version names the cache,
// so every release installs a fresh cache. A new worker waits until the person chooses to reload.
const PREFIX = "zimsaved-";
const OLD_PREFIX = "whatsapp-saver-";   // caches of earlier releases: deleted on activate so none is orphaned
// No ?v= means a bare registration: the worker refuses to install, so no cache is created under a made-up name.
const VERSION = new URL(self.location.href).searchParams.get("v") || "";
const CACHE = PREFIX + VERSION;
const SKIP = ["asset-manifest.json", "sw.js"];

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    if (!VERSION) throw new Error("no release version in the registration");
    const res = await fetch("asset-manifest.json", { cache: "no-store" });
    const manifest = await res.json();
    const urls = ["./", ...Object.keys(manifest.files).filter((p) => p !== "sw.js")];
    const cache = await caches.open(CACHE);
    await cache.addAll(urls.map((u) => new Request(u, { cache: "reload" })));
  })());
});

self.addEventListener("message", (event) => {
  if (event.data === "skip-waiting") self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  if (!VERSION) return;
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((n) => (n.startsWith(PREFIX) || n.startsWith(OLD_PREFIX)) && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!VERSION || req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (SKIP.some((name) => url.pathname.endsWith("/" + name))) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch (_err) {
      if (req.mode === "navigate") {
        const shell = await cache.match("./");
        if (shell) return shell;
      }
      return Response.error();   // offline and not cached: a plain network error, not an exception
    }
  })());
});
