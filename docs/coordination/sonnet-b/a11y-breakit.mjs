import { createRequire } from 'node:module';
const require = createRequire('/home/claude/perfect-cell/package.json');
const { chromium } = require('playwright');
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


const names = Array.from({ length: 41 }, (_, i) => 'v' + i);
const sheets = {
  empty: '',
  comments: '# only a note\n# another',
  blankLines: '\n\n\nx = 1\n\n',
  typo: 'maximise x\nx <= 4 ;;',
  brokenFirst: 'a = 3 +\nb = 2',
  divideZero: 'a = 1 / 0\nb = a + 1',
  infeasible: 'x >= 5\nx <= 3\nmaximize x',
  unbounded: 'maximize x\nx >= 0',
  ties: 'maximize x + y\nx + y <= 4\nx >= 0\ny >= 0',
  degenerate: 'x + y = 2\n2x + 2y = 4\nx + y = 2\nmaximize x\nx <= 2\ny >= 0',
  decimals: 'p = 0.1 + 0.2\nq = p * 1000000000000000\nx = q / 3',
  whole: '3x + 5y <= 17\nx, y are whole\nx >= 0\ny >= 0\nmaximize 2x + 3y',
  forty: names.map(n => n + ' >= 0\n' + n + ' <= 3').join('\n') + '\nmaximize ' + names.join(' + '),
  twoRoots: 'x^2 = 4\nx between -5 and 5',
  dates: 'start = date(2026, 1, 31)\nend = start + 45\ngap = end - start',
  units: 'd = 5 km\nt = 2 h\nv = d / t',
  longName: 'the_total_cost_of_every_item_in_the_whole_warehouse_this_year = 123456789012\ny = the_total_cost_of_every_item_in_the_whole_warehouse_this_year * 2',
  curve: 'y = (x - 2)^2 + 1\nminimize y\nx between -5 and 5',
};
const browser = await chromium.launch();
const open = async path => {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 }, reducedMotion: 'reduce', permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('file://' + path);
  return { page, errors };
};
const look = async page => page.evaluate(() => ({
  res: document.querySelector('#res').innerHTML,
  vbody: document.querySelector('#vbody').innerHTML.replace(/<span class="ms">[^<]*<\/span>/g, '').replace(/· [\d,]+ ms|\d+ ms/g, ''),
  head: (document.querySelector('#vbody h2') || {}).textContent || '',
}));
const trees = { orig: await open('/tmp/orig.html'), trunk: await open('/tmp/trunk.html'), mine: await open('/home/claude/perfect-cell/dist/perfect-cell.html') };
let problems = 0;
for (const [name, text] of Object.entries(sheets)) {
  const seen = {};
  for (const [tree, t] of Object.entries(trees)) {
    await t.page.fill('#ed', '');
    await t.page.waitForTimeout(250);
    await t.page.fill('#ed', text);
    await t.page.waitForTimeout(1100);
    seen[tree] = await look(t.page);
  }
  const page = trees.mine.page;
  const bad = [];
  if (seen.mine.res !== seen.trunk.res) bad.push('result column differs from trunk');
  if (seen.mine.vbody !== seen.trunk.vbody) bad.push('verdict differs from trunk');
  const low = await page.evaluate(faint);
  if (low.length) bad.push('contrast ' + low.slice(0, 3).join('; '));
  const told = await page.textContent('#plottext');
  const hasPlot = await page.locator('#vbody .plot svg').count();
  if (!!told !== !!hasPlot || /NaN|undefined|Infinity/.test(told)) bad.push('plot text: ' + told);
  const count = await page.locator('#res [data-c]').count();
  if (count) {
    await page.focus('#ed');
    await page.keyboard.press('Tab');
    const at = () => page.evaluate(() => [...document.querySelectorAll('#res [data-c]')].indexOf(document.activeElement));
    for (let i = 0; i < 8 && (await at()) < 0; i++) await page.keyboard.press('Tab');
    if ((await at()) !== 0) bad.push('Tab does not reach the first value');
    else {
      await page.keyboard.press('End');
      if ((await at()) !== count - 1) bad.push('End goes to ' + (await at()) + ' of ' + count);
      await page.keyboard.press('Home');
      const want = await page.evaluate(() => String(+(+document.querySelector('#res [data-c]').dataset.c).toPrecision(12)));
      await page.keyboard.press('Space');
      await page.waitForTimeout(120);
      const got = await page.evaluate(() => navigator.clipboard.readText());
      if (got !== want) bad.push('copied ' + got + ' not ' + want);
      await page.keyboard.press('Shift+Tab');
      await page.waitForTimeout(80);
      if ((await page.locator('#res [data-c][tabindex]').count()) !== 0) bad.push('attributes left behind');
    }
  }
  if (trees.mine.errors.length) bad.push('page error ' + trees.mine.errors.splice(0).join('; '));
  problems += bad.length;
  console.log([name, 'orig: ' + (seen.orig.head || '-'), 'trunk: ' + (seen.trunk.head || '-'), 'mine: ' + (seen.mine.head || '-'), 'values ' + count, bad.join(' / ') || 'ok'].join(' | '));
}
const page = trees.mine.page;
await page.fill('#ed', sheets.ties);
await page.waitForTimeout(900);
const focused = () => page.evaluate(() => {
  const a = document.activeElement;
  return a === document.body ? 'body' : (a.id || a.getAttribute('data-v') || a.textContent.trim().slice(0, 16) || a.tagName);
});
await page.focus('#exBtn');
const order = [await focused()];
for (let i = 0; i < 45; i++) {
  await page.keyboard.press('Tab');
  order.push(await focused());
  if (order.at(-1) === 'body') break;
}
console.log('TAB ORDER', order.join(' > '));
console.log('UNREACHED', JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('button, .arow, [role=button]')]
  .filter(el => el.getBoundingClientRect().width && !el.closest('.menu:not(.open), dialog:not([open])') && el.tabIndex < 0)
  .map(el => el.id || el.textContent.trim().slice(0, 20)))));
for (const [button, menu] of [['#exBtn', '#exMenu'], ['#shBtn', '#shMenu'], ['#exportBtn', '#exportMenu']]) {
  await page.focus(button);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(100);
  const inside = await page.evaluate(m => document.querySelector(m).contains(document.activeElement), menu);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  console.log('MENU', button, 'arrow enters', inside, 'focus after Escape', await focused());
}
await page.focus('#specBtn');
await page.keyboard.press('Enter');
await page.waitForTimeout(250);
const dialog = await page.evaluate(() => {
  const d = document.querySelector('#spec');
  return { open: d.open, name: d.getAttribute('aria-label') || d.getAttribute('aria-labelledby'), focusInside: d.contains(document.activeElement), scrolls: d.scrollHeight > d.clientHeight };
});
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
console.log('SPEC', JSON.stringify(dialog), 'focus after Escape', await focused());
console.log('sheets', Object.keys(sheets).length, 'problems', problems);
await browser.close();
