import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

const read = () => {
  const q = id => document.getElementById(id);
  return {
    nums: [...q('nums').children].map(d => [d.className.replace(/\bon\b/, '').trim(), d.textContent]),
    hl: [...q('hl').children].map(d => d.innerHTML),
    res: [...q('res').children].map(d => d.textContent),
    notes: [...q('vbody').querySelectorAll('.notes li')].map(li => li.textContent),
    stat: ([...q('vbody').querySelectorAll('.stat')].find(d => /unknown/.test(d.textContent)) || { textContent: '' }).textContent,
    notice: [q('notice').hidden, q('notice').textContent]
  };
};

async function drive(browser, url, text) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(url);
  await page.fill('#ed', text);
  await page.waitForTimeout(350);
  await page.waitForFunction(() => {
    const n = document.getElementById('notice');
    return n.hidden ? !document.getElementById('res').classList.contains('stale') : !n.textContent.startsWith('Still');
  });
  const state = await page.evaluate(read);
  const box = await page.evaluate(() => ['ed', 'hl', 'nums', 'res'].map(id => { const r = document.getElementById(id).getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
  await ctx.close();
  return { state, box, errors };
}

test('warnings and infos show in the gutter, the editor and the result column on dist and modules', async () => {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    const urls = [pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href, 'http://127.0.0.1:' + server.address().port + '/index.html'];
    for (const url of urls) {
      const typo = await drive(browser, url, 'price = 10\nprofit = pirce * 3\nmaximize profit\nprofit <= 100');
      eq(typo.errors, []);
      eq(typo.state.nums, [['', '1'], ['wn', '2'], ['', '3'], ['', '4']]);
      ok(typo.state.hl[1].includes('<span class="wy">pirce</span>'), typo.state.hl[1]);
      ok(typo.state.res[1].endsWith(' · pirce appears only once'), typo.state.res[1]);
      eq(typo.state.res[0].includes('appears'), false);
      eq(typo.state.notice[0], true);

      const strict = await drive(browser, url, 'x is more than 1\nminimize x');
      ok(strict.state.hl[0].includes('<span class="dt">'), strict.state.hl[0]);
      eq(strict.state.notes.some(n => /treated as/.test(n)), false);

      const whole = await drive(browser, url, 'x is whole\nx > 3\nminimize x');
      ok(whole.state.notes.includes('Strict < and > on whole numbers are tightened: “x > 3” is read as “x ≥ 4”.'), JSON.stringify(whole.state.notes));

      const listed = await drive(browser, url, 'x in {1, 3, 7, 12}\nmaximize x\nx <= 10');
      ok(/ · 1 rule ·/.test(listed.state.stat), listed.state.stat);
      eq(strict.state.nums.map(n => n[0]), ['', '']);

      const both = await drive(browser, url, 'cost = $5 + 3\ntotal = cost * 3');
      ok(both.state.hl[0].includes('<span class="wy">$</span>'), both.state.hl[0]);
      ok(both.state.res[0].includes('Currency symbol ignored: it needs a number beside it and no plain amounts mixed in'));
      eq(both.state.nums[0], ['wn', '1']);

      const bad = await drive(browser, url, 'x = (1 + 2\ny = q');
      eq(bad.state.nums[0][0], 'er');
      ok(bad.state.res[0].includes('Missing )'), bad.state.res[0]);
      eq(bad.state.notice[0], false);
      ok(bad.state.notice[1].startsWith('Line 1: Missing )'), bad.state.notice[1]);

      const plain = await drive(browser, url, 'x + y = 10\nx - y = 2');
      eq(plain.state.nums.map(n => n[0]), ['', '']);
      eq(plain.state.hl.join('').includes('class="wy"') || plain.state.hl.join('').includes('class="dt"'), false);
      eq(plain.box.every(b => b[0] > 0 && b[1] > 0), true);
    }
  } finally {
    await browser.close();
    server.close();
  }
});
