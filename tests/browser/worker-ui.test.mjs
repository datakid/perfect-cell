import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

const FAST = 'x + y = 10\nx - y = 2';
const SLOW = 'minimize ' + Array.from({ length: 59 }, (_, i) => '(1 - v' + i + ')^2 + 100*(v' + (i + 1) + ' - v' + i + '^2)^2').join(' + ') + '\nv0 <= 5';

async function open(browser, url, init) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  return { ctx, page, errors };
}

const HOLD = () => {
  const Real = window.Worker;
  const held = [];
  window.holding = false;
  window.Worker = function (...args) {
    const w = new Real(...args);
    Object.defineProperty(w, 'onmessage', {
      set(f) {
        w.addEventListener('message', ev => {
          if (window.holding && ev.data.type !== 'ready') held.push(() => f(ev));
          else f(ev);
        });
      }
    });
    return w;
  };
  window.release = () => {
    window.holding = false;
    while (held.length) held.shift()();
  };
};

const type = (page, text) => page.evaluate(t => {
  const ed = document.getElementById('ed');
  ed.value = t;
  ed.dispatchEvent(new Event('input'));
}, text);

const answers = page => page.evaluate(() => document.getElementById('vbody').querySelector('.ans')?.textContent ?? '');
const notice = page => page.evaluate(() => { const n = document.getElementById('notice'); return n.hidden ? '' : n.textContent; });

async function until(page, fn, what) {
  for (let i = 0; i < 80; i++) {
    if (await fn()) return;
    await page.waitForTimeout(100);
  }
  ok(false, 'timed out waiting for ' + what);
}

async function withTargets(fn) {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    const targets = [
      ['modules', 'http://127.0.0.1:' + server.address().port + '/index.html'],
      ['dist', pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href]
    ];
    for (const [name, url] of targets) await fn(browser, name, url);
  } finally {
    await browser.close();
    server.close();
  }
}

test('the hosted page and the single file both solve in a background worker and paint the answer', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page, errors } = await open(browser, url);
    await until(page, async () => (await page.evaluate(() => document.getElementById('vbody').textContent)).includes('Maximum'), name + ' first answer');
    eq(page.workers().length, 1, name + ' workers');
    await page.fill('#ed', FAST);
    await until(page, async () => (await answers(page)).includes('6'), name + ' second answer');
    eq(page.workers().length, 1, name + ' still one worker');
    eq(errors, [], name + ' page errors');
    await ctx.close();
  });
});

test('typing stays responsive during a long solve, progress shows after a short delay, and a new edit replaces the solve without a late paint', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page, errors } = await open(browser, url);
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    await page.evaluate(() => {
      window.gaps = [];
      let last = performance.now();
      const tick = () => {
        const now = performance.now();
        window.gaps.push(now - last);
        last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.fill('#ed', SLOW);
    await page.waitForTimeout(150);
    eq(await notice(page), '', name + ' no progress text before the delay');
    await until(page, async () => (await notice(page)).startsWith('Still solving'), name + ' progress text');
    await until(page, async () => /^Still solving… \d+ million work units$/.test(await notice(page)), name + ' work counter');
    await page.type('#ed', '\n# typed while solving', { delay: 20 });
    await page.waitForTimeout(500);
    const worst = await page.evaluate(() => Math.max(...window.gaps));
    ok(worst < 300, name + ' main thread stalled for ' + Math.round(worst) + ' ms');
    await page.fill('#ed', FAST);
    await until(page, async () => (await answers(page)).includes('6') && (await notice(page)) === '', name + ' fast answer after the slow sheet');
    await page.waitForTimeout(1500);
    ok((await answers(page)).includes('6'), name + ' answer still the fast one');
    eq(await notice(page), '', name + ' no leftover banner');
    eq(errors, [], name + ' page errors');
    await ctx.close();
  });
});

test('an edit that breaks the sheet during a solve shows the line error and the cancelled solve never paints', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url);
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    const before = await answers(page);
    await page.fill('#ed', SLOW);
    await until(page, async () => (await notice(page)).startsWith('Still solving'), name + ' progress text');
    await page.fill('#ed', 'x +');
    await until(page, async () => (await notice(page)).startsWith('Line 1'), name + ' line error');
    await page.waitForTimeout(1500);
    ok((await notice(page)).startsWith('Line 1'), name + ' error still shown');
    eq(await answers(page), before, name + ' last good answer kept');
    await ctx.close();
  });
});

test('when a worker cannot start, the page solves on the main thread and says so once', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page, errors } = await open(browser, url, () => {
      window.Worker = function () { throw new Error('blocked'); };
    });
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    eq(page.workers().length, 0, name + ' no worker');
    await page.fill('#ed', FAST);
    await until(page, async () => (await answers(page)).includes('6'), name + ' second answer');
    const notes = await page.evaluate(() => [...document.querySelectorAll('#vbody .notes li')].map(li => li.textContent));
    eq(notes.filter(t => t.includes('Background solving is unavailable')).length, 1, name + ' fallback note');
    eq(errors, [], name + ' page errors');
    await ctx.close();
  });
});

