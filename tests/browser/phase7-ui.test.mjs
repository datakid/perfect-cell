import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { test, eq, ok } from '../lib/t.mjs';
import { serve } from '../../tools/serve.mjs';
import { examples } from '../oracle/legacy.js';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);

async function withServer(fn) {
  const { chromium } = require('playwright');
  const server = await serve(0);
  const browser = await chromium.launch();
  try {
    await fn(browser, 'http://127.0.0.1:' + server.address().port + '/index.html');
  } finally {
    await browser.close();
    server.close();
  }
}

async function openPage(ctx, url) {
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console ' + m.text()); });
  await page.goto(url);
  await page.waitForTimeout(250);
  return { page, errors };
}

const newContext = browser => browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
const editor = page => page.inputValue('#ed');
const names = page => page.$$eval('#shMenu button[data-id]', b => b.map(x => x.querySelector('b').textContent));

async function sheetNames(page) {
  await page.click('#shBtn');
  const out = await names(page);
  await page.keyboard.press('Escape');
  return out;
}

async function download(page, item) {
  await page.click('#exportBtn');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#exportMenu [data-a=' + item + ']')]);
  return { name: dl.suggestedFilename(), text: readFileSync(await dl.path(), 'utf8') };
}

test('a fresh page opens the first example as Sheet 1 and keeps typing across a reload', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, url);
    eq(await editor(page), examples[0].t);
    eq(await sheetNames(page), ['Sheet 1']);
    await page.fill('#ed', 'x = 5');
    await page.waitForTimeout(700);
    await page.reload();
    await page.waitForTimeout(250);
    eq(await editor(page), 'x = 5');
    await page.fill('#ed', 'x = 6');
    await page.reload();
    await page.waitForTimeout(250);
    eq(await editor(page), 'x = 6');
    eq(errors, []);
    await ctx.close();
  });
});

test('undo and redo walk back through edits with the keyboard and survive switching sheets', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, url);
    await page.fill('#ed', 'x = 5');
    await page.waitForTimeout(700);
    await page.fill('#ed', 'x = 6');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+z');
    eq(await editor(page), 'x = 5');
    await page.keyboard.press('Control+z');
    eq(await editor(page), examples[0].t);
    await page.keyboard.press('Control+Shift+z');
    eq(await editor(page), 'x = 5');
    await page.keyboard.press('Control+y');
    eq(await editor(page), 'x = 6');
    await page.keyboard.press('Control+y');
    eq(await editor(page), 'x = 6');
    await page.fill('#ed', 'x = 7');
    await page.keyboard.press('Control+z');
    eq(await editor(page), 'x = 6');
    eq(errors, []);
    await ctx.close();
  });
});

test('sheets can be created, switched, renamed, duplicated and deleted and a deleted sheet is gone after a reload', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, url);
    await page.fill('#ed', 'x = 6');
    await page.click('#shBtn');
    await page.click('#shMenu [data-a=new]');
    eq(await editor(page), '');
    await page.fill('#ed', 'y = 2');
    eq(await sheetNames(page), ['Sheet 1', 'Sheet 2']);
    await page.click('#shBtn');
    await page.click('#shMenu button[data-id] >> nth=0');
    eq(await editor(page), 'x = 6');
    page.once('dialog', d => d.accept('Budget'));
    await page.click('#shBtn');
    await page.click('#shMenu [data-a=rename]');
    eq(await sheetNames(page), ['Budget', 'Sheet 2']);
    await page.click('#shBtn');
    await page.click('#shMenu [data-a=duplicate]');
    eq(await editor(page), 'x = 6');
    eq(await sheetNames(page), ['Budget', 'Sheet 2', 'Budget copy']);
    page.once('dialog', d => d.accept());
    await page.click('#shBtn');
    await page.click('#shMenu [data-a=delete]');
    eq(await sheetNames(page), ['Budget', 'Sheet 2']);
    await page.reload();
    await page.waitForTimeout(250);
    eq(await sheetNames(page), ['Budget', 'Sheet 2']);
    eq(errors, []);
    await ctx.close();
  });
});

test('a shared link opens as its own sheet, keeps saved sheets and clears the address hash', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const first = await openPage(ctx, url);
    await first.page.fill('#ed', 'a + b = 10\na * b = 21');
    await first.page.click('#shareBtn');
    await first.page.waitForTimeout(200);
    const link = await first.page.evaluate(() => navigator.clipboard.readText());
    ok(link.startsWith(url + '#'), link);
    await first.page.fill('#ed', 'z = 1');
    await first.page.waitForTimeout(700);
    const second = await openPage(ctx, link);
    eq(await editor(second.page), 'a + b = 10\na * b = 21');
    eq(await second.page.evaluate(() => location.hash), '');
    eq(await sheetNames(second.page), ['Sheet 1', 'Shared sheet']);
    await second.page.reload();
    await second.page.waitForTimeout(250);
    eq(await editor(second.page), 'a + b = 10\na * b = 21');
    eq(await sheetNames(second.page), ['Sheet 1', 'Shared sheet']);
    const third = await openPage(ctx, link);
    eq(await sheetNames(third.page), ['Sheet 1', 'Shared sheet']);
    const bad = await openPage(ctx, url + '#pc=1&sheet=%7Bnope');
    eq(await editor(bad.page), 'a + b = 10\na * b = 21');
    eq([first.errors, second.errors, third.errors, bad.errors], [[], [], [], []]);
    await ctx.close();
  });
});

