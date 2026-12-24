import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { test, eq, ok } from '../lib/t.mjs';

const ROOT = join(new URL('.', import.meta.url).pathname, '..', '..');
const require = createRequire(import.meta.url);
const PAGE = pathToFileURL(join(ROOT, 'dist', 'perfect-cell.html')).href;

async function open(hash, prepare, check) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext();
    if (prepare) await context.addInitScript(prepare);
    const page = await context.newPage();
    await page.goto(PAGE + hash);
    await page.waitForTimeout(900);
    await check(page);
  } finally {
    await browser.close();
  }
}

const full = () => {
  const sheets = Array.from({ length: 50 }, (_, i) => ({ id: 's' + i, name: 'S' + i, text: 'v = ' + i, updated: 1 }));
  localStorage.setItem('pc.sheets', JSON.stringify({ v: 1, active: 's0', sheets }));
};

test('a link that finds no room keeps its address and says why', () => open('#pc=1&sheet=%22shared%22', full, async page => {
  eq(await page.evaluate(() => location.hash), '#pc=1&sheet=%22shared%22');
  ok((await page.textContent('#toast')).startsWith('Up to 50 sheets'));
}));

test('an export made while solving says it holds the last solved sheet', () => open('', null, async page => {
  const toast = await page.evaluate(() => {
    const ed = document.getElementById('ed');
    ed.value = 'x = 41';
    ed.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('exportBtn').click();
    document.querySelector('#exportMenu button[data-a="csv"]').click();
    return document.getElementById('toast').textContent;
  });
  eq(toast, 'Still solving: this holds the last solved sheet');
}));

test('browser printing puts every line and the verdict on paper', () => open('', null, async page => {
  await page.fill('#ed', Array.from({ length: 60 }, (_, i) => 'v' + i + ' = ' + i).join('\n'));
  await page.waitForTimeout(900);
  const paper = await page.evaluate(() => {
    window.dispatchEvent(new Event('beforeprint'));
    const root = document.getElementById('pcPrint').shadowRoot;
    const seen = { rows: root.querySelectorAll('tr').length, last: root.querySelector('tr:last-child').textContent, verdict: root.querySelector('h2') !== null };
    window.dispatchEvent(new Event('afterprint'));
    seen.left = document.getElementById('pcPrint') !== null;
    return seen;
  });
  eq(paper, { rows: 60, last: '60v59 = 5959', verdict: true, left: false });
}));
