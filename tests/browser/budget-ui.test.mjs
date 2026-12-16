import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

const KNAP = 'q0, q1, q2, q3, q4, q5, q6, q7, q8, q9 are whole\n' + Array.from({ length: 10 }, (_, i) => 'q' + i + ' between 0 and 3').join('\n') + '\n' + [7, 11, 13, 17, 19, 23, 29, 31, 37, 41].map((w, i) => w + '*q' + i).join(' + ') + ' <= 140\nvalue = ' + [9, 12, 15, 18, 22, 25, 31, 33, 40, 44].map((w, i) => w + '*q' + i).join(' + ') + '\nmaximize value';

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

const read = page => page.evaluate(() => {
  const body = document.getElementById('vbody');
  return {
    badges: [...body.querySelectorAll('.badge')].map(b => b.textContent),
    classes: [...body.querySelectorAll('.badge')].map(b => b.className.replace('badge ', '')),
    head: body.querySelector('h2')?.textContent ?? '',
    sub: body.querySelector('.sub')?.textContent ?? '',
    answers: body.querySelectorAll('ul.ans li').length,
    plotted: /moves/.test(body.textContent),
    notes: [...body.querySelectorAll('ul.notes li')].map(li => li.textContent),
    scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth
  };
});

test('a budget that runs out before any answer says stopped, not no solution, and shows no made-up values', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'budget 20000\n' + KNAP);
    await until(page, async () => (await read(page)).badges[0] === 'stopped', name + ' stopped badge');
    const v = await read(page);
    eq(v.badges, ['stopped', 'unproven'], name);
    eq(v.classes, ['w', 'w'], name);
    eq(v.head, 'Stopped at the budget', name);
    ok(v.sub.includes('Raise the number on the budget line'), name + ' ' + v.sub);
    eq(v.answers, 0, name);
    eq(v.plotted, false, name);
    ok(v.notes.some(t => t.includes('before any answer fit every rule')), name);
    ok(!v.head.includes('No solution'), name);
    eq(v.scroll <= 0, true, name);
  });
});

test('a budget that cuts the search but leaves an answer keeps the normal headline, the answer list and the note', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'budget 500000\n' + KNAP);
    await until(page, async () => (await read(page)).badges[0] === 'optimal', name + ' optimal badge');
    const v = await read(page);
    eq(v.badges, ['optimal', 'unproven'], name);
    eq(v.head, 'Maximum', name);
    eq(v.answers, 10, name);
    eq(v.plotted, true, name);
    ok(v.notes.some(t => t.startsWith('Stopped at the budget on line 1 in the simplex.')), name);
    eq(v.scroll <= 0, true, name);
  });
});

test('an impossible sheet without a budget line still says no solution', async () => {
  await withPages(async (page, name) => {
    await fill(page, 'x + y <= 1\nx + y >= 3\nminimize x');
    await until(page, async () => (await read(page)).badges[0] === 'infeasible', name + ' infeasible badge');
    const v = await read(page);
    eq(v.head, 'No solution', name);
    eq(v.classes[0], 'b', name);
    ok(v.answers > 0, name);
  });
});
