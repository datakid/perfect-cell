import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const BASELINE = '5960d9f';
const here = path.dirname(fileURLToPath(import.meta.url));
const root = process.cwd();
const release = process.argv.includes('--release');
const target = path.resolve(process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'dist/perfect-cell.html');

let pw;
for (const base of [root, '/opt/npm-tools/node_modules']) {
  try { pw = createRequire(path.join(base, 'x.js'))('playwright'); break; } catch {}
}
if (!pw) { console.error('playwright not found'); process.exit(2); }

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-compare-'));
const original = path.join(tmp, 'original.html');
fs.writeFileSync(original, execFileSync('git', ['show', BASELINE + ':index.html'], { cwd: root, maxBuffer: 1 << 24 }));
const rules = JSON.parse(fs.readFileSync(path.join(here, 'accepted.json'), 'utf8'));

const sheets = [];
for (const part of fs.readFileSync(path.join(root, 'tests/golden/sheets.txt'), 'utf8').split(/^=== /m).slice(1)) {
  const i = part.indexOf('\n');
  sheets.push([part.slice(0, i).trim(), part.slice(i + 1).replace(/\n$/, '')]);
}
for (const f of fs.readdirSync(path.join(root, 'tests/corpus')).sort()) {
  for (const c of JSON.parse(fs.readFileSync(path.join(root, 'tests/corpus', f), 'utf8'))) if (c.id && c.sheet) sheets.push([c.id, c.sheet]);
}

const browser = await pw.chromium.launch();
const errors = [];
const open = async (file, width, tag) => {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.on('pageerror', e => errors.push(tag + ': ' + e.message));
  await page.goto(pathToFileURL(file).href);
  await page.waitForTimeout(700);
  return page;
};
const solve = (page, text) => page.evaluate(s => new Promise((done, fail) => {
  const ed = document.querySelector('#ed'), start = performance.now();
  const stale_notice = document.querySelector('#notice');
  stale_notice.hidden = true;
  stale_notice.textContent = '';
  ed.value = s;
  ed.dispatchEvent(new Event('input', { bubbles: true }));
  const tick = () => {
    const res = document.querySelector('#res'), notice = document.querySelector('#notice');
    if (notice.hidden ? !res.classList.contains('stale') : !notice.innerText.startsWith('Still')) return done(performance.now() - start);
    if (performance.now() - start > 90000) return fail(new Error('no answer in 90 s'));
    setTimeout(tick, 5);
  };
  setTimeout(tick, 0);
}), text);
const screen = page => page.evaluate(() => {
  const all = q => [...document.querySelectorAll(q)].map(e => e.innerText.trim().replace(/\s+/g, ' ')).filter(Boolean).join('|');
  const notice = document.querySelector('#notice');
  return {
    badge: all('#vbody .badge'), big: all('#vbody .big'), answers: all('#vbody .ans li'), notes: all('#vbody > ul.notes > li:not(.why)'),
    rows: all('#res > *'), plot: document.querySelector('#vbody svg') ? 'yes' : 'no', notice: notice.hidden ? '' : notice.innerText.trim(),
  };
});
const answer = async (page, text) => {
  await solve(page, 'a = 1');
  const ms = await solve(page, text);
  return { ms, view: await screen(page) };
};

const diffs = [];
const started = Date.now();
const budget = Number(process.env.COMPARE_BUDGET_MS ?? 230000);
const sig = (id, text) => id + ':' + createHash('sha256').update(text).digest('hex').slice(0, 12);
const cacheFile = path.join(os.tmpdir(), 'pc-compare-cache-' + createHash('sha256').update(fs.readFileSync(target)).update(BASELINE).digest('hex').slice(0, 16) + '.json');
let cache = { sheets: {}, errors: [] };
try { cache = JSON.parse(fs.readFileSync(cacheFile, 'utf8')); } catch {}
if (process.env.COMPARE_RETIME) for (const k of Object.keys(cache.sheets)) if (cache.sheets[k].some(d => d.field === 'time')) delete cache.sheets[k];
const save = () => fs.writeFileSync(cacheFile, JSON.stringify({ sheets: cache.sheets, errors: [...new Set([...cache.errors, ...errors])] }));
const todo = sheets.filter(([id, text]) => !cache.sheets[sig(id, text)]);
const a = todo.length ? await open(original, 1200, 'original') : null, b = todo.length ? await open(target, 1200, 'build') : null;
let partial = false, fresh_done = 0;
for (const [id, text] of sheets) {
  const k = sig(id, text);
  if (cache.sheets[k]) { diffs.push(...cache.sheets[k]); continue; }
  if (Date.now() - started > budget) { partial = true; break; }
  const mine = [];
  let x = await answer(a, text), y = await answer(b, text);
  for (let k = 0; k < 2 && y.ms > x.ms * 1.25 && y.ms - x.ms > 100; k++) {
    const x2 = await answer(a, text), y2 = await answer(b, text);
    x = x2.ms < x.ms ? x2 : x;
    y = y2.ms < y.ms ? y2 : y;
  }
  for (const field of Object.keys(x.view)) if (x.view[field] !== y.view[field]) mine.push({ id, field, old: x.view[field], new: y.view[field], badge: y.view.badge });
  if (y.ms > x.ms * 1.25 && y.ms - x.ms > 100) mine.push({ id, field: 'time', old: Math.round(x.ms) + ' ms', new: Math.round(y.ms) + ' ms' });
  cache.sheets[k] = mine;
  diffs.push(...mine);
  if (++fresh_done % 5 === 0) save();
}
save();
if (a) { await a.close(); await b.close(); }
if (partial) {
  await browser.close();
  console.log('COMPARE partial: ' + sheets.filter(([id, text]) => cache.sheets[sig(id, text)]).length + '/' + sheets.length + ' sheets compared, run the same command again');
  process.exit(3);
}

