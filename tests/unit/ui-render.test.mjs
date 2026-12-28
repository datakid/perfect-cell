import { test, eq, ok } from '../lib/t.mjs';
import { build, solve, examples } from '../../src/engine/index.js';
import { lineViews, plotData } from '../../src/engine/view.js';
import { row, rowsHtml } from '../../src/ui/rows.js';
import { plotHtml } from '../../src/ui/plot.js';
import * as old from '../reference/render.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function sheets() {
  const out = [...examples.map(e => e.t), ...FLAT];
  const dir = join(ROOT, 'tests', 'corpus');
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json') || file.startsWith('known')) continue;
    const cases = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    if (Array.isArray(cases)) for (const c of cases) if (typeof c.sheet === 'string') out.push(c.sheet);
  }
  for (const part of readFileSync(join(ROOT, 'tests', 'golden', 'sheets.txt'), 'utf8').split(/^=== .*\n/m)) if (part.trim()) out.push(part);
  return out;
}

const FLAT = ['x between 0 and 1\nminimize 7', 'minimize 0.0000001 * (x - 3)^2', 'minimize 1e-13 * (x - 3)^2', 'x + y = 4\nminimize 0 * x'];

const GOOD = ['solved', 'optimal', 'calc'];

test('painting rows from worker views gives the same html as painting from the model closures, on every example, corpus and golden sheet', () => {
  let painted = 0;
  for (const text of sheets()) {
    const M = build(text);
    if (M.err >= 0) continue;
    const R = solve(M);
    const views = lineViews(M, R).map(({ mark, ...rest }) => rest);
    const good = GOOD.includes(R.status);
    const before = M.out.map((r, i) => old.row(r, i, good, M, R));
    const after = M.out.map((r, i) => row(views[i], i, M).replace(/ <span class="u">[^<]*<\/span>/, ''));
    eq(after, before, text);
    eq(rowsHtml(after), old.rowsHtml(before), text);
    painted += after.length;
  }
  ok(painted > 400, 'lines painted ' + painted);
});

test('painting the plot from worker data gives the same svg as drawing it from the model, for every plotted variable of every sheet', () => {
  let drawn = 0;
  let empty = 0;
  for (const text of sheets()) {
    const M = build(text);
    if (M.err >= 0) continue;
    const R = solve(M);
    const n = Math.max(M.unk.length, 1);
    for (let pv = 0; pv < Math.min(n, 4); pv++) {
      const before = old.plotHtml(M, R, pv);
      const after = plotHtml(plotData(M, R, pv), M);
      eq(after, before, text + ' / ' + pv);
      if (before) drawn++;
      else empty++;
    }
  }
  ok(drawn > 60, 'plots drawn ' + drawn);
  ok(empty > 10, 'sheets without a plot ' + empty);
});

test('a plot variable past the last unknown draws the last one, as before', () => {
  const M = build('a + b = 10\na * b = 21');
  const R = solve(M);
  eq(plotHtml(plotData(M, R, 9), M), old.plotHtml(M, R, 9));
  eq(plotHtml(plotData(M, R, 9), M), plotHtml(plotData(M, R, 1), M));
});

test('no plot data draws nothing', () => {
  eq(plotHtml(null, build('x = 1')), '');
});

test('a warning on a line shows after its answer, joined with semicolons and escaped', () => {
  const M = build('a < b');
  const view = { k: 'con', cons: [{ l: 1, r: 2, op: '<', ok: true, tight: false }] };
  const fake = { ...M, diagnostics: [{ line: 0, severity: 'warning', message: 'one <b>' }, { line: 0, severity: 'warning', message: 'two' }, { line: 0, severity: 'info', message: 'skip' }, { line: 1, severity: 'warning', message: 'other line' }] };
  eq(row(view, 0, fake), '<span class="ok">✓ 1 ≤ 2</span><span class="wm" title="one &lt;b&gt;; two"> · one &lt;b&gt;; two</span>');
  eq(row(view, 2, fake), '<span class="ok">✓ 1 ≤ 2</span>');
});

test('each kind of line view paints its own cell', () => {
  const M = { diagnostics: [] };
  eq(row({ k: 'def', value: 6 }, 0, M), '<span class="v" data-c="6">6</span>');
  eq(row({ k: 'val', value: 0.5 }, 0, M), '<span class="v" data-c="0.5">0.5</span>');
  eq(row({ k: 'decl', tag: 'whole' }, 0, M), '<span class="m" style="margin:0">whole</span>');
  eq(row({ k: 'obj', value: 18, dir: 1 }, 0, M), '<span class="o" data-c="18">▲ 18</span>');
  eq(row({ k: 'obj', value: 5, dir: -1 }, 0, M), '<span class="o" data-c="5">▼ 5</span>');
  eq(row({ k: 'obj', superseded: true }, 0, M), '<span class="m" style="margin:0">superseded</span>');
  eq(row({ k: 'unk', shown: 'unknown' }, 0, M), '<span class="v">?</span>');
  eq(row({ k: 'unk', shown: 'arrow', value: 3 }, 0, M), '<span class="s" data-c="3">→ 3</span>');
  eq(row({ k: 'unk', shown: 'approx', value: 3, was: 2 }, 0, M), '<span class="s" data-c="3">≈ 3</span><span class="m">was 2</span>');
  eq(row({ k: 'con', cons: [{ l: 1, r: 1, op: '=', ok: true, tight: false }, { l: 4, r: 3, op: '>', ok: false, tight: false }, { l: 3, r: 3, op: '<', ok: true, tight: true }] }, 0, M), '<span class="ok">✓ 1 = 1</span> <span class="bad">✗ 4 ≥ 3</span> <span class="ok">✓ 3 ≤ 3</span><span class="t">tight</span>');
  eq(row({ k: 'none' }, 0, M), '');
});

test('a set sheet paints the plot of its visible name, never its hidden selector', () => {
  const M = build('x in {1, 3, 7, 12}\nmaximize x\nx <= 10');
  const R = solve(M);
  for (let pv = 0; pv < Math.max(M.unk.length, 1); pv++) {
    const before = old.plotHtml(M, R, pv);
    const after = plotHtml(plotData(M, R, pv), M);
    eq(after, before, 'set sheet / ' + pv);
    ok(!/x\$/.test(after), 'hidden name shown');
  }
});
