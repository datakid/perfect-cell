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

test('fractional coefficients are tightened on the whole-number grid', () => {
  const [R, M] = run('x is whole\n0.5 * x < 2\nmaximize x');
  eq(M.diagnostics.some(d => d.code === 'I_STRICT_INTEGER'), true);
  eq(R.x[0], 3);
  eq(run('x is whole\nx / 2 > 1.5\nminimize x')[0].x[0], 4);
  eq(run('x is whole\ny = x / 2\ny > 1.5\nminimize x')[0].x[0], 4);
  eq(run('x is whole\n1.5 x < 1.5\n-0.5 x > 1\nx >= -5\nmaximize x')[0].x[0], -3);
  eq(run('x is whole\n0.4 x + 0.3 y < 1\ny is whole\nx >= 0\ny >= 0\nmaximize x + y')[0].f, 3);
});

test('a strict rule over a set is tightened on the grid of its values', () => {
  const x = text => {
    const [R, M] = run(text);
    return R.x[M.names.indexOf('x')];
  };
  eq(x('x in {1, 3, 7}\nx < 3\nmaximize x'), 1);
  eq(x('x in {1, 3, 7}\nx > 3\nminimize x'), 7);
  eq(x('x in {0.5, 1.5, 2.5}\nx < 1.5\nmaximize x'), 0.5);
  eq(x('x in {2, 4, 6}\n3 x < 12\nmaximize x'), 2);
  eq(x('x in {0.5, 1.5, 2}\nx < 2\nmaximize x'), 1.5);
  eq(x('x in {2, 0.5, 1.5}\nx < 2\nmaximize x'), 1.5);
  eq(x('x in {1, 3, 7}\ny is whole\nx + 0.5 y < 4\ny between 0 and 3\nmaximize 2 x + y'), 3);
});

test('a strict rule over a set with a fractional right side is read as its integer neighbour', () => {
  const [R, M] = run('x in {1, 3, 7}\nx < 3.5\nmaximize x');
  eq(R.x[M.names.indexOf('x')], 3);
});
