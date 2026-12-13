import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = sheet => solve(build(sheet));

test('a convex quadratic goal is proven exactly and answered at the exact optimum', () => {
  const r = run('minimize (x - 3)^2 + 1');
  eq([r.status, r.trust], ['optimal', 'exact']);
  eq(r.x[0], 3);
});

test('the price example is proven exact', () => {
  const r = run('price = 12\ncost = 4.50\nunits = 1000 - 60 * price\nprofit = (price - cost) * units\nmaximize profit by changing price');
  eq(r.trust, 'exact');
  ok(Math.abs(r.x[0] - 127 / 12) < 1e-12);
});

test('a rule that binds is priced into the proof', () => {
  const r = run('x between 0 and 2\nminimize (x - 3)^2');
  eq([r.trust, r.x[0]], ['exact', 2]);
});

test('a goal that is not convex gets no exact proof', () => {
  const r = run('x between 0 and 5\nmaximize (x - 3)^2');
  eq(r.trust === 'exact', false);
});
