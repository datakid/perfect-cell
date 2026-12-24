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

test('a root far inside narrow limits is found', () => {
  const R = run('sin(x / 1e-6) = 0.5\nx between 0 and 3e-6');
  eq(R.status, 'solved');
  near(Math.sin(R.x[0] / 1e-6), 0.5, 1e-6);
});

test('a sheet with no root inside its limits stays infeasible', () => {
  eq(run('sin(x / 1e-6) = 2\nx between 0 and 3e-6').status, 'infeasible');
});

test('a best value shown at the wrong point is not called proven', () => {
  for (const sheet of ['minimize (x - 3e-4) ^ 4 + (y + 2e-4) ^ 4', 'minimize (x - 3e-6) ^ 4']) eq(run(sheet).trust, 'unproven');
  eq(run('minimize (x - 3) ^ 4 + (y + 2) ^ 4').trust, 'verified');
});
