import { test, eq } from '../lib/t.mjs';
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

test('a flat bottom that the answer has not reached is not verified', () => {
  eq(trust('minimize (x - 6000)^4 / 100 + (y - 5)^4 / 10'), 'unproven');
  eq(trust('minimize (x - 6000)^4 / 100 + (y - 5)^4 / 10\nx + y >= 0'), 'unproven');
});

test('a convex sheet with rules beyond bounds is verified when the minimum is bounded', () => {
  eq(trust('minimize x^4 + y^4\nx + y = 2'), 'verified');
  eq(trust('minimize x + y\nx^2 + y^2 <= 1'), 'verified');
  eq(trust('minimize exp(x) + exp(y)\nx + y >= 1\nx^2 + y^2 <= 9'), 'verified');
});

test('a convex goal under a rule that never reaches its lowest value stays unproven', () => {
  eq(trust('minimize exp(x)\nx + y <= 3'), 'unproven');
});
