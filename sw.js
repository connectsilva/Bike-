const CACHE = 'bike-tracker-v2', TILES = 'bike-tiles-v1', MAX_TILES = 400;
const CORE = ['./', './index.html', './style.css', './app.js', './manifest.json', './icon.svg', './vendor/leaflet.js', './vendor/leaflet.css'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE))); });
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== TILES).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
async function trim(cache) { const ks = await cache.keys(); for (let i = 0; i < ks.length - MAX_TILES; i++) await cache.delete(ks[i]); }
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  if (new URL(req.url).origin === location.origin) {            // app: cache primeiro, atualiza em segundo plano
    e.respondWith(caches.open(CACHE).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
      return hit || net;
    }));
  } else {                                                       // tiles de mapa: cache primeiro, com limite
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req); if (hit) return hit;
      try { const r = await fetch(req); c.put(req, r.clone()).then(() => trim(c)); return r; } catch { return Response.error(); }
    }));
  }
});
