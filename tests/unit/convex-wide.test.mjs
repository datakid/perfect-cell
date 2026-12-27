import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const run = sheet => solve(build(sheet));

test('convex sheets with equations or missing limits are proven with a narrow gap', () => {
  for (const [sheet, f] of [
    ['minimize sqrt(1+x^2) + sqrt(1+y^2)\nx + y >= 2', 2 * Math.SQRT2],
    ['minimize x^4 + y^4 + z^4\nx + y + z = 3', 3],
    ['minimize exp(x) + exp(y) + exp(z) + exp(u) + exp(v)\nx+y+z+u+v = 5\nx >= 0\ny <= 4', 5 * Math.E]
  ]) {
    const R = run(sheet);
    eq(R.trust, 'enclosed', sheet);
    ok(R.gap.lower <= f + 1e-9 && R.gap.upper >= f - 1e-9 && R.gap.upper - R.gap.lower < 1e-4, sheet);
  }
});

test('a convex goal with no attained minimum gets no proof', () => {
  for (const sheet of ['minimize exp(x)', 'minimize exp(-x)\nx >= 0', 'minimize sqrt(1 + x^2) - x']) ok(run(sheet).trust !== 'enclosed', sheet);
});

test('the interval search reports a gap past four unknowns', () => {
  const R = run('minimize x^4 - 4*x^2 + y^2 + z^2 + u^2 + v^2 + w^2\nx between 0 and 3\ny between -1 and 1\nz between -1 and 1\nu between -1 and 1\nv between -1 and 1\nw between -1 and 1');
  eq(R.status, 'optimal');
  ok(R.gap && R.gap.lower <= -4 + 1e-6 && R.gap.upper >= -4 - 1e-6);
});
