import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = text => {
  const M = build(text);
  return [solve(M), M];
};

test('strict rules on whole numbers are tightened', () => {
  eq(run('x is whole\nx < 5\nmaximize x')[0].x[0], 4);
  eq(run('x is whole\nx > 2.5\nminimize x')[0].x[0], 3);
  eq(run('x is whole\n2 * x < 9\nmaximize x')[0].x[0], 4);
  eq(run('x is whole\nx < 5.5\nmaximize x')[0].x[0], 5);
  eq(run('x is whole\nx >= 0\nx < 5\nmaximize x')[0].trust, 'exact');
});

test('non strict rules on whole numbers are unchanged', () => {
  eq(run('x is whole\nx <= 5\nmaximize x')[0].x[0], 5);
});

test('a strict rule on a real number says approached, not reached', () => {
  const [R] = run('x < 5\nmaximize x');
  eq(R.attained, false);
  eq(R.notes.some(n => n.code === 'N_STRICT_APPROACHED'), true);
});

test('a strict rule that is not tight keeps the old reading', () => {
  const [R, M] = run('x < 5\nx >= 1\nminimize x');
  eq(R.attained, true);
  eq(M.diagnostics.some(d => d.code === 'I_STRICT_AS_NONSTRICT'), true);
});

test('fractional coefficients are tightened over the whole numbers too', () => {
  const [R, M] = run('x is whole\n0.5 * x < 2\nmaximize x');
  eq(M.diagnostics.some(d => d.code === 'I_STRICT_INTEGER'), true);
  eq(M.diagnostics.some(d => d.code === 'I_STRICT_AS_NONSTRICT'), false);
  eq([R.status, R.x[0], R.attained], ['optimal', 3, true]);
});
