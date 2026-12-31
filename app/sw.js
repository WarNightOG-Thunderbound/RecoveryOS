// OrangeNight service worker — offline app shell.
// Caches same-origin files only. Third-party APIs (drug lookups, Firebase,
// Wikipedia) always go to the network and simply fail gracefully offline.
const CACHE = 'orangnight-v2';
const SHELL = ['./', 'index.html', 'app.html', 'login.html', 'register.html', 'legal.html', 'surgery.html', 'on.js', 'auth.js', 'features.js', 'ui.css', 'site.css', 'manifest.webmanifest', 'icon.svg', 'firebase-config.js'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin !== location.origin) return; // let APIs/CDN hit network
  e.respondWith(
    fetch(e.request).then(r => {
      if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(e.request, cp)); }
      return r;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
