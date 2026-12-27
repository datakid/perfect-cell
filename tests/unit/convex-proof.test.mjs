import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const trust = sheet => solve(build(sheet)).trust;

test('a convex sheet with a minimum is verified', () => {
  eq(trust('minimize 1 / x + x\nx >= 0.1'), 'verified');
  eq(trust('minimize sqrt(1 + x^2) - x / 2'), 'verified');
});

test('a convex goal whose lowest value is never reached stays unproven', () => {
  eq(trust('minimize exp(x)'), 'unproven');
  eq(trust('minimize exp(-x)\nx >= 0'), 'unproven');
  eq(trust('minimize x ^ -2\nx >= 1'), 'unproven');
  eq(trust('minimize sqrt(1 + x^2) - x'), 'unproven');
});

test('a quadratic that curves upward along its equalities is verified', () => {
  eq(trust('maximize x * y\nx + y = 10\nx >= 0\ny >= 0'), 'verified');
});

test('a root proof expands a name used before its definition', () => {
  eq(trust('x between 0 and 2\ny between 0 and 2\nx ^ 2 + y ^ 2 = 1\nx = y'), 'enclosed');
});

test('a convex answer away from the minimum is not verified', () => {
  for (const s of ['minimize (x - 6000) ^ 4 / 100 + (y - 5) ^ 4 / 10', 'minimize (x - 6000) ^ 4 / 100 + (y - 5) ^ 4 / 10\nx + y >= 0']) {
    const r = solve(build(s));
    ok(r.trust === 'unproven' || (Math.abs(r.x[0] - 6000) < 1e-2 && Math.abs(r.x[1] - 5) < 1e-2), s);
  }
  eq(trust('minimize 0.0001 * (x - 6000) ^ 4 + 3 * y\nx + 2 * y >= 10'), 'unproven');
});

test('a convex answer at the minimum under a rule is verified', () => {
  eq(trust('minimize x ^ 4 + y ^ 4\nx + y = 2'), 'verified');
});

test('a limit overshot by rounding does not cancel the shortfall of other names', () => {
  eq(trust('minimize 10000 * (exp((x0 - 40)) - (x0 - 40)) + 10000 * (x1 - 10000000)^4 + 100 * (exp((x2 - 0)) - (x2 - 0)) + 0.01 * (x3 + 3)^4 + 0.0001 * (x4 + 3)^4\nx1 >= 10000020\nx4 <= 97\nx4 >= -103'), 'unproven');
});
