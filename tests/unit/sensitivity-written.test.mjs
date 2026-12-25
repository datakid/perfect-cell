import { test, eq } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const told = sheet => solve(build(sheet)).sensitivity.rules.map(r => [r.price, ...r.range].join()).join(';');

test('a rule worth is reported for the number as written', () => {
  eq(told('x >= 0\nx + 5 <= 30\nmaximize 2x'), '2,5,');
  eq(told('x >= 0\n2 * (x + 3) <= 40\nmaximize x'), '0.5,6,');
  eq(told('x >= 0\ny = x + 2\ny <= 10\nmaximize x'), '1,2,');
  eq(told('x = 23\n2x - 2y <= 45\n-1 * y >= -8\nminimize 4y'), '-2,30,');
});

test('a number on the left of a rule is the one that moves', () => {
  eq(told('x >= 0\n100 >= x + 5\nmaximize x'), '1,5,');
  eq(told('x >= 0\n30 <= x + 5\nminimize x'), '1,5,');
});

test('a line with two limits says which number it means', () => {
  const said = sheet => solve(build(sheet)).sensitivity.rules[0].sentence.split(' adds ')[0];
  eq(said('x between 1 and 5\nmaximize x'), 'One more on the 5 on line 1');
  eq(said('x between 1 and 5\nminimize x'), 'One more on the 1 on line 1');
  eq(said('x <= 5\nmaximize x'), 'One more on line 1');
});
