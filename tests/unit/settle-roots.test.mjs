import { test, eq, ok, near } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';

const run = sheet => solve(build(sheet));

test('roots far below the tolerance are refined and not called verified', () => {
  const R = run('x * y = 2e-12\nx + y = 3e-6');
  eq(R.trust, 'unproven');
  const [low, high] = Array.from(R.x).sort((a, b) => a - b);
  near(low / 1e-6, 1, 1e-6);
  near(high / 2e-6, 1, 1e-6);
  ok(run('x ^ 2 = 4e-14').trust !== 'verified');
});

test('roots the solver already has stay verified', () => {
  for (const sheet of ['x * y = 2e12\nx + y = 3e6', '(x - 1) ^ 2 = 0', 'x ^ 2 - x = 0', 'exp(x) = 1 + 1e-9']) eq(run(sheet).trust, 'verified');
});
