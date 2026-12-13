// Garde l'appli disponible hors connexion (les données, elles, sont dans IndexedDB).
const CACHE = 'atelier-guigui-v2.7.0';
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

/* ---------- Notification du chrono : « Arrêter » sans ouvrir l'appli ---------- */
function openDb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('atelier-guigui', 1);
    r.onupgradeneeded = () => { const db = r.result; db.createObjectStore('items', { keyPath: 'id' }); db.createObjectStore('meta'); db.createObjectStore('blobs'); };
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const hm = (m) => { const h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ' ' + String(r).padStart(2, '0') : ''}` : `${r} min`; };
async function stopTimer(id) {
  const db = await openDb();
  const it = await new Promise((res, rej) => { const q = db.transaction('items').objectStore('items').get(id); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
  if (!it || !it.data || !it.data.running) return;
  const now = new Date();
  const minutes = Math.max(1, Math.round((now - new Date(it.data.start)) / 60000));
  // marqué « à envoyer » : l'appli l'enverra à Supabase à sa prochaine ouverture
  const next = { ...it, data: { ...it.data, running: false, minutes, end: now.toISOString() }, _dirty: true, _ts: Date.now() };
  await new Promise((res, rej) => { const t = db.transaction('items', 'readwrite'); t.objectStore('items').put(next); t.oncomplete = res; t.onerror = () => rej(t.error); });
  const cls = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  cls.forEach((c) => c.postMessage({ type: 'item', id }));
  try { await self.registration.showNotification('Chrono arrêté', { body: `${hm(minutes)} enregistrées${it.data.category ? ' · ' + it.data.category : ''}`, tag: 'chrono', icon: 'icons/icon-192.png', silent: true, data: { done: true } }); } catch {}
}
async function openApp(hash) {
  const cls = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  for (const c of cls) { if ('focus' in c) { try { await c.focus(); if (hash && 'navigate' in c) c.postMessage({ type: 'go', hash }); return; } catch {} } }
  return self.clients.openWindow('./' + (hash || ''));
}
self.addEventListener('notificationclick', (e) => {
  const n = e.notification;
  n.close();
  if (n.tag !== 'chrono') return;
  if (e.action === 'stop' && n.data && n.data.id) e.waitUntil(stopTimer(n.data.id));
  else e.waitUntil(openApp('#/temps'));
});
