import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

async function withPages(fn) {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    const targets = [['modules', 'http://127.0.0.1:' + server.address().port + '/index.html'], ['dist', pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href]];
    for (const [name, url] of targets) for (const width of [1200, 390]) {
      const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      await page.goto(url);
      await fn(page, name + ' ' + width);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

async function until(page, fn, what) {
  for (let i = 0; i < 80; i++) {
    if (await fn()) return;
    await page.waitForTimeout(100);
  }
  ok(false, 'timed out waiting for ' + what);
}

const fill = (page, text) => page.evaluate(t => {
  const ed = document.getElementById('ed');
  ed.value = t;
  ed.dispatchEvent(new Event('input', { bubbles: true }));
}, text);




test('loading the default sheet on a throttled CPU never flashes the solving notice', async () => {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    const targets = [['modules', 'http://127.0.0.1:' + server.address().port + '/index.html'], ['dist', pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href]];
    for (const [name, url] of targets) {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 900 }, reducedMotion: 'reduce' });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 10 });
      await page.addInitScript(() => {
        window.sawNotice = [];
        const watch = () => {
          const n = document.getElementById('notice');
          if (!n) return false;
          new MutationObserver(() => {
            if (!n.hidden && /Still solving/.test(n.textContent)) window.sawNotice.push(n.textContent);
          }).observe(n, { attributes: true, childList: true, characterData: true, subtree: true });
          return true;
        };
        document.addEventListener('DOMContentLoaded', watch);
      });
      await page.goto(url);
      await until(page, async () => (await page.evaluate(() => document.querySelectorAll('#vbody .big, #vbody .ans li').length)) > 0, name + ' first answer');
      await page.waitForTimeout(1500);
      eq(await page.evaluate(() => window.sawNotice), [], name);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
