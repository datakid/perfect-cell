import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

const SHEET = 'budget = 100\nrent = 40 + 30\nspend = rent + 80\nx + spend <= budget\nx >= 0\nx <= 10';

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

const marks = page => page.evaluate(() => [...document.querySelectorAll('#res > div')].map(d => (d.querySelector('.t.cx') ? 'conflict' : d.querySelector('.t.iv') ? 'feeds' : '')));

test('an impossible sheet marks the lines that cannot hold together and the definitions behind them', async () => {
  await withPages(async (page, name) => {
    await fill(page, SHEET);
    await until(page, async () => (await marks(page)).includes('conflict'), name + ' conflict tags');
    eq(await marks(page), ['feeds', 'feeds', 'feeds', 'conflict', 'conflict', ''], name);
    const note = await page.evaluate(() => document.querySelector('#vbody li.why')?.textContent ?? '');
    eq(note, 'Lines 4 and 5 cannot all hold together, using the values from lines 1, 2 and 3. Change or remove one of them.', name);
  });
});

test('the fix button changes the one number it names and the sheet then solves', async () => {
  await withPages(async (page, name) => {
    await fill(page, SHEET);
    await until(page, async () => (await page.$('button.fix')) !== null, name + ' fix button');
    eq(await page.evaluate(() => document.querySelector('button.fix').textContent), 'Try it: Line 5: 0 → -50', name);
    await page.click('button.fix');
    await until(page, async () => (await page.evaluate(() => document.querySelector('#vbody .badge')?.textContent)) === 'solved', name + ' solved');
    eq(await page.evaluate(() => document.getElementById('ed').value), SHEET.replace('x >= 0', 'x >= -50'), name);
    eq(await page.$('button.fix'), null, name);
    eq(await marks(page), ['', '', '', '', '', ''], name);
  });
});

test('a fix that no longer matches the text is ignored', async () => {
  await withPages(async (page, name) => {
    await fill(page, SHEET);
    await until(page, async () => (await page.$('button.fix')) !== null, name + ' fix button');
    const edited = SHEET.replace('x >= 0', 'x >= 3');
    await page.evaluate(t => {
      const ed = document.getElementById('ed');
      ed.value = t;
    }, edited);
    await page.click('button.fix');
    await page.waitForTimeout(300);
    eq(await page.evaluate(() => document.getElementById('ed').value), edited, name);
  });
});

test('a conflict page has no sideways scroll and the tags and button stay inside the card', async () => {
  await withPages(async (page, name) => {
    await fill(page, SHEET);
    await until(page, async () => (await page.$('button.fix')) !== null, name + ' fix button');
    eq(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, name);
    const inside = await page.evaluate(() => {
      const card = document.getElementById('vbody').getBoundingClientRect();
      const b = document.querySelector('button.fix').getBoundingClientRect();
      return b.left >= card.left - 1 && b.right <= card.right + 1;
    });
    eq(inside, true, name);
  });
});

test('a conflict whose numbers are all computed shows the lines and no fix button', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'a = 1\nb = 2\nx + y <= a\nx + y >= b');
    await until(page, async () => (await marks(page)).includes('conflict'), name + ' conflict tags');
    eq(await marks(page), ['feeds', 'feeds', 'conflict', 'conflict'], name);
    eq(await page.$('button.fix'), null, name);
    ok((await page.evaluate(() => document.querySelector('#vbody li.why')?.textContent ?? '')).startsWith('Lines 3 and 4 cannot all hold together'), name);
  });
});

const gutter = page => page.evaluate(() => [...document.querySelectorAll('#nums > div')].map(d => (d.classList.contains('cx') ? 'cx' : d.classList.contains('iv') ? 'iv' : '')));

test('the editor gutter marks the conflicting lines and the definitions behind them, and loses the marks when the text changes', async () => {
  await withPages(async (page, name) => {
    await fill(page, SHEET);
    await until(page, async () => (await gutter(page)).includes('cx'), name + ' gutter marks');
    eq(await gutter(page), ['iv', 'iv', 'iv', 'cx', 'cx', ''], name);
    await fill(page, SHEET.replace('x >= 0', 'x >= -80'));
    await until(page, async () => !(await gutter(page)).includes('cx'), name + ' marks gone');
    eq(await gutter(page), ['', '', '', '', '', ''], name);
  });
});

test('the numbers of a sheet that is solved are not marked', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x + y = 10\nx - y = 2');
    await until(page, async () => (await page.evaluate(() => document.querySelector('#vbody .badge')?.textContent)) === 'solved', name + ' solved');
    eq(await gutter(page), ['', ''], name);
  });
});

test('the inputs of an optimal sheet are listed after the rule prices', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'cost = 4.50\nprice = 12\nwood = 280\nhours = 120\nchairs >= 0\ntables >= 0\n4*chairs + 7*tables <= wood\n3*chairs + 2*tables <= hours\nprofit = (price - cost) * chairs + 50 * tables\nmaximize profit');
    await until(page, async () => (await page.evaluate(() => document.querySelectorAll('#vbody .worth ul').length)) === 2, name + ' two lists');
    const lines = await page.evaluate(() => [...document.querySelectorAll('#vbody .worth ul:nth-of-type(2) li')].map(li => li.textContent));
    eq(lines.length, 4, name);
    ok(lines[0].startsWith('cost can move from −16.57'), lines[0]);
    ok(lines[3].startsWith('hours can move from 80.0'), lines[3]);
    eq(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, name);
  });
});

test('a repaint of an older answer while the text has moved on does not put marks on the wrong lines', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x + y = 1\nx + y = 2');
    await until(page, async () => (await gutter(page)).includes('cx'), name + ' marks');
    const during = await page.evaluate(async () => {
      const ed = document.getElementById('ed');
      ed.value = '# note\n' + ed.value;
      ed.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelectorAll('#vbody .arow')[1].click();
      await new Promise(done => setTimeout(done, 70));
      return [...document.querySelectorAll('#nums > div')].map(d => d.className);
    });
    eq(during.length, 3, name);
    eq(during.some(c => c.includes('cx') || c.includes('iv')), false, name + ' ' + during.join('|'));
    await until(page, async () => (await gutter(page)).join() === ',cx,cx', name + ' marks for the new text');
  });
});
