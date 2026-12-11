import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = sheet => solve(build(sheet));

test('an impossible sheet names the lines that cannot hold together', () => {
  const r = run('x >= 5\ny >= 0\nx <= 3');
  eq(r.status, 'infeasible');
  eq(r.conflict.lines, [0, 2]);
  eq(r.notes.some(n => n.text.startsWith('Lines 1 and 3 cannot all hold together.')), true);
  eq(run('budget = 100\ncost = 60 + 55\ncost <= budget\nx >= 0').conflict, { lines: [2], involved: [0, 1], fix: null });
});

test('a rule that cannot hold alone is named by itself', () => {
  const r = run('x >= 5\nx <= 3\nx = 4');
  eq(r.status, 'infeasible');
  eq(r.conflict.lines.length >= 1, true);
});

test('each tight rule says what one more unit is worth', () => {
  const r = run('x >= 0\ny >= 0\nx + y <= 10\nmaximize 3 x + 2 y');
  eq(r.trust, 'exact');
  const rule = r.sensitivity.rules.find(k => k.line === 2);
  eq(rule.price, 3);
  eq(rule.sentence.startsWith('One more on line 3 adds 3 to the goal. Holds from'), true);
  eq(run('x >= 0\ny >= 0\nx + y <= 10\nprofit = 3 x + 2 y\nmaximize profit').sensitivity.rules.find(k => k.line === 2).sentence.includes('adds 3 profit'), true);
});

test('sheets without a proof carry no analysis', () => {
  const r = run('x^2 = 2');
  eq([r.conflict, r.sensitivity], [null, null]);
});
