const VERSION = 'dev';
const scope = new URL(self.registration.scope);
const prefix = 'perfect-cell:' + scope.pathname + ':';
const cacheName = prefix + VERSION;
const listUrl = new URL('precache.json', scope).href;

async function readList() {
  const res = await fetch(listUrl, { cache: 'no-store' });
  
  if (!res.ok) throw new Error('precache list unavailable');
  const data = await res.json();
  if (!data || data.version !== VERSION || !Array.isArray(data.files)) throw new Error('precache list does not match this worker');
  return data.files.map(file => new URL(file, scope).href);
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const urls = await readList();
    const cache = await caches.open(cacheName);
    await cache.addAll(urls);
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)))));
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin) return;
  const key = url.origin + url.pathname;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(key)) ?? fetch(req);
  })().catch(() => fetch(req)));
});
