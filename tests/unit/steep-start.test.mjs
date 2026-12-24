import test from 'node:test';
import assert from 'node:assert/strict';
import { build, solve } from '../../src/engine/index.js';

test('a large smooth sheet reaches the same minimum with exact slopes', () => {
  const n = 20;
  const r = solve(build('minimize ' + Array.from({ length: n }, (_, i) => '(v' + i + ' - ' + i + ')^4').join(' + ')));
  assert.equal(r.status, 'optimal');
  assert.equal(r.trust, 'verified');
  r.x.forEach((v, i) => assert.ok(Math.abs(Number(v) - i) < 0.02, 'v' + i + ' = ' + v));
});

test('a large sheet with a kink keeps the trial-step slopes', () => {
  const n = 12;
  const r = solve(build('minimize ' + Array.from({ length: n }, (_, i) => 'abs(v' + i + ' - ' + i + ')').join(' + ')));
  assert.equal(r.status, 'optimal');
  r.x.forEach((v, i) => assert.ok(Math.abs(Number(v) - i) < 0.02, 'v' + i + ' = ' + v));
});
