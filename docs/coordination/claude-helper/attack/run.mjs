import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const root = path.resolve(process.argv[2]);
const sheetsFile = path.resolve(process.argv[3]);
const outFile = path.resolve(process.argv[4]);
const shots = process.argv[5] ? path.resolve(process.argv[5]) : null;
const pw = createRequire('/opt/npm-tools/x.js')('playwright');

const allPages = { original: pathToFileURL(path.join(root, 'legacy/index.html')).href, build: pathToFileURL(path.join(root, 'dist/perfect-cell.html')).href };
const pages = Object.fromEntries(Object.entries(allPages).filter(([k]) => !process.env.SIDES || process.env.SIDES.split(',').includes(k)));
const sheets = JSON.parse(fs.readFileSync(sheetsFile, 'utf8'));
const browser = await pw.chromium.launch();

const read = page => page.evaluate(() => {
  const t = s => { const e = document.querySelector(s); return e && !e.hidden ? e.innerText.replace(/\s+/g, ' ').trim() : ''; };
  return {
    notice: t('#notice'),
    fixes: [...document.querySelectorAll('#notice button.fix, #vbody button.fix')].filter(b => b.offsetParent !== null).map(b => b.textContent),
    nofix: (() => { const n = document.getElementById('notice'); const e = document.querySelector('#notice .nofix'); return n && !n.hidden && e ? e.innerText.replace(/\s+/g, ' ').trim() : ''; })(),
    big: t('#vbody .big'),
    verdict: t('#verdict'),
    notes: [...document.querySelectorAll('#vbody .notes li')].map(li => li.textContent),
    body: t('#vbody'),
    res: t('#res'),
    foot: t('#tc')
  };
});

const settle = async page => {
  await page.waitForTimeout(350);
  for (let i = 0; i < 40; i++) {
    const s = await page.evaluate(() => { const n = document.getElementById('notice'); return n && !n.hidden && /Still solving/.test(n.textContent); });
    if (!s) break;
    await page.waitForTimeout(100);
  }
  await page.waitForTimeout(150);
};

const results = [];
for (const [name, url] of Object.entries(pages)) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(url);
  await page.waitForTimeout(900);
  for (const [i, s] of sheets.entries()) {
    await page.evaluate(t => { const ed = document.getElementById('ed'); ed.value = t; ed.dispatchEvent(new Event('input', { bubbles: true })); }, s.sheet);
    await settle(page);
    const r = { id: s.id, side: name, ...(await read(page)) };
    if (shots && s.shot) await page.screenshot({ path: path.join(shots, s.id + '-' + name + '.png') });
    if (s.click && r.fixes.length) {
      await page.evaluate(() => [...document.querySelectorAll('#notice button.fix, #vbody button.fix')].find(b => b.offsetParent !== null).click());
      await settle(page);
      const after = await read(page);
      r.afterFix = { text: await page.evaluate(() => document.getElementById('ed').value), notice: after.notice, big: after.big, fixes: after.fixes };
    }
    results.push(r);
  }
  await ctx.close();
}
await browser.close();
fs.writeFileSync(outFile, JSON.stringify(results, null, 1));
console.log('wrote', results.length);
