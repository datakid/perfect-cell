import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const root = '/tmp/wt/merge-a';
const pw = createRequire('/opt/npm-tools/x.js')('playwright');
const pages = { original: pathToFileURL(path.join(root, 'legacy/index.html')).href, build: pathToFileURL(path.join(root, 'dist/perfect-cell.html')).href };
const sheets = { boot: null, unit: '5 kg + 300 g', error: 'y = sqrt(9', date: 'd = 2026-12-31 + 1' };
const browser = await pw.chromium.launch();
for (const scheme of ['light', 'dark']) for (const width of [390, 768, 1200]) for (const [side, url] of Object.entries(pages)) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, colorScheme: scheme, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  for (const [name, text] of Object.entries(sheets)) {
    await page.goto(url);
    await page.waitForTimeout(1200);
    if (text !== null) {
      await page.evaluate(t => { const ed = document.getElementById('ed'); ed.value = t; ed.dispatchEvent(new Event('input', { bubbles: true })); }, text);
      await page.waitForTimeout(900);
    }
    await page.screenshot({ path: `/tmp/look/${name}-${width}-${scheme}-${side}.png`, fullPage: true });
  }
  await ctx.close();
}
await browser.close();
console.log('done');
