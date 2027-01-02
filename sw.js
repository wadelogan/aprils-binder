/* April's Binder: keeps the app opening with no connection. Data is never cached here. */
const CACHE = 'binder-shell-v11';
const SHELL = ["./", "index.html", "styles.css", "app.js", "config.js", "manifest.webmanifest", "manifest-mac.webmanifest", "manifest-android.webmanifest", "icons/april-v2/apple-touch-maskable-120.png", "icons/april-v2/apple-touch-maskable-180.png", "icons/april-v2/binder-192.png", "icons/april-v2/binder-32.png", "icons/april-v2/binder-512.png", "icons/april-v2/binder-android-soft-192.png", "icons/april-v2/binder-android-soft-512.png", "icons/april-v2/binder-mac-192.png", "icons/april-v2/binder-mac-512.png", "art/binder-blue.webp", "art/binder-blush.webp", "art/binder-matcha.webp", "art/charm-100k-heart.webp", "art/charm-10k-flower.webp", "art/charm-25k-bow.webp", "art/charm-50k-star.webp", "art/charm-75k-butterfly.webp", "art/env-bills.webp", "art/env-events.webp", "art/env-everyday.webp", "art/env-extras.webp", "art/env-family.webp", "art/jar-back.webp", "art/jar-cash-mask.webp", "art/jar-front.webp", "art/jar-front-v2.webp", "art/note-100.webp", "art/note-1000.webp", "art/note-20.webp", "art/note-200.webp", "art/note-50.webp", "art/note-500.webp", "art/pocket-empty-bills.webp", "art/pocket-empty-events-v2.webp", "art/pocket-empty-events.webp", "art/pocket-empty-everyday-v2.webp", "art/pocket-empty-everyday.webp", "art/pocket-empty-extras-v2.webp", "art/pocket-empty-extras.webp", "art/pocket-empty-family.webp", "art/pocket-front-bills.webp", "art/pocket-front-events-v2.webp", "art/pocket-front-events.webp", "art/pocket-front-everyday-v2.webp", "art/pocket-front-everyday.webp", "art/pocket-front-extras-v2.webp", "art/pocket-front-extras.webp", "art/pocket-front-family.webp", "art/cheer-bit-1.webp", "art/cheer-bit-2.webp", "art/cheer-bit-3.webp", "art/cheer-bit-4.webp", "art/cheer-bit-5.webp", "art/cheer-bit-6.webp", "art/cheer-ribbon.webp"];
const LIB = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL).then(() => c.add(new Request(LIB, { mode: 'no-cors' })).catch(() => {}))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

function keep(cache, req, res) { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url); const same = url.origin === self.location.origin;
  const outside = url.hostname === 'cdn.jsdelivr.net' || url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!same && !outside) return;                      // the database is never served from here
  if (same && /\/snd\//.test(url.pathname)) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(req, { ignoreSearch: same });
    // Pictures and fonts never change under the same name: use the saved copy first.
    if (hit && (/\.(webp|png|woff2?)$/.test(url.pathname) || url.hostname === 'fonts.gstatic.com')) return hit;
    const net = fetch(req).then((res) => keep(cache, req, res));
    if (!hit) return net;
    // Everything else: the newest copy when the connection answers quickly, the saved copy when it does not.
    return Promise.race([net.catch(() => hit), new Promise((ok) => setTimeout(() => ok(hit), 3500))]);
  }));
});
