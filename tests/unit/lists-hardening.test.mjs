import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  return [lineViews(M, solve(M)), M];
};
const codes = text => (build(text).diagnostics || []).map(d => d.code);

test('a set holds up to a hundred values, a hundred and one is an error', () => {
  const set = n => 'x in {' + Array.from({ length: n }, (_, i) => i + 1).join(', ') + '}\nmaximize x';
  eq(codes(set(100)).includes('E_SET_VALUES'), false);
  const M = build(set(100));
  eq([solve(M).status, solve(M).x[0]], ['optimal', 100]);
  eq(codes(set(101)).includes('E_SET_VALUES'), true);
});

test('a set of a single value is a set', () => {
  const M = build('x in {7}\nminimize x');
  eq([solve(M).status, solve(M).x[0]], ['optimal', 7]);
});

test('a range of ten thousand whole numbers is read, one more is refused', () => {
  eq(views('count(1..10000)')[0][0].value, 10000);
  eq(codes('count(1..10001)').includes('E_RANGE_BAD'), true);
  eq(codes('count(5..4)').includes('E_RANGE_BAD'), true);
  eq(views('count(5..5)')[0][0].value, 1);
});

test('a table needs a header and one row, and no more', () => {
  const [v] = views('a\tb\n3\t4\nsum(a) + sum(b)');
  eq([v[0].k, v[0].rows], ['table', 1]);
  eq(v[2].value, 7);
  const [one] = views('a\tb\nsum(a)');
  ok(one[0].k !== 'table', 'a header alone is not a table');
});

test('a name followed by a bracket is still a product on a sheet that also uses aggregates', () => {
  const [v] = views('s = sum([1, 2, 3])\nx = 3\ny = 2\nz = x(y + 1)');
  eq([v[0].value, v[3].value], [6, 9]);
  const [w] = views('count = 4\nx = 2\ny = count(x + 1)');
  eq(w[2].value, 12);
});
