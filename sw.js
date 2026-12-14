// Workout tracker service worker: keeps the app available offline.
const V = 'wt-v10';
const IMGC = 'wt-img'; // exercise demo photos, kept across app updates
const CORE = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== V && k !== IMGC).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  // Exercise demo photos: cache first, kept in their own cache.
  if (new URL(req.url).hostname === 'raw.githubusercontent.com') {
    e.respondWith(caches.open(IMGC).then(async c => {
      const hit = await c.match(req.url, { ignoreVary: true });
      if (hit) return hit;
      try {
        const res = await fetch(req.url, { mode: 'cors' });
        if (res.ok) c.put(req.url, res.clone());
        return res;
      } catch (err) {
        return new Response('', { status: 504 });
      }
    }));
    return;
  }
  // App page: answer from the cache at once (works offline), refresh the copy in the background.
  if (req.mode === 'navigate') {
    e.respondWith(caches.open(V).then(async c => {
      const hit = await c.match('./index.html');
      const net = fetch(req).then(res => { if (res.ok) c.put('./index.html', res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(net); return hit; }
      return (await net) || new Response('Offline', { status: 503 });
    }));
    return;
  }
  // Everything else (icons, fonts): cache first, then network, saving what comes back.
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(req);
    if (hit) return hit;
    try {
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    } catch (err) {
      return new Response('', { status: 504 });
    }
  }));
});

// Notification taps: "Skip rest" tells the app to skip; a tap elsewhere brings the app to the front.
self.addEventListener('notificationclick', e => {
  const skip = e.action === 'skip';
  if (!skip) e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const w of list) w.postMessage({ t: skip ? 'skip' : 'open' });
    if (skip) return;
    for (const w of list) if ('focus' in w) return w.focus();
    return self.clients.openWindow('./');
  }));
});
