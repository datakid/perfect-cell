import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const pw = createRequire('/opt/npm-tools/x.js')('playwright');
const pages = { original: pathToFileURL('/tmp/wt/merge-a/legacy/index.html').href, build: pathToFileURL('/tmp/wt/merge-a/dist/perfect-cell.html').href };
const sheets = { boot: null, error: 'y = sqrt(9', strict: 'x is whole\nx < 5\nmaximize x', warn: 'price = 10\ntotal = prise * 2', date: 'd = 2026-12-31 + 1', unit: '5 m + 3 s' };
const browser = await pw.chromium.launch();
const res = {};
for (const scheme of ['light', 'dark']) for (const [side, url] of Object.entries(pages)) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, colorScheme: scheme, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  for (const [name, text] of Object.entries(sheets)) {
    await page.goto(url); await page.waitForTimeout(900);
    if (text !== null) { await page.evaluate(t => { const ed = document.getElementById('ed'); ed.value = t; ed.dispatchEvent(new Event('input', { bubbles: true })); }, text); await page.waitForTimeout(800); }
    const r = await page.evaluate(() => {
      const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
      const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const bgOf = el => { let layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let base = { r: 255, g: 255, b: 255 }; const dark = matchMedia('(prefers-color-scheme: dark)').matches; if (dark) base = { r: 12, g: 18, b: 17 }; for (const c of layers.reverse()) base = { r: base.r * (1 - c.a) + c.r * c.a, g: base.g * (1 - c.a) + c.g * c.a, b: base.b * (1 - c.a) + c.b * c.a }; return base; };
      const out = [];
      const seen = new Set();
      for (const el of document.querySelectorAll('body *')) {
        if (!el.childNodes.length || ![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
        const b = el.getBoundingClientRect(); if (b.width < 2 || b.height < 2 || el.offsetParent === null) continue;
        const cs = getComputedStyle(el); const fg = parse(cs.color); if (!fg) continue;
        const bg = bgOf(el); const a = fg.a; const f = { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
        const L1 = lum(f), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
        const size = parseFloat(cs.fontSize); const label = (el.className ? String(el.className).split(' ')[0] : el.tagName.toLowerCase()) + ':' + el.textContent.trim().slice(0, 18);
        const k = label; if (seen.has(k)) continue; seen.add(k);
        out.push({ label, cr: Math.round(cr * 100) / 100, size });
      }
      return out;
    });
    for (const o of r) { const k = scheme + '|' + name + '|' + o.label; (res[k] ||= {})[side] = o; }
  }
  await ctx.close();
}
await browser.close();
const low = [];
for (const [k, d] of Object.entries(res)) { if (d.build && d.build.cr < 4.5 && (!d.original || d.original.cr >= 4.5 || d.build.cr < d.original.cr - 0.3)) low.push(k + '  build ' + d.build.cr + ' (' + d.build.size + 'px)' + (d.original ? ' orig ' + d.original.cr : ' (new)')); }
const vals = side => Object.values(res).map(d => d[side]).filter(Boolean).map(o => o.cr).sort((a, b) => a - b);
for (const side of ['original', 'build']) { const v = vals(side); console.log(side, 'elements', v.length, 'min', v[0], 'p10', v[Math.floor(v.length * 0.1)], 'under 4.5:', v.filter(x => x < 4.5).length); }
const worst = Object.entries(res).filter(([, d]) => d.build && d.build.cr < 3).slice(0, 8).map(([k, d]) => k + ' ' + d.build.cr + (d.original ? ' / orig ' + d.original.cr : ' new')); console.log(worst.join('\n'));
console.log(low.length + ' text elements in the build under 4.5:1 and worse than the original');
for (const l of low.slice(0, 40)) console.log(l);
