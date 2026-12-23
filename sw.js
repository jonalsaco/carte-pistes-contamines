/* Consultation hors connexion : le réseau d'abord, la dernière copie reçue sinon. */
const CACHE = 'contamines-v2';
const CORE = ['./', 'index.html', 'plan.jpg', 'css/style.css', 'js/geo.js', 'js/weather.js', 'js/app.js', 'data/status.json', 'data/weather.json'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  const key = url.origin + url.pathname;   // sans ?t=… ni ?p=…
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then(c => c.put(key, copy))); }
      return r;
    }).catch(() => caches.match(key).then(hit => hit || Response.error()))
  );
});
