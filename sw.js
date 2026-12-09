// Eetwijzer service worker — caches the app shell so it works fully offline on your iPad.
//
// Strategy: NETWORK-FIRST for your own app files (html/css/js/manifest), so
// that while you're online you always get the latest version and never get
// stuck on a stale cached copy. Falls back to the cache only when there's no
// network (that's what makes it work offline). Icons rarely change, so those
// are cache-first for speed.
//
// Bump CACHE_NAME whenever you want to force every installed copy to drop its
// old cache (e.g. if something ever gets stuck again).
const CACHE_NAME = "eetwijzer-v28";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./manifest.json",
];
const ICON_FILES = [
  "./icons/icon-180.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-512-maskable.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll([...SHELL_FILES, ...ICON_FILES]))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) {
    // cross-origin requests (recipe URL imports) are left to the network as-is
    return;
  }

  const isIcon = ICON_FILES.some((f) => url.pathname.endsWith(f.replace("./", "/")));

  if (isIcon) {
    // cache-first: icons don't change often
    event.respondWith(
      caches.match(req).then((cached) => cached || fetch(req))
    );
    return;
  }

  // network-first: always prefer the live file so updates show up immediately;
  // only fall back to the cached copy when offline.
  event.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req))
  );
});
