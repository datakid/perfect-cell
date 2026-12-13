import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { lineViews } from '../../src/engine/view.js';

const views = text => {
  const M = build(text);
  return [lineViews(M, solve(M)), M];
};

test('a block of tab separated lines makes a list per column', () => {
  const [v] = views('Month\tUnit sales\n1\t100\n2\t250\n3\t90\ntotal = sum(unit_sales)\navg(month)');
  eq([v[0].k, v[0].names, v[0].rows], ['table', ['month', 'unit_sales'], 3]);
  eq([v[4].value, v[5].value], [440, 2]);
});

test('columns work element by element', () => {
  const [v] = views('price\tqty\n2.5\t4\n3\t2\nsum(price * qty)');
  eq(v[3].value, 16);
});

test('a column that is not all numbers is left out', () => {
  const [v, M] = views('name\tscore\nann\t7\nbo\t9\nsum(score)');
  eq([M.tables[0].names, v[3].value], [['score'], 16]);
});

test('lines that only use a tab as spacing stay ordinary', () => {
  const [v] = views('a\t= 1\nb\t= 2\nc = a + b');
  eq(v[2].value, 3);
});
