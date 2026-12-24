import test from 'node:test';
import assert from 'node:assert/strict';
import { build, solve } from '../../src/engine/index.js';

test('a point that a slope step would still move is not called enclosed', () => {
  for (const s of ['minimize (x - 3e-6)^4', 'minimize (x - 3e-4)^4 + (y + 2e-4)^4']) assert.notEqual(solve(build(s)).trust, 'enclosed', s);
});

test('a settled minimum keeps its label', () => {
  assert.notEqual(solve(build('minimize (x - 3)^2 + (y + 1)^2')).trust, 'unproven');
});
