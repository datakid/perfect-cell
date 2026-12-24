import { test, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

test('a point that a slope step would still move gets no proof label', () => {
  for (const s of ['minimize (x - 3e-6)^4', 'minimize (x - 3e-4)^4 + (y + 2e-4)^4']) ok(solve(build(s)).trust === 'unproven');
});

test('a settled minimum keeps its label', () => {
  ok(solve(build('minimize (x - 3)^2 + (y + 1)^2')).trust !== 'unproven');
});
