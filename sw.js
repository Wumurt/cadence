const cacheName = 'cadence-shell-0.2.0';
const shell = new URL('./index.html', self.registration.scope).href;
const files = [
  './index.html', './assets/styles.css', './assets/app.js', './assets/model.js',
  './assets/icon.svg', './assets/icon-192.png', './assets/icon-512.png', './manifest.webmanifest',
].map((path) => new URL(path, self.registration.scope).href);

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(files.map((file) => new Request(file, { cache: 'reload' })))));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('cadence-shell-') && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    const path = new URL(request.url).pathname;
    if (path === new URL(self.registration.scope).pathname || path === new URL(shell).pathname) {
      event.respondWith(caches.open(cacheName).then((cache) => cache.match(shell)).then((cached) => cached || fetch(request)));
    }
  } else if (files.includes(request.url)) {
    event.respondWith(caches.open(cacheName).then((cache) => cache.match(request)).then((cached) => cached || fetch(request)));
  }
});
