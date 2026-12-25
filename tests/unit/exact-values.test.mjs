import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { exactHtml } from '../../src/ui/fractions.js';

const shown = sheet => {
  const M = build(sheet);
  return exactHtml(M, solve(M)).replace(/<[^>]+>/g, '');
};

test('an exact answer with a repeating decimal is also written as a fraction', () => {
  eq(shown('x * 3 = 1'), 'Exact: x = 1/3');
  eq(shown('3 x <= 10\nmaximize x'), 'Exact: x = 10/3');
  eq(shown('a = 1/3'), 'Exact: a = 1/3');
});

test('nothing is added when the decimal ends or the value is not proven exact', () => {
  eq(shown('x * 4 = 1'), '');
  eq(shown('x ^ 2 = 2\nx >= 0'), '');
});
