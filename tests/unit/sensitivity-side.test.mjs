import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const first = sheet => solve(build(sheet)).sensitivity.rules[0];

test('a limit written on the left is priced as that number goes up', () => {
  for (const sheet of ['10 >= x\nmaximize 2 * x', '13 >= x + 3\nmaximize 2 * x', '2 <= x\nminimize 2 * x', '0 >= x - 5\nmaximize 2 * x']) eq(first(sheet).price, 2);
});

test('the range of a limit is given in the number that was typed', () => {
  const rule = first('x between 1 and 5\nminimize x');
  eq(rule.price, 1);
  eq(rule.range.join(), ',5');
});