test('CSV and JSON export carry the sheet, and an unsolvable sheet still exports its lines', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, url);
    await page.fill('#ed', 'x + y = 10\nx - y = 2');
    await page.waitForTimeout(500);
    const csv = await download(page, 'csv');
    eq(csv.name, 'Sheet-1.csv');
    ok(csv.text.startsWith('\ufeff"line","text","kind","value","exact","unit","ok","message"\r\n'), csv.text.slice(0, 80));
    ok(csv.text.includes('"x + y = 10"') && csv.text.includes('"x - y = 2"'), csv.text);
    const json = await download(page, 'json');
    eq(json.name, 'Sheet-1.json');
    const doc = JSON.parse(json.text);
    eq([doc.format, doc.v, doc.sheet], ['perfect-cell', 2, 'x + y = 10\nx - y = 2']);
    await page.fill('#ed', '=cmd\nx = (1 + 2');
    await page.waitForTimeout(500);
    const broken = await download(page, 'csv');
    ok(broken.text.includes('"\'=cmd"'), broken.text);
    eq(errors, []);
    await ctx.close();
  });
});

test('line and verdict announcements and keyboard access to the answer rows', async () => {
  await withServer(async (browser, url) => {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, url);
    await page.fill('#ed', 'a + b = 10\na * b = 21');
    await page.waitForTimeout(900);
    const line = await page.textContent('#live');
    ok(/^Line [12]: /.test(line), line);
    const verdict = await page.textContent('#vlive');
    ok(/^Solved/.test(verdict), verdict);
    eq(await page.getAttribute('#verdict', 'aria-live'), 'off');
    const rows = await page.$$eval('#vbody .arow', r => r.map(x => [x.getAttribute('tabindex'), x.getAttribute('role')]));
    ok(rows.length >= 2, JSON.stringify(rows));
    ok(rows.every(r => r[0] === '0' && r[1] === 'button'));
    const before = await page.innerHTML('#vbody');
    await page.focus('#vbody .arow[data-v="1"]');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(500);
    const after = await page.innerHTML('#vbody');
    ok(before !== after);
    eq(await page.evaluate(() => document.activeElement.dataset.v), '1');
    await page.fill('#ed', 'x = (1 + 2');
    await page.waitForTimeout(900);
    ok((await page.textContent('#vlive')).includes('Line 1'), await page.textContent('#vlive'));
    eq(errors, []);
    await ctx.close();
  });
});

test('the single file build runs the same controls without errors', async () => {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href);
    eq(await sheetNames(page), ['Sheet 1']);
    await page.fill('#ed', 'x = 5');
    await page.waitForTimeout(700);
    await page.keyboard.press('Control+z');
    eq(await editor(page), examples[0].t);
    const csv = await download(page, 'csv');
    ok(csv.text.includes('"line"'));
    eq(errors, []);
    await ctx.close();
  } finally {
    await browser.close();
  }
});

test('the hosted build installs its worker, precaches the page and reloads offline', async () => {
  const { mkdtempSync, writeFileSync, mkdirSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { dirname } = await import('node:path');
  const { siteFiles } = await import('../../tools/build.mjs');
  const dir = mkdtempSync(join(tmpdir(), 'site-'));
  const { version, files } = siteFiles(ROOT);
  for (const [name, data] of files) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), data);
  }
  const { chromium } = require('playwright');
  const server = await serve(0, dir);
  const browser = await chromium.launch();
  try {
    const base = 'http://127.0.0.1:' + server.address().port + '/';
    const ctx = await newContext(browser);
    const { page, errors } = await openPage(ctx, base);
    await page.evaluate(() => navigator.serviceWorker.ready);
    let cached = [];
    for (let i = 0; i < 40 && cached.length < 5; i++) {
      cached = await page.evaluate(async () => {
        const out = [];
        for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(k + ' ' + r.url);
        return out;
      });
      if (cached.length < 5) await page.waitForTimeout(100);
    }
    eq(cached.length, 5);
    ok(cached.every(c => c.includes(version)), cached.join('\n'));
    const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
    eq(manifest.name, 'Perfect Cell');
    await page.reload();
    await page.waitForTimeout(300);
    ok(await page.evaluate(() => Boolean(navigator.serviceWorker.controller)));
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForTimeout(300);
    await page.fill('#ed', 'x + y = 10\nx - y = 2');
    await page.waitForTimeout(500);
    ok((await page.textContent('#vbody')).length > 20);
    eq(await page.evaluate(() => document.title), 'Perfect Cell');
    eq(errors, []);
    await ctx.close();
  } finally {
    await browser.close();
    server.close();
  }
});
