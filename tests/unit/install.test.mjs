import { test, eq, ok } from '../lib/t.mjs';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const swSource = readFileSync(new URL('../../sw.js', import.meta.url), 'utf8');
const ORIGIN = 'https://example.org', SCOPE = ORIGIN + '/app/';
const FILES = ['./', './index.html', './manifest.webmanifest', './icons/icon.svg'];

function world({ list = { version: 'dev', files: FILES }, listStatus = 200, missing = [] } = {}) {
  const listeners = {};
  const stores = new Map();
  const calls = [];
  const fetchFn = async input => {
    const url = typeof input === 'string' ? input : input.url;
    calls.push(url);
    if (url === SCOPE + 'precache.json') return new Response(JSON.stringify(list), { status: listStatus });
    if (missing.includes(url)) return new Response('', { status: 404 });
    return new Response('body of ' + url, { status: 200 });
  };
  const open = async name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name);
    return {
      async addAll(urls) {
        const rs = await Promise.all(urls.map(u => fetchFn(u)));
        if (rs.some(r => !r.ok)) throw new Error('addAll failed');
        urls.forEach((u, i) => m.set(u, rs[i]));
      },
      async match(key) {
        const r = m.get(typeof key === 'string' ? key : key.url);
        return r ? r.clone() : undefined;
      },
      async keys() {
        return [...m.keys()].map(url => ({ url }));
      }
    };
  };
  const caches = {
    open,
    keys: async () => [...stores.keys()],
    delete: async name => stores.delete(name)
  };
  const self = {
    registration: { scope: SCOPE },
    addEventListener: (name, fn) => { listeners[name] = fn; }
  };
  vm.runInNewContext(swSource, { self, caches, fetch: fetchFn, URL, Response, Promise });
  const dispatch = async name => {
    let pending = Promise.resolve();
    listeners[name]({ waitUntil: p => { pending = p; } });
    await pending;
  };
  const request = (url, { method = 'GET', headers = {}, } = {}) => ({ method, url, headers: { has: k => k in headers } });
  const get = async (url, opts) => {
    const event = { request: request(url, opts), responded: null, respondWith(p) { this.responded = p; } };
    listeners.fetch(event);
    return event.responded ? { body: await (await event.responded).text() } : null;
  };
  return { dispatch, stores, calls, get, caches, listeners };
}

test('install caches every listed file under a scoped versioned name', async () => {
  const w = world();
  await w.dispatch('install');
  eq([...w.stores.keys()], ['perfect-cell:/app/:dev']);
  eq([...w.stores.get('perfect-cell:/app/:dev').keys()].sort(), FILES.map(f => new URL(f, SCOPE).href).sort());
});

test('install fails when the list belongs to another build', async () => {
  const w = world({ list: { version: 'other', files: FILES } });
  let failed = false;
  await w.dispatch('install').catch(() => { failed = true; });
  ok(failed);
});

test('install fails on a missing or malformed list and on a missing file', async () => {
  for (const options of [{ listStatus: 404 }, { list: { version: 'dev' } }, { list: null }, { missing: [SCOPE + 'index.html'] }]) {
    let failed = false;
    await world(options).dispatch('install').catch(() => { failed = true; });
    ok(failed, JSON.stringify(options));
  }
});

test('activate removes only older caches of this scope', async () => {
  const w = world();
  await w.dispatch('install');
  for (const name of ['perfect-cell:/app/:old', 'perfect-cell:/other/:dev', 'unrelated']) await w.caches.open(name);
  await w.dispatch('activate');
  eq([...w.stores.keys()].sort(), ['perfect-cell:/app/:dev', 'perfect-cell:/other/:dev', 'unrelated']);
});

test('listed files are served from the cache without touching the network', async () => {
  const w = world();
  await w.dispatch('install');
  const before = w.calls.length;
  for (const url of [SCOPE, SCOPE + 'index.html', SCOPE + 'icons/icon.svg']) eq((await w.get(url)).body, 'body of ' + url);
  eq(w.calls.length, before);
});

test('a query string does not defeat the cache', async () => {
  const w = world();
  await w.dispatch('install');
  const before = w.calls.length;
  eq((await w.get(SCOPE + '?selftest')).body, 'body of ' + SCOPE);
  eq((await w.get(SCOPE + 'index.html?x=1&y=2')).body, 'body of ' + SCOPE + 'index.html');
  eq(w.calls.length, before);
});

test('unknown paths and other origins go to the network', async () => {
  const w = world();
  await w.dispatch('install');
  eq((await w.get(SCOPE + 'other.js')).body, 'body of ' + SCOPE + 'other.js');
  eq(await w.get('https://elsewhere.net/app/index.html'), null);
});

test('only plain GET requests are handled', async () => {
  const w = world();
  await w.dispatch('install');
  eq(await w.get(SCOPE, { method: 'POST' }), null);
  eq(await w.get(SCOPE, { headers: { range: 'bytes=0-9' } }), null);
});

test('a worker restarted after install still knows the cached files', async () => {
  const w = world();
  await w.dispatch('install');
  const again = world();
  again.stores.set('perfect-cell:/app/:dev', w.stores.get('perfect-cell:/app/:dev'));
  const before = again.calls.length;
  eq((await again.get(SCOPE + '?selftest')).body, 'body of ' + SCOPE);
  eq(again.calls.length, before);
});

test('a listed file missing from the cache falls back to the network', async () => {
  const w = world();
  await w.dispatch('install');
  w.stores.get('perfect-cell:/app/:dev').delete(SCOPE + 'index.html');
  eq((await w.get(SCOPE + 'index.html')).body, 'body of ' + SCOPE + 'index.html');
});

test('manifest is valid and its icons exist', () => {
  const m = JSON.parse(readFileSync(new URL('../../manifest.webmanifest', import.meta.url), 'utf8'));
  eq([m.name, m.display, m.start_url, m.scope, m.id], ['Perfect Cell', 'standalone', './', './', './']);
  ok(/^#[0-9a-f]{6}$/i.test(m.theme_color) && /^#[0-9a-f]{6}$/i.test(m.background_color));
  eq(m.icons.map(i => i.purpose).sort(), ['any', 'maskable']);
  for (const icon of m.icons) {
    ok(existsSync(new URL('../../' + icon.src.replace('./', ''), import.meta.url)), icon.src);
    eq(icon.type, 'image/svg+xml');
  }
});

test('both icons draw the brand mark from the app', () => {
  const html = readFileSync(new URL(existsSync(new URL('../../legacy/index.html', import.meta.url)) ? '../../legacy/index.html' : '../../index.html', import.meta.url), 'utf8');
  const mark = /MARK = new Path2D\('([^']+)'\)/.exec(html)[1];
  const tile = /TILE = new Path2D\('([^']+)'\)/.exec(html)[1];
  for (const name of ['icon', 'maskable']) {
    const svg = readFileSync(new URL('../../icons/' + name + '.svg', import.meta.url), 'utf8');
    ok(svg.includes('d="' + mark + '"'), name + ' mark');
    ok(svg.startsWith('<svg') && svg.includes('viewBox="0 0 64 64"'), name + ' header');
  }
  ok(readFileSync(new URL('../../icons/icon.svg', import.meta.url), 'utf8').includes('d="' + tile + '"'));
});

test('the maskable icon keeps the mark inside the safe zone', () => {
  const svg = readFileSync(new URL('../../icons/maskable.svg', import.meta.url), 'utf8');
  ok(svg.includes('<rect width="64" height="64"'));
  const scale = Number(/scale\(([\d.]+)\)/.exec(svg)[1]);
  ok(scale <= 0.8);
});
