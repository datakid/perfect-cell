import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

test('a large smooth sheet without rules reaches the same minimum with exact slopes', () => {
  const r = solve(build('minimize ' + Array.from({ length: 20 }, (_, i) => '(v' + i + ' - ' + i + ')^4').join(' + ')));
  eq(r.status, 'optimal');
  eq(r.trust, 'verified');
  r.x.forEach((v, i) => ok(Math.abs(Number(v) - i) < 0.02));
});

test('a large sheet with a kink keeps the trial-step slopes', () => {
  const r = solve(build('minimize ' + Array.from({ length: 12 }, (_, i) => 'abs(v' + i + ' - ' + i + ')').join(' + ')));
  eq(r.status, 'optimal');
  r.x.forEach((v, i) => ok(Math.abs(Number(v) - i) < 0.02));
});
