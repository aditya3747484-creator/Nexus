// Minimal pass-through Service Worker for PWA installability
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // Always use network directly so real-time chat, APIs, and updates stay fresh
  if (event.request.method !== 'GET') return;
  event.respondWith(fetch(event.request));
});
