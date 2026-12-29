import { test, eq, near } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const chain = n => 'minimize ' + Array.from({ length: n - 1 }, (_, i) => '(1 - v' + i + ')^2 + 100*(v' + (i + 1) + ' - v' + i + '^2)^2').join(' + ') + '\nv0 <= 5';
const has = (r, code) => r.notes.some(n => n.code === code);

test('a long chain of squares reaches its minimum', () => {
  for (const n of [60, 120, 150]) {
    const r = solve(build(chain(n)));
    eq([r.status, r.attained, has(r, 'N_UNSETTLED')], ['optimal', true, false]);
    near(r.f, 0, 1e-12);
    r.x.forEach(v => near(v, 1, 1e-6));
  }
});

test('a goal that levels off reports its limit, not unbounded', () => {
  for (const [sheet, limit] of [['minimize atan(x)', -Math.PI / 2], ['maximize atan(x)', Math.PI / 2], ['minimize 1/x\nx >= 1', 0], ['minimize 1/x + 5\nx >= 1', 5], ['minimize atan(x) + y^2\nx + z = 3', -Math.PI / 2]]) {
    const r = solve(build(sheet));
    eq([r.status, r.trust, r.attained, has(r, 'N_LEVELS_OFF')], ['optimal', 'unproven', false, true], sheet);
    near(r.f, limit, 1e-9, sheet);
  }
});

test('a goal stopped by a distant bound does not report a limit', () => {
  const r = solve(build('minimize 1/x\nx >= 1\nx <= 1000000000000'));
  eq(has(r, 'N_LEVELS_OFF'), false);
});

test('a goal that runs away is still unbounded', () => {
  for (const sheet of ['maximize x^2', 'minimize x^3', 'minimize sin(x) + x', 'maximize ln(x)', 'maximize sqrt(x)', 'minimize atan(x) + 0.000000001*x', 'minimize atan(x) - y^2']) {
    const r = solve(build(sheet));
    eq([r.status, has(r, 'N_UNSETTLED'), has(r, 'N_LEVELS_OFF')], ['unbounded', false, false], sheet);
  }
});
