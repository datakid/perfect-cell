import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = '/tmp/wt/merge-a';
const pw = createRequire('/opt/npm-tools/x.js')('playwright');
const pages = { original: pathToFileURL(path.join(root, 'legacy/index.html')).href, build: pathToFileURL(path.join(root, 'dist/perfect-cell.html')).href };
const sheets = { boot: null, unit: '5 kg + 300 g', error: 'y = sqrt(9', date: 'd = 2026-12-31 + 1', strict: 'x is whole\nx < 5\nmaximize x', warn: 'price = 10\ntotal = prise * 2', long: 'maximize 3 averyveryverylongunknownnamethatkeepsgoingandgoing + 2 y\n3 averyveryverylongunknownnamethatkeepsgoingandgoing + y <= 12345678901234567890\ny >= 0\naveryveryverylongunknownnamethatkeepsgoingandgoing >= 0' };
const browser = await pw.chromium.launch();
const out = [];
for (const scheme of ['light', 'dark']) for (const width of [390, 768]) for (const [side, url] of Object.entries(pages)) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  for (const [name, text] of Object.entries(sheets)) {
    await page.goto(url); await page.waitForTimeout(1000);
    if (text !== null) { await page.evaluate(t => { const ed = document.getElementById('ed'); ed.value = t; ed.dispatchEvent(new Event('input', { bubbles: true })); }, text); await page.waitForTimeout(800); }
    const r = await page.evaluate(() => {
      const vw = window.innerWidth, over = [];
      for (const e of document.querySelectorAll('body *')) {
        const b = e.getBoundingClientRect();
        if (b.width > 0 && b.height > 0 && (b.right > vw + 1 || b.left < -1) && getComputedStyle(e).position !== 'fixed') over.push((e.id ? '#' + e.id : e.tagName.toLowerCase() + '.' + String(e.className).split(' ')[0]).slice(0, 40) + ' ' + Math.round(b.left) + '..' + Math.round(b.right));
      }
      const small = [...document.querySelectorAll('button, a, select, [role=button]')].filter(e => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && e.offsetParent !== null && (b.height < 28 || b.width < 28); }).map(e => (e.textContent || e.getAttribute('aria-label') || e.id || '?').trim().slice(0, 16) + ' ' + Math.round(e.getBoundingClientRect().width) + 'x' + Math.round(e.getBoundingClientRect().height));
      return { sw: document.documentElement.scrollWidth, vw, over: [...new Set(over)].slice(0, 6), small: [...new Set(small)].slice(0, 10) };
    });
    out.push({ scheme, width, side, name, ...r });
  }
  await ctx.close();
}
await browser.close();
const key = o => o.scheme + '-' + o.width + '-' + o.name;
const by = {};
for (const o of out) (by[key(o)] ||= {})[o.side] = o;
let lines = 0;
for (const [k, d] of Object.entries(by)) {
  const a = d.original, b = d.build;
  const fmt = o => 'sw=' + o.sw + '/' + o.vw + ' over=' + JSON.stringify(o.over) + ' small=' + o.small.length;
  if (b.sw > b.vw || b.over.length || JSON.stringify(a.small) !== JSON.stringify(b.small)) { console.log(k, '\n  orig ', fmt(a), JSON.stringify(a.small), '\n  build', fmt(b), JSON.stringify(b.small), JSON.stringify(b.over)); lines++; }
}
console.log('cases', Object.keys(by).length, 'flagged', lines);
