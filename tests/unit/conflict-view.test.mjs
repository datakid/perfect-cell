import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';
import { row } from '../../src/ui/rows.js';

const SHEET = 'budget = 100\nrent = 40 + 30\nspend = rent + 80\nunused = 7\nx + spend <= budget\nx >= 0\nx <= 10';

test('a conflict marks its own lines and the definitions that feed them, and nothing else', () => {
  const M = build(SHEET);
  const R = solve(M);
  eq(R.status, 'infeasible');
  eq(R.conflict.lines, [4, 5]);
  eq(R.conflict.involved, [0, 1, 2]);
  eq(lineViews(M, R).map(v => v.mark ?? null), ['involved', 'involved', 'involved', null, 'conflict', 'conflict', null]);
});

test('the conflict carries a fix that names the line and the literal, and applying it makes the sheet solve', () => {
  const M = build(SHEET);
  const R = solve(M);
  eq(R.conflict.fix, { label: 'Line 6: 0 → -50', line: 5, from: 5, to: 6, insert: '-50' });
  const lines = SHEET.split('\n');
  const f = R.conflict.fix;
  lines[f.line] = lines[f.line].slice(0, f.from) + f.insert + lines[f.line].slice(f.to);
  const after = solve(build(lines.join('\n')));
  eq(after.status, 'solved');
  eq(after.trust, 'exact');
  eq(after.conflict, null);
});

test('rows without a conflict carry no mark, and the note of a conflict names the same lines', () => {
  const M = build('x >= 1\nx <= 5');
  const R = solve(M);
  eq(lineViews(M, R).some(v => 'mark' in v), false);
  const bad = solve(build('x >= 1\nx <= 0'));
  eq(bad.notes.find(n => n.code === 'N_CONFLICT').text, 'Lines 1 and 2 cannot all hold together. Change or remove one of them.');
  eq(bad.conflict.fix.label, 'Line 1: 1 → 0');
});

test('a mark is painted as a tag after the answer of its line, conflict in one colour, feeding definitions in another', () => {
  const M = build(SHEET);
  const view = k => ({ k: 'def', value: 6, mark: k });
  ok(row(view('conflict'), 4, M).endsWith('<span class="t cx" data-tag="conflict"></span>'));
  ok(row(view('involved'), 0, M).endsWith('<span class="t iv" data-tag="feeds it"></span>'));
  eq(row({ k: 'def', value: 6 }, 0, M), '<span class="v" data-c="6">6</span>');
});

test('a conflict result without a fix, and results that are not infeasible, have none to show', () => {
  eq(solve(build('x + y = 1\nx + y = 2\nz >= 0')).conflict.fix.label.startsWith('Line '), true);
  eq(solve(build('a = 1\nb = 2\nx + y <= a\nx + y >= b')).conflict.fix, null);
  eq(solve(build('x >= 1\nx <= 5\nmaximize x')).conflict, null);
});
