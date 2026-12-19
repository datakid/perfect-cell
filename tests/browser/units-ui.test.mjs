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



const panel = page => page.evaluate(() => ({
  big: document.querySelector('#vbody .big') ? document.querySelector('#vbody .big').innerText.replace(/\s+/g, ' ') : '',
  answers: [...document.querySelectorAll('#vbody .ans li')].map(li => li.innerText.replace(/\s+/g, ' ')),
  rows: [...document.querySelectorAll('#res > *')].map(r => r.innerText.replace(/\s+/g, ' ').trim()),
  notice: document.getElementById('notice').hidden ? '' : document.getElementById('notice').innerText.replace(/\s+/g, ' ')
}));

test('mixed units print in SI in the answer panel and the row', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'mass = 5 kg + 300 g');
    await until(page, async () => /5\.3 kg/.test((await panel(page)).big), name + ' unit answer');
    eq((await panel(page)).big, 'mass 5.3 kg', name);
    eq(/5\.3 kg/.test((await panel(page)).rows.join(' ')), true, name);
  });
});

test('an unknown gets the unit its rules give it', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x + 2 kg = 5 kg');
    await until(page, async () => (await panel(page)).answers.some(a => /3 kg/.test(a)), name + ' unknown with unit');
  });
});

test('clashing units are an error naming the line', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'a = 3 m + 2 kg');
    await until(page, async () => /Line 1/.test((await panel(page)).notice), name + ' notice');
    eq(/Cannot combine m and kg/.test((await panel(page)).notice), true, name);
  });
});