for (const width of [320, 360, 390, 768, 1200]) {
  const measure = async (file, tag) => {
    const page = await open(file, width, tag);
    const m = await page.evaluate(() => ({
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      header: Math.round(document.querySelector('header').getBoundingClientRect().height),
    }));
    await page.close();
    return m;
  };
  const x = await measure(original, 'original'), y = await measure(target, 'build');
  if (y.over > x.over) diffs.push({ id: 'layout@' + width, field: 'overflow', old: x.over + ' px', new: y.over + ' px' });
  if (y.header > x.header) diffs.push({ id: 'layout@' + width, field: 'header', old: x.header + ' px', new: y.header + ' px' });
}
await browser.close();

const rank = badge => /\bproven/.test(badge) ? 3 : /verified/.test(badge) ? 2 : /unproven/.test(badge) ? 1 : 0;
const matches = (rule, d) => {
  if (rule.field !== d.field) return false;
  if (rule.id !== undefined && rule.id !== d.id) return false;
  if (rule.idPrefix !== undefined && !d.id.startsWith(rule.idPrefix)) return false;
  if (rule.new !== undefined) return rule.new === d.new;
  if (rule.plural) return d.old.replace(/\b1 sub-problems\b/g, '1 sub-problem') === d.new;
  if (rule.upgrade) return d.old.split('|')[0] === d.new.split('|')[0] && rank(d.new) > rank(d.old);
  if (rule.extends) {
    const o = d.old.split('|'), n = d.new.split('|');
    return d.old !== '' && o.length === n.length && n.every((s, i) => s.startsWith(o[i].replace(/\. Last good answer shown\.$/, '')));
  }
  if (rule.dropWhenProven || rule.drop) {
    const skip = [rule.dropWhenProven, rule.drop, rule.add].filter(Boolean).map(s => new RegExp(s));
    const keep = t => t.split('|').filter(s => s && !skip.some(re => re.test(s))).join('|');
    if (rule.dropWhenProven && rank(d.badge) !== 3) return false;
    return keep(d.old) === keep(d.new);
  }
  if (rule.replace) return d.old.split(rule.replace[0]).join(rule.replace[1]) === d.new;
  if (rule.dropStops) {
    const o = d.old.split('|'), n = d.new.split('|');
    return o.length === n.length && n.every((s, i) => s === o[i] || s + '.' === o[i]);
  }
  return true;
};
const accepted = [], pending = [], fresh = [];
for (const d of diffs) {
  if (rules.accepted.some(r => matches(r, d))) { accepted.push(d); continue; }
  const rule = rules.open.find(r => matches(r, d));
  if (rule) pending.push({ ...d, task: rule.task }); else fresh.push(d);
}
fs.writeFileSync(path.join(os.tmpdir(), 'pc-compare-diffs.json'), JSON.stringify(diffs, null, 1));
for (const e of new Set([...cache.errors, ...errors])) console.log('ERROR ' + e);
for (const d of fresh.slice(0, 30)) console.log('NEW ' + d.id + ' ' + d.field + ' | original: ' + JSON.stringify(d.old.slice(0, 160)) + ' | build: ' + JSON.stringify(d.new.slice(0, 160)));
for (const d of accepted) if (d.field === 'badge' && rank(d.new) > rank(d.old)) console.log('UPGRADE ' + d.id + ' ' + d.old + ' -> ' + d.new);
const byTask = {};
for (const d of pending) byTask[d.task] = (byTask[d.task] ?? 0) + 1;
console.log('OPEN BY TASK ' + (Object.entries(byTask).map(([t, n]) => t + '=' + n).join(' ') || 'none'));
const ok = !errors.length && !fresh.length && !(release && pending.length);
console.log('COMPARE sheets=' + sheets.length + ' accepted=' + accepted.length + ' open=' + pending.length + ' new=' + fresh.length + ' release=' + (release ? 'yes' : 'no') + ' RESULT=' + (ok ? 'PASS' : 'FAIL'));
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
