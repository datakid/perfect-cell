const scope = new URL(self.registration.scope);
const cachePrefix = `perfect-cell:${scope.pathname}:`;
const version = `${cachePrefix}draft-v1`;
const assets = ['./', './index.html', './app.css', './engine.mjs', './ui.mjs', './manifest.webmanifest', './icon.svg'].map(path => new URL(path, scope).href);
const known = new Set(assets);
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(assets))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(cachePrefix) && key !== version).map(key => caches.delete(key))))));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin !== scope.origin || !known.has(req.url)) return;
  event.respondWith(caches.open(version).then(async cache => (await cache.match(req)) ?? fetch(req)));
});
