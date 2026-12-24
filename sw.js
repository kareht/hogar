// Service worker: la app abre al instante, funciona sin conexión y recibe los avisos diarios.
const VERSION = 'hogar-v10';
const LIBS = 'hogar-libs'; // sobrevive a las actualizaciones de la app
const FIREBASE = ['app', 'auth', 'firestore'].map((m) => `https://www.gstatic.com/firebasejs/12.11.0/firebase-${m}.js`);
const SHELL = [
  './', './index.html', './style.css', './app.js', './data.js', './logic.js', './config.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(Promise.all([
    caches.open(VERSION).then((c) => c.addAll(SHELL)),
    caches.open(LIBS).then((c) => c.addAll(FIREBASE)).catch(() => null),
  ]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== LIBS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Librerías externas con versión fija (Firebase, lector de códigos de barras): primero caché.
  const isLib = (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) || url.hostname === 'cdn.jsdelivr.net';
  if (isLib) {
    e.respondWith(
      caches.open(LIBS).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })
    );
    return;
  }

  // Archivos de la app: caché primero y se actualizan en segundo plano.
  if (url.origin === self.location.origin) {
    e.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const hit = await cache.match(req, { ignoreSearch: true });
        const net = fetch(req)
          .then((res) => { if (res.ok) cache.put(req, res.clone()); return res; })
          .catch(() => null);
        if (hit) { e.waitUntil(net); return hit; }
        const res = await net;
        return res || (req.mode === 'navigate' ? cache.match('./index.html') : Response.error());
      })
    );
  }
  // El resto (API de Firestore, login, Open Food Facts) va directo a la red.
});

/* ---------- Avisos (Web Push) ---------- */
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || '🏡 Nuestro hogar', {
    body: d.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    tag: d.tag || 'hogar',
    data: { url: './' },
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) if ('focus' in c) return c.focus();
      return self.clients.openWindow('./');
    })
  );
});
