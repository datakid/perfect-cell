const BASE = 'https://raw.githubusercontent.com/datakid/perfect-cell/385dd5acb8466931fca2d883885e7c0506618340/';
const root = document.documentElement;
const { theme = 'light', skin = 'sharp', polish = 'on', sheet } = root.dataset;
const kept = new Map([['pc.theme', theme], ['pc.skin', skin]]);
if (sheet) kept.set('pc.sheet', sheet);
Object.defineProperty(window, 'localStorage', { value: { getItem: k => (kept.has(k) ? kept.get(k) : null), setItem: (k, v) => kept.set(k, String(v)), removeItem: k => kept.delete(k) } });
window.Worker = class { constructor() { throw new Error('preview runs on the page'); } };

const grab = async path => {
  const r = await fetch(BASE + path);
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.text();
};
const seen = new Map();
const load = path => {
  if (!seen.has(path)) seen.set(path, (async () => {
    let text = await grab(path);
    if (path === 'src/main.js') text = text.replace("if (code === FALLBACK_NOTE) notes.push({ code, text: FALLBACK_TEXT });", '');
    const specs = [...new Set([...text.matchAll(/from\s*'(\.[^']+)'/g)].map(m => m[1]))];
    const urls = await Promise.all(specs.map(s => load(new URL(s, 'http://x/' + path).pathname.slice(1))));
    specs.forEach((s, i) => { text = text.split("'" + s + "'").join("'" + urls[i] + "'"); });
    return URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  })());
  return seen.get(path);
};

try {
  const [html, css] = await Promise.all([grab('index.html'), grab('src/ui/styles.css')]);
  const page = new DOMParser().parseFromString(html, 'text/html');
  page.querySelectorAll('script').forEach(s => s.remove());
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  if (polish === 'on') {
    const extra = document.createElement('style');
    extra.textContent = await (await fetch('../reference/polish.css')).text();
    document.head.append(extra);
  }
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.id = 'ico';
  const tint = document.createElement('meta');
  tint.id = 'tc';
  tint.name = 'theme-color';
  document.head.append(icon, tint);
  document.body.innerHTML = page.body.innerHTML;
  await import(await load('src/main.js'));
  document.body.dataset.ready = 'yes';
} catch (e) {
  document.body.textContent = 'The preview reads the app from GitHub and could not: ' + e.message;
  console.error(e);
}
