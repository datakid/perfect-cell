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


const text = page => page.evaluate(() => document.getElementById('ed').value);

test('an unknown function offers the nearest real name and the button fixes the sheet', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'y = sqr(9)');
    await until(page, async () => (await page.$('#notice button.fix')) !== null, name + ' notice fix');
    eq(await page.evaluate(() => document.querySelector('#notice button.fix').textContent), 'Use sqrt', name);
    await page.click('#notice button.fix');
    await until(page, async () => (await text(page)) === 'y = sqrt(9)', name + ' fixed text');
    await until(page, async () => await page.evaluate(() => document.getElementById('notice').hidden), name + ' notice gone');
  });
});

test('a name used once offers the name it is closest to in the result panel', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'price = 10\ntotal = pirce * 2');
    await until(page, async () => (await page.$('#vbody button.fix')) !== null, name + ' warning fix');
    eq(await page.evaluate(() => document.querySelector('#vbody button.fix').textContent), 'Use price', name);
    await page.click('#vbody button.fix');
    await until(page, async () => (await text(page)) === 'price = 10\ntotal = price * 2', name + ' fixed text');
  });
});

test('an error with no safe fix says why instead of offering one', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'y = qqqqqq(3)');
    await until(page, async () => (await page.$('#notice .nofix')) !== null, name + ' reason');
    eq(await page.evaluate(() => document.querySelector('#notice .nofix').textContent), 'No automatic fix: No function name is close to this one.', name);
    eq(await page.$('#notice button.fix'), null, name);
  });
});

test('a character with no repair says what is true, or nothing', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'س = 1');
    await until(page, async () => /Unexpected character/.test(await page.evaluate(() => document.getElementById('notice').innerText)), name + ' notice');
    const t = await page.evaluate(() => document.getElementById('notice').innerText);
    eq(/more than one repair/.test(t), false, name);
    eq(/Deleting the character would not leave a line that reads/.test(t), true, name);
  });
});
