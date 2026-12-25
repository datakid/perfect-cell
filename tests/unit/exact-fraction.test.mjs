import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = sheet => solve(build(sheet));

test('a repeating exact answer is kept as a fraction', () => {
  eq(run('3x = 1').xq.join(), '1/3');
  eq(run('x + y = 1\nx - y = 1/3').xq.join(), '2/3,1/3');
  eq(run('x >= 0\n3x <= 1\nmaximize x').fq, '1/3');
  eq(run('3x = -2').xq.join(), '−2/3');
});

test('an answer that ends as a decimal or is not exact has no fraction', () => {
  ok(run('2x = 1').xq === null);
  ok(run('x^2 = 2\nx >= 0').xq === null);
});
