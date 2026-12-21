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



const verdict = page => page.evaluate(() => document.querySelector('#vbody').innerText.replace(/\s+/g, ' '));

test('a proven numeric answer names its check and drops the starting points', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'minimize x^2 + y^2\nx + y >= 1');
    await until(page, async () => /exact check of the optimality conditions/.test(await verdict(page)), name + ' check named');
    const t = await verdict(page);
    eq(/BFGS|starting points/.test(t), false, name);
  });
});

test('an unproven numeric answer still reports its starting points', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'maximize sin(x)\nx between 0 and 10');
    await until(page, async () => /starting points|BFGS/.test(await verdict(page)), name + ' starting points');
  });
});

test('a set sheet does not talk about whole numbers, a whole-number sheet still does', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x in {1, 3, 7, 12}\nmaximize x\nx <= 10');
    await until(page, async () => /Best value in the list proven by branch and bound/.test(await verdict(page)), name + ' set note');
    eq(/Whole numbers/.test(await verdict(page)), false, name);
    await fill(page, 'x is whole\nx <= 3.5\nmaximize x');
    await until(page, async () => /Whole numbers proven by branch and bound/.test(await verdict(page)), name + ' whole note');
  });
});

test('a tolerance override never sits beside Unique answer', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x = ?\nx + 0 = 1\nx + 0 = 1.0005\ntolerance 1e-3');
    await until(page, async () => /Exactly infeasible/.test(await verdict(page)), name + ' override note');
    eq(/Unique answer/.test(await verdict(page)), false, name);
  });
});

test('two sets and a strict rule never mention whole numbers', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x in {1, 2, 3}\ny in {4, 5}\nx + y < 8\nmaximize x + y');
    await until(page, async () => /Best value in the list proven by branch and bound/.test(await verdict(page)), name + ' two sets');
    eq(/whole numbers/i.test(await verdict(page)), false, name);
    await fill(page, 'x in {1, 3, 7}\nx < 3\nmaximize x');
    await until(page, async () => /values from a list are tightened/.test(await verdict(page)), name + ' strict note');
    eq(/whole numbers/i.test(await verdict(page)), false, name);
  });
});
