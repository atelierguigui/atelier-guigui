// Garde l'appli disponible hors connexion (les données, elles, sont dans IndexedDB).
const CACHE = 'atelier-guigui-v2.5.0';
const FILES = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/ui.js', 'js/model.js', 'js/list.js', 'js/note.js', 'js/config.js', 'js/seed.js', 'js/auto.js', 'js/tools.js', 'js/home.js', 'js/materials.js', 'js/sketch.js', 'js/plans.js', 'js/receipts.js', 'js/tasks.js', 'js/timelog.js', 'js/ideas.js', 'js/exports.js', 'js/vendor/libs.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/home-apple-180.png', 'icons/home-192.png', 'icons/home-512.png', 'icons/favicon.png',
  'fonts/barlow-condensed-latin-500-normal.woff2', 'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2',
  'fonts/inter-latin-400-normal.woff2', 'fonts/inter-latin-500-normal.woff2', 'fonts/inter-latin-600-normal.woff2',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase : jamais mis en cache ici
  // réseau d'abord (pour recevoir les mises à jour), sinon version enregistrée
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
