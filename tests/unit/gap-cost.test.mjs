import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { findGap } from '../../src/engine/solvers/gap-sheet.js';
import { gapProbe } from '../../src/engine/audit/enclosure.js';

const found = sheet => { const M = build(sheet); return { M, g: findGap(M, { charge: () => true }) }; };

test('a proof that the checker would need too much work for is left out and the answer stays unproven', () => {
  const r = solve(build('minimize x^4 - 3 * x^2 + x\nx between -3 and 3'));
  eq([r.status, r.trust], ['optimal', 'unproven']);
  ok(Math.abs(r.f + 3.513905) < 1e-5, String(r.f));
  const q = solve(build('minimize x^2 + 1 / x\nx between 0.2 and 4'));
  eq(q.trust, 'unproven');
  ok(Math.abs(q.f - 1.889882) < 1e-5, String(q.f));
});

test('a proof inside the work cap is still enclosed', () => {
  eq(solve(build('minimize x^3 - 3 * x\nx between 0 and 3')).trust, 'enclosed');
  eq(solve(build('minimize x^2 + 4 / x\nx between 0.5 and 5')).trust, 'enclosed');
});

test('the work count of the checker is the same on every run', () => {
  const { M, g } = found('minimize x^3 - 3 * x\nx between 0 and 3');
  const a = gapProbe(M, g.certificate, 32), b = gapProbe(M, g.certificate, 32);
  eq(a, b);
  ok(a.units > 0 && !a.complete, JSON.stringify(a));
});

test('a small proof finishes inside the probe and says so', () => {
  const { M, g } = found('maximize 1 + x + 5 * x^2 + 2 * x^3 + 7 * x^4 + 8 * x^5 + 3 * x^6\nx between -8 and -6');
  const p = gapProbe(M, g.certificate, 32);
  eq(p.complete, true);
  ok(p.units > 0);
});

test('a goal the exact checker does not read costs nothing and is not an error', () => {
  const { M, g } = found('minimize exp(x) - 2 * x\nx between -5 and 5');
  eq(gapProbe(M, g.certificate, 32), { complete: false, units: 0 });
});

test('the search reports how many regions it used', () => {
  const { g } = found('minimize x^3 - 3 * x\nx between 0 and 3');
  ok(Number.isInteger(g.regions) && g.regions > 100 && g.regions <= 3000, String(g.regions));
});
