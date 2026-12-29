import { createRequire } from 'node:module';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';

const require = createRequire(import.meta.url);
const RULES = 'price = 12\ncost = 7\nprofit = (price - cost) * units\nunits <= 500\nunits >= 0\nunits <= 400\nmaximize profit';
const CONFLICT = 'x >= 5\nx <= 3\nmaximize x';
const BROKEN = CONFLICT + '\na = 3 +';

async function withPage(width, fn) {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width, height: 1100 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    await page.goto('http://127.0.0.1:' + server.address().port + '/dist/perfect-cell.html');
    await fn(page);
  } finally {
    await browser.close();
    server.close();
  }
}

async function type(page, text) {
  await page.fill('#ed', text);
  await page.waitForTimeout(900);
}

const faint = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  const paint = (color, alpha) => {
    g.globalAlpha = alpha;
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
  };
  const light = () => Array.from(g.getImageData(0, 0, 1, 1).data.slice(0, 3))
    .map(v => v / 255)
    .map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
    .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
  const out = [];
  for (const el of document.querySelectorAll('body *')) {
    if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) continue;
    if (el.closest('.sr, script, style, [hidden], .menu:not(.open), dialog:not([open]), .toast:not(.on)')) continue;
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height) continue;
    const chain = [];
    for (let e = el; e; e = e.parentElement) chain.unshift(e);
    let alpha = 1;
    paint('#fff', 1);
    for (const e of chain) {
      const style = getComputedStyle(e);
      alpha *= Number(style.opacity);
      paint(style.backgroundColor, alpha);
      const layer = getComputedStyle(e, '::before');
      if (layer.content !== 'none' && layer.position === 'absolute' && layer.zIndex === '-1') paint(layer.backgroundColor, alpha);
    }
    const back = light();
    const style = getComputedStyle(el);
    const color = el.namespaceURI.endsWith('svg') ? style.fill : style.color;
    if (color === 'rgba(0, 0, 0, 0)' || !alpha) continue;
    paint(color, alpha);
    const front = light();
    const ratio = (Math.max(front, back) + 0.05) / (Math.min(front, back) + 0.05);
    if (ratio < 4.5) out.push(el.tagName + '.' + el.getAttribute('class') + ' ' + ratio.toFixed(2) + ' ' + el.textContent.trim().slice(0, 20));
  }
  return out;
};

test('text keeps 4.5 to 1 in every theme and style, out-of-date answers included', () => withPage(1200, async page => {
  const bad = [];
  for (const theme of ['light', 'dark']) {
    for (const skin of ['sharp', 'soft']) {
      await page.evaluate(([t, s]) => {
        localStorage.setItem('pc.theme', t);
        localStorage.setItem('pc.skin', s);
      }, [theme, skin]);
      await page.reload();
      for (const sheet of [RULES, CONFLICT, BROKEN, 'maximise x\nx <= 4 ;;']) {
        await type(page, sheet);
        bad.push(...(await page.evaluate(faint)).map(m => theme + ' ' + skin + ' ' + m));
      }
    }
  }
  eq(bad.length, 0, bad.slice(0, 6).join(' | '));
}));

test('a result is reached, walked and copied from the keyboard', () => withPage(1200, async page => {
  await type(page, RULES);
  eq(await page.locator('#res [data-c][tabindex], #res [data-c][role], #res [data-c][aria-label]').count(), 0);
  eq(await page.getAttribute('#res', 'tabindex'), '0');
  await page.focus('#ed');
  await page.keyboard.press('Tab');
  const at = () => page.evaluate(() => [...document.querySelectorAll('#res [data-c]')].indexOf(document.activeElement));
  for (let i = 0; i < 6 && (await at()) < 0; i++) await page.keyboard.press('Tab');
  eq(await at(), 0);
  eq(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Copy 12, line 1');
  await page.keyboard.press('ArrowDown');
  eq(await at(), 1);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  eq(await page.evaluate(() => navigator.clipboard.readText()), '7');
  await page.evaluate(() => {
    const res = document.querySelector('#res');
    res.innerHTML = res.innerHTML;
  });
  await page.waitForTimeout(100);
  eq(await at(), 1);
  await page.keyboard.press('Shift+Tab');
  await page.waitForTimeout(100);
  eq(await page.evaluate(() => document.activeElement.id), 'ed');
  eq(await page.locator('#res [data-c][tabindex]').count(), 0);
  await page.click('#res [data-c] >> nth=0');
  await page.waitForTimeout(100);
  eq(await page.locator('#res [data-c][tabindex]').count(), 0);
}));

test('moving to a conflicting line says that it conflicts', () => withPage(1200, async page => {
  await type(page, CONFLICT);
  await page.click('#ed');
  await page.evaluate(() => document.querySelector('#ed').setSelectionRange(0, 0));
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(600);
  const said = await page.textContent('#live');
  ok(said.startsWith('Line 1:') && said.includes('conflict'), said);
}));

test('the spec dialog has a name', () => withPage(1200, async page => {
  ok((await page.getAttribute('#spec', 'aria-label')) || (await page.getAttribute('#spec', 'aria-labelledby')), 'no name');
}));

test('the plot has a text alternative with its key values', () => withPage(1200, async page => {
  await type(page, RULES);
  const label = await page.textContent('#plottext');
  ok(label.includes('Lowest') && label.includes('highest'), label);
}));

test('at 768 the plot is no wider than 480 and nothing passes the page edge', () => withPage(768, async page => {
  await type(page, RULES);
  const size = await page.evaluate(() => ({ plot: document.querySelector('.plot svg').getBoundingClientRect().width, page: document.documentElement.scrollWidth }));
  ok(size.plot <= 480, String(size.plot));
  eq(size.page, 768);
}));

test('every menu opens under its own button at 390, 768 and 900', async () => {
  for (const width of [390, 768, 900]) {
    await withPage(width, async page => {
      for (const [button, menu] of [['#exBtn', '#exMenu'], ['#shBtn', '#shMenu'], ['#exportBtn', '#exportMenu']]) {
        await page.click(button);
        await page.waitForTimeout(150);
        const [b, m] = await page.evaluate(ids => ids.map(id => document.querySelector(id).getBoundingClientRect()).map(r => [r.left, r.right]), [button, menu]);
        ok(m[0] < b[1] && m[1] > b[0] && m[0] >= 0 && m[1] <= width, width + ' ' + menu + ' ' + m.join('-') + ' button ' + b.join('-'));
        await page.keyboard.press('Escape');
        await page.waitForTimeout(100);
      }
    });
  }
});
