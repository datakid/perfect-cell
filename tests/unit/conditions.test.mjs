import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  return [lineViews(M, solve(M)), M];
};

test('a true condition takes the first value, a false one the second', () => {
  eq(views('x = 5\ny = if x > 3 then 10 else 20')[0][1].value, 10);
  eq(views('x = 2\ny = if x >= 3 then 10 else 20')[0][1].value, 20);
  eq(views('x = 3\ny = if x = 3 then 1 else 0')[0][1].value, 1);
});

test('conditions nest and sit inside bigger expressions', () => {
  eq(views('x = 5\ny = if x < 3 then 1 else if x < 10 then 2 else 3')[0][1].value, 2);
  eq(views('x = 5\ny = 2 * (if x > 1 then 3 else 4) + 1')[0][1].value, 7);
  eq(views('x = 7\ny = min(if x > 1 then 3 else 4, 9)')[0][1].value, 3);
});

test('a goal with a condition is searched numerically and not proven', () => {
  const M = build('x between 0 and 10\nmaximize if x < 4 then x else 8 - x');
  const R = solve(M);
  eq(R.status, 'optimal');
  eq(Math.abs(R.x[0] - 4) < 1e-3, true);
  eq(R.trust === 'exact', false);
});

test('a condition needs one comparison', () => {
  eq(build('y = if 3 then 1 else 2').diagnostics.some(d => d.code === 'E_IF_CONDITION'), true);
  eq(build('y = if 1 < 2 < 3 then 1 else 2').diagnostics.some(d => d.code === 'E_IF_CONDITION'), true);
  eq(build('y = if 1 < 2 then 1').diagnostics.some(d => d.code === 'E_IF_CONDITION'), true);
});

test('names that merely contain if are unchanged', () => {
  eq(views('iffy = 4\nz = iffy + 1')[0][1].value, 5);
});
