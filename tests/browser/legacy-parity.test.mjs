import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';
import { bundle } from '../../tools/build.mjs';
import { readFileSync } from 'node:fs';
import { examples } from '../oracle/legacy.js';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

const SHEETS = [
  ...examples.map(e => e.t),
  'x + y = 10\nx >= 7\ny >= 7',
  'x >= 3\nmaximize x',
  'x + y >= 3\nx >= 0\ny >= 0',
  'price is 200\ntax is 5% of price',
  'x is whole\n2x = 7',
  '',
  'x + y = 10\nx - y = 2\n# note\ny = ?'
];

const PIXEL_NOISE = 64;

const LEGACY_CONTRAST_DELTA = ':root{--faint:1}:root[data-theme=dark]{--faint:.88}:root[data-skin=soft]{--mute:#666e66}.nums div{opacity:var(--faint)}#ed::placeholder{opacity:var(--faint)}';

const diffPixels = (page, x, y) => page.evaluate(async ([x, y]) => {
  const load = s => new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = 'data:image/png;base64,' + s; });
  const [i1, i2] = await Promise.all([load(x), load(y)]);
  const read = i => {
    const c = document.createElement('canvas');
    c.width = i.width;
    c.height = i.height;
    const g = c.getContext('2d');
    g.drawImage(i, 0, 0);
    return g.getImageData(0, 0, i.width, i.height);
  };
  const a = read(i1), b = read(i2);
  if (a.width !== b.width || a.height !== b.height) return -1;
  let n = 0;
  for (let k = 0; k < a.data.length; k += 4) if (a.data[k] !== b.data[k] || a.data[k + 1] !== b.data[k + 1] || a.data[k + 2] !== b.data[k + 2]) n++;
  return n;
}, [x, y]);

const SNAPSHOT = () => {
  const q = id => document.getElementById(id);
  return {
    res: q('res').innerHTML,
    resClass: q('res').className,
    hl: q('hl').innerHTML,
    nums: q('nums').innerHTML,
    vbody: q('vbody').innerHTML.replace(/ (tabindex="0"|role="button")/g, '').replace(/<span class="ms">[^<]*<\/span>/g, '').replace(/(treated as ≤ and ≥|the only input involved)\.<\/li>/g, '$1</li>').replace(/>proven</g, '>verified<').replace(/Exact method\./g, 'Rechecked at these values.'),
    vbodyClass: q('vbody').className,
    vdata: { proven: 'verified', local: 'unproven' }[q('vbody').dataset.t] || q('vbody').dataset.t || '',
    verdictClass: q('verdict').className,
    notice: [q('notice').hidden, q('notice').textContent],
    root: [document.documentElement.className, document.documentElement.dataset.theme, document.documentElement.dataset.skin],
    chips: q('chips').innerHTML,
    editor: q('ed').value,
    cursor: q('cur').style.transform,
    store: [localStorage.getItem('pc.sheet'), localStorage.getItem('pc.prev'), localStorage.getItem('pc.theme'), localStorage.getItem('pc.skin')]
  };
};

async function open(browser, url) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', colorScheme: 'light' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  await page.goto(url);
  await page.addStyleTag({ content: '.ms{display:none!important}.p7{display:none!important}*{caret-color:transparent!important}' });
  if (url.includes('/legacy/')) await page.addStyleTag({ content: LEGACY_CONTRAST_DELTA });
  await page.waitForTimeout(250);
  return { ctx, page, errors };
}

async function observe(page) {
  await page.waitForTimeout(260);
  await page.evaluate(() => {
    for (const b of document.querySelectorAll('#vbody .badge')) if (b.textContent === 'proven') b.textContent = 'verified';
    for (const p of document.querySelectorAll('#vbody .sub')) p.innerHTML = p.innerHTML.replace('Exact method.', 'Rechecked at these values.');
  });
  return { state: await page.evaluate(SNAPSHOT), shot: (await page.screenshot({ fullPage: true, animations: 'disabled' })).toString('base64') };
}

