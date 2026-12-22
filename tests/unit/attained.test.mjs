import { test, eq } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const trust = sheet => solve(build(sheet)).trust;

test('a convex goal whose lowest value is never reached stays unproven', () => {
  eq(trust('minimize exp(x)'), 'unproven');
  eq(trust('minimize exp(-x)\nx >= 0'), 'unproven');
  eq(trust('minimize x ^ -2\nx >= 1'), 'unproven');
  eq(trust('minimize sqrt(1 + x^2) - x'), 'unproven');
});

test('a convex goal with a minimum stays verified', () => {
  eq(trust('minimize 1 / x + x\nx >= 0.1'), 'verified');
  eq(trust('minimize exp(x - y) + exp(y - x) + (x + y - 3) ^ 4'), 'verified');
});