test('picking another unknown re-plots the same answer through the worker', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url);
    await page.fill('#ed', 'a + b = 10\na * b = 21');
    await until(page, async () => (await page.evaluate(() => document.querySelectorAll('#vbody .arow').length)) === 2, name + ' two unknowns');
    const caption = () => page.evaluate(() => document.querySelector('#vbody .plot .cap')?.textContent ?? '');
    await until(page, async () => (await caption()).includes(' as a '), name + ' plot of a');
    await page.click('.arow >> nth=1');
    await until(page, async () => (await caption()).includes(' as b '), name + ' plot of b');
    eq(await page.evaluate(() => document.querySelectorAll('#vbody .arow.on').length), 1);
    await ctx.close();
  });
});

test('a result that arrives while the text has already moved on is not painted as current', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url, HOLD);
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    await page.evaluate(() => { window.holding = true; });
    await type(page, FAST);
    await page.waitForTimeout(400);
    const state = await page.evaluate(() => {
      const ed = document.getElementById('ed');
      ed.value = 'p + q = 10\np - q = 4';
      ed.dispatchEvent(new Event('input'));
      window.release();
      return { stale: document.getElementById('res').classList.contains('stale'), text: document.getElementById('vbody').querySelector('.ans')?.textContent ?? '' };
    });
    eq(state.stale, true, name + ' result column still marked stale');
    ok(!state.text.includes('6'), name + ' the old answer was painted: ' + state.text);
    await until(page, async () => (await answers(page)).includes('7'), name + ' answer for the new text');
    await ctx.close();
  });
});

test('a result of a solve that was cancelled by a broken edit is never painted when it arrives later', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url, HOLD);
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    const before = await answers(page);
    await page.evaluate(() => { window.holding = true; });
    await type(page, FAST);
    await page.waitForTimeout(500);
    await type(page, 'x +');
    await until(page, async () => (await notice(page)).startsWith('Line 1'), name + ' line error');
    await page.evaluate(() => window.release());
    await page.waitForTimeout(300);
    ok((await notice(page)).startsWith('Line 1'), name + ' error banner kept');
    eq(await answers(page), before, name + ' answer unchanged');
    await ctx.close();
  });
});

test('picking an unknown while a solve is running ends with the plot of the picked unknown', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url, HOLD);
    await type(page, 'a + b = 10\na * b = 21');
    await until(page, async () => (await page.evaluate(() => document.querySelectorAll('#vbody .arow').length)) === 2, name + ' two unknowns');
    const caption = () => page.evaluate(() => document.querySelector('#vbody .plot .cap')?.textContent ?? '');
    await until(page, async () => (await caption()).includes(' as a '), name + ' plot of a');
    await page.evaluate(() => { window.holding = true; });
    await type(page, 'a + b = 10\na * b = 21\n# again');
    await page.waitForTimeout(500);
    await page.click('.arow >> nth=1');
    eq(await page.evaluate(() => document.querySelector('#vbody .arow.on')?.dataset.v), '1', name + ' the picked unknown is marked at once');
    await page.evaluate(() => window.release());
    await until(page, async () => (await caption()).includes(' as b '), name + ' plot of b');
    eq(await page.evaluate(() => document.querySelectorAll('#vbody .arow.on').length), 1);
    await ctx.close();
  });
});

test('Copy puts the shown answer on the clipboard', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await type(page, FAST);
    await until(page, async () => (await answers(page)).includes('6'), name + ' answer');
    await page.click('#copyBtn');
    await until(page, async () => (await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))) !== '', name + ' clipboard');
    eq(await page.evaluate(() => navigator.clipboard.readText()), 'x = 6\ny = 4', name);
    await ctx.close();
  });
});

test('the slow notice appears when a solve has been out for a second, before any work is reported, and leaves with the result', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url, HOLD);
    await until(page, async () => (await answers(page)) !== '', name + ' first answer');
    await page.evaluate(() => { window.holding = true; });
    await type(page, FAST);
    await until(page, async () => (await notice(page)) === 'Still solving…', name + ' slow notice');
    await page.evaluate(() => window.release());
    await until(page, async () => (await answers(page)).includes('6') && (await notice(page)) === '', name + ' answer and no notice');
    await ctx.close();
  });
});

test('Copy gives the answer on screen even when the text has just changed and is not solved yet', async () => {
  await withTargets(async (browser, name, url) => {
    const { ctx, page } = await open(browser, url);
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await type(page, FAST);
    await until(page, async () => (await answers(page)).includes('6'), name + ' answer');
    await page.evaluate(() => {
      const ed = document.getElementById('ed');
      ed.value = 'p + q = 10\np - q = 4';
      ed.dispatchEvent(new Event('input'));
      document.getElementById('copyBtn').click();
    });
    await until(page, async () => (await page.evaluate(() => navigator.clipboard.readText().catch(() => ''))) !== '', name + ' clipboard');
    eq(await page.evaluate(() => navigator.clipboard.readText()), 'x = 6\ny = 4', name);
    await ctx.close();
  });
});
