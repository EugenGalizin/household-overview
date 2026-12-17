// Offline cache for the app shell. Only same-origin GET requests are handled; no data ever passes through here.
const CACHE = "household-overview-v1";
const SHELL = [
  "./",
  "index.html",
  "styles.css",
  "manifest.webmanifest",
  "icons/icon-180.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "src/app.js",
  "src/analysis.js",
  "src/importer.js",
  "src/db/crypto.js",
  "src/db/store.js",
  "src/db/vault.js",
  "src/parser/extract.js",
  "src/parser/parse.js",
  "src/rules/categorize.js",
  "src/rules/seed.js",
  "src/ui/actions.js",
  "src/ui/dom.js",
  "src/ui/import-settings.js",
  "src/ui/monat.js",
  "src/ui/trend.js",
  "vendor/pdfjs/pdf.min.mjs",
  "vendor/pdfjs/pdf.worker.min.mjs",
];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    // Network first so updates show up; fall back to the cache when offline.
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit ?? caches.match("index.html"))),
  );
});
