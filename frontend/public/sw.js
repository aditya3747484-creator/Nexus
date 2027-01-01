// Offline-ready Service Worker: caches app shell & hashed assets, falls back on network errors OR 502/503/504
const CACHE_NAME = 'nexus-shell-v331';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(['/', '/manifest.webmanifest']))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/socket.io/')) return;

  // Cache-first for hashed Vite assets (/assets/*)
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response && response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      })
    );
    return;
  }

  // Network-first for navigation & other static files, falling back to cache on error OR 5xx (e.g. 502 Bad Gateway)
  event.respondWith(
    fetch(request)
      .then(async (response) => {
        if (response && response.ok) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          return response;
        }
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const shell = await caches.match('/');
          if (shell) return shell;
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (request.mode === 'navigate') {
          const shell = await caches.match('/');
          if (shell) return shell;
        }
        return Response.error();
      })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('/');
    })
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : 'New update' };
  }
  const title = data.title || 'Nexus Music';
  const body = data.body || 'A new song was added';
  const tag = data.tag || 'nexus-push';
  const url = data.url || '/';

  const isBuzzer = tag === 'nexus-buzzer';
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icon-192-v2.png',
      badge: '/icon-192-v2.png',
      tag,
      renotify: true,
      requireInteraction: isBuzzer,
      vibrate: isBuzzer ? [500, 150, 500, 150, 800, 200, 800] : [200, 100, 200],
      actions: isBuzzer ? [{ action: 'open-chat', title: 'Stop / Open Chat' }] : undefined,
      data: { url: isBuzzer ? '/?buzzer=1' : url }
    })
  );
});
