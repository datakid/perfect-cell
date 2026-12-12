import { test, eq, ok } from '../lib/t.mjs';
import { bfgs } from '../../src/engine/solvers/bfgs.js';

const LIM = 1e9;
const quad = (c, k) => ({ F: x => x.reduce((s, v, i) => s + k[i] * (v - c[i]) ** 2, 0), G: x => x.map((v, i) => 2 * k[i] * (v - c[i])) });
const maxDist = (x, c) => Math.max(...x.map((v, i) => Math.abs(v - c[i])));

test('a quadratic bowl is minimised from far away with an exact gradient', () => {
  const c = [3, -2, 7], { F, G } = quad(c, [1, 4, 0.25]);
  ok(maxDist(bfgs(F, [500, 400, -300], 120, LIM, G), c) < 1e-6);
});

test('a bowl far from the start is reached with an exact gradient and with differences alike', () => {
  const c = [1e6, 0], { F, G } = quad(c, [1e-6, 1e-6]);
  ok(maxDist(bfgs(F, [0, 0], 120, LIM, G), c) < 1e-3, 'exact gradient');
  ok(maxDist(bfgs(F, [0, 0], 120, LIM), c) < 1e-3, 'differences');
});

test('a constant slope that a distant wall stops is followed to the wall in few steps', () => {
  const wall = 1e6, F = x => -x[0] + (x[0] > wall ? 1e3 * (x[0] - wall) ** 2 : 0), G = x => [-1 + (x[0] > wall ? 2e3 * (x[0] - wall) : 0)];
  const x = bfgs(F, [1], 120, LIM, G);
  ok(Math.abs(x[0] - wall) < 1, 'ended at ' + x[0]);
});

test('a slope with no wall runs out past the limit instead of stalling', () => {
  const x = bfgs(x => -x[0], [1], 120, 1e7, () => [-1]);
  ok(Math.abs(x[0]) > 1e7, 'stopped at ' + x[0]);
});

test('a step that already satisfies the descent test is kept when it is the best one', () => {
  const { F, G } = quad([0.5], [1]);
  const x = bfgs(F, [0], 5, LIM, G);
  ok(Math.abs(x[0] - 0.5) < 1e-12, 'ended at ' + x[0]);
});

test('an unusable exact gradient falls back to differences', () => {
  const c = [2, 3], { F } = quad(c, [1, 1]);
  ok(maxDist(bfgs(F, [10, -10], 120, LIM, () => [NaN, NaN]), c) < 1e-5);
  eq(bfgs(F, c.slice(), 120, LIM, () => [NaN, NaN]).length, 2);
});

test('a long step is not kept where the exact gradient stops being usable', () => {
  const F = v => v[1] > 6.4709 ? NaN : v[1] ** 2 - v[0], G = v => v[1] > 6 ? [NaN, NaN] : [-1, 2 * v[1]];
  const x = bfgs(F, [1, 1.27], 120, 1e7, G);
  ok(Math.abs(x[0]) > 1e7, 'stopped at ' + x);
});

test('a step that lands where no derivative can be taken is never the answer', () => {
  const wall = v => (v[0] > 10 ? NaN : -v[0]);
  for (const start of [8, 9]) {
    const x = bfgs(wall, [start], 120, LIM);
    const h = 1e-6 * Math.max(1, Math.abs(x[0]));
    ok(x[0] > 9.9 && Number.isFinite(wall([x[0] + h])), 'from ' + start + ' ended at ' + x[0] + ', where the slope cannot be taken');
  }
});

test('a slope with no wall stops at the first step past the limit', () => {
  const x = bfgs(x => -x[0], [1], 120, 1e7, () => [-1]);
  ok(Math.abs(x[0]) > 1e7 && Math.abs(x[0]) < 4e7, 'stopped at ' + x[0]);
});