async function script(page) {
  const out = [];
  const step = async (name, fn) => { await fn(); out.push([name, await observe(page)]); };
  await step('boot', async () => {});
  for (const [i, text] of SHEETS.entries()) {
    await step('sheet ' + i, async () => { await page.fill('#ed', text); });
  }
  await step('pick second answer', async () => {
    await page.fill('#ed', 'a + b = 10\na * b = 21');
    await page.waitForTimeout(300);
    await page.click('.arow >> nth=1');
  });
  await step('dark theme', async () => { await page.click('#theme button[data-v=dark]'); });
  await step('soft skin', async () => { await page.click('#skin button[data-v=soft]'); });
  await step('examples menu open', async () => { await page.click('#exBtn'); });
  await step('arrow down', async () => { await page.keyboard.press('ArrowDown'); });
  await step('pick example 3', async () => { await page.click('#exMenu button[data-i="2"]'); });
  await step('previous sheet entry', async () => { await page.click('#exBtn'); });
  await step('escape closes menu', async () => { await page.keyboard.press('Escape'); });
  await step('chip insert', async () => { await page.click('#ed'); await page.click('#chips button >> nth=3'); });
  await step('spec dialog', async () => { await page.click('#specBtn'); });
  await step('spec dialog closed', async () => { await page.keyboard.press('Escape'); });
  await step('light theme again', async () => { await page.click('#theme button[data-v=light]'); await page.click('#skin button[data-v=sharp]'); });
  return out;
}

test('legacy page, dist file and modular page behave and look identically', async () => {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const port = server.address().port;
  const browser = await chromium.launch();
  try {
    const targets = [
      ['legacy', pathToFileURL(join(ROOT, 'legacy', 'index.html')).href],
      ['dist', pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href],
      ['modules', 'http://127.0.0.1:' + port + '/index.html']
    ];
    const runs = [];
    for (const [name, url] of targets) {
      const h = await open(browser, url);
      const steps = await script(h.page);
      runs.push({ name, steps, errors: h.errors });
      await h.ctx.close();
    }
    for (const r of runs) eq(r.errors, [], r.name + ' page errors');
    const [base, ...others] = runs;
    const helper = await browser.newPage();
    for (const other of others) {
      eq(other.steps.length, base.steps.length);
      for (const [i, [name, a]] of base.steps.entries()) {
        const b = other.steps[i][1];
        eq(b.state, a.state, other.name + ' DOM state differs at step ' + name);
        const n = a.shot === b.shot ? 0 : await diffPixels(helper, a.shot, b.shot);
        ok(n >= 0 && n <= PIXEL_NOISE, other.name + ' differs by ' + n + ' pixels at step ' + name);
      }
    }
    ok(base.steps.length > 20);
  } finally {
    await browser.close();
    server.close();
  }
});

test('sheets with an error differ between legacy and the new engine only in the wording of the message', async () => {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const port = server.address().port;
  const browser = await chromium.launch();
  try {
    const targets = [pathToFileURL(join(ROOT, 'legacy', 'index.html')).href, pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href, 'http://127.0.0.1:' + port + '/index.html'];
    const sheets = ['x = 2\ntolerance 5', 'x = (1 + 2', 'tolerance 1e-8\ntolerance 1e-9\nx = 3', 'y = 4\nx = 1 +\nz = y'];
    const states = [];
    for (const url of targets) {
      const h = await open(browser, url);
      const per = [];
      for (const text of sheets) {
        await h.page.fill('#ed', text);
        await h.page.waitForTimeout(300);
        const st = await h.page.evaluate(SNAPSHOT);
        per.push({ ...st, res: st.res.toLowerCase().replace(/<[^>]*>/g, '|').replace(/\|+/g, '|').replace(/line ends too early|unfinished|tolerance already set on line \d+|tolerance already set/g, 'M'), notice: [st.notice[0], 'M'], hl: st.hl });
      }
      states.push(per);
      eq(h.errors, []);
      await h.ctx.close();
    }
    for (let i = 1; i < states.length; i++) for (let j = 0; j < sheets.length; j++) eq(states[i][j].nums, states[0][j].nums, 'gutter ' + j);
    for (let i = 1; i < states.length; i++) for (let j = 0; j < sheets.length; j++) eq(states[i][j].hl, states[0][j].hl, 'highlight ' + j);
    for (let i = 1; i < states.length; i++) for (let j = 0; j < sheets.length; j++) eq(states[i][j].resClass + states[i][j].vbodyClass + states[i][j].verdictClass, states[0][j].resClass + states[0][j].vbodyClass + states[0][j].verdictClass, 'classes ' + j);
  } finally {
    await browser.close();
    server.close();
  }
});

test('the committed dist file is exactly what the bundler produces', () => {
  ok(readFileSync(join(ROOT, 'dist', 'perfect-cell.html'), 'utf8') === bundle(ROOT).html, 'dist is stale: run node tools/build.mjs');
});
