/* Combinou — service worker
   Deixa o app abrir rápido e funcionar sem internet (no modo local).
   Estratégia: tenta a rede primeiro (sempre a versão mais nova) e usa o
   cache quando estiver offline. O GitHub Actions troca __BUILD__ a cada deploy. */
const CACHE = 'combinou-__BUILD__';
const ASSETS = [
  './', './index.html', './manifest.webmanifest', './css/style.css',
  './js/config.js', './js/data.js', './js/storage.js', './js/logic.js', './js/ui.js', './js/swipe.js', './js/app.js',
  './js/vendor/gsap.min.js', './js/vendor/Sortable.min.js', './js/vendor/confetti.browser.js',
  './js/vendor/firebase-app-compat.js', './js/vendor/firebase-database-compat.js',
  './icons/icon.svg', './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('combinou-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // Firebase e fontes passam direto
  e.respondWith(
    fetch(req.mode === 'navigate' ? req : new Request(req, { cache: 'no-cache' })) // confere sempre se há versão nova
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))),
  );
});
