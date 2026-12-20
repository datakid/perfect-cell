import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { findGap } from '../../src/engine/solvers/gap-sheet.js';
import { gapProbe } from '../../src/engine/audit/enclosure.js';

const found = sheet => { const M = build(sheet); return { M, g: findGap(M, { charge: () => true }) }; };


const gridBest = (f, lo, hi, sign) => { let best = Infinity; for (let i = 0; i <= 200000; i++) best = Math.min(best, sign * f(lo + (hi - lo) * i / 200000)); return sign * best; };

test('a proof that the checker would need too much work for is left out and the answer stays unproven', () => {
  const cases = [
    ['minimize x^4 - 3 * x^2 + x\nx between -3 and 3', x => x ** 4 - 3 * x * x + x, -3, 3, 1],
    ['minimize x^2 + 1 / x\nx between 0.2 and 4', x => x * x + 1 / x, 0.2, 4, 1],
    ['minimize x^3 - 3 * x\nx between 0 and 3', x => x ** 3 - 3 * x, 0, 3, 1],
    ['minimize x^2 + 4 / x\nx between 0.5 and 5', x => x * x + 4 / x, 0.5, 5, 1],
    ['minimize x^4 + x^2 - 3 * x\nx between -2 and 2', x => x ** 4 + x * x - 3 * x, -2, 2, 1],
    ['maximize 3 * x - x^4\nx between -2 and 2', x => 3 * x - x ** 4, -2, 2, -1]
  ];
  for (const [sheet, f, lo, hi, sign] of cases) {
    const r = solve(build(sheet));
    eq([r.status, r.trust], ['optimal', 'unproven'], sheet);
    const best = gridBest(f, lo, hi, sign);
    ok(Math.abs(r.f - best) <= 1e-6 * (1 + Math.abs(best)), sheet + ' ' + [r.f, best]);
  }
});

test('a proof inside the work cap is still enclosed', () => {
  eq(solve(build('maximize 1 + x + 5 * x^2 + 2 * x^3 + 7 * x^4 + 8 * x^5 + 3 * x^6\nx between -8 and -6')).trust, 'enclosed');
  eq(solve(build('minimize 0 + 0.01*x^2 - 1/(1 + 100*(x-3.7)^2) - 1/(1 + 100*(x+2.3)^2)\nx between -5 and 5')).trust, 'enclosed');
  eq(solve(build('maximize -3 - 2 * x - x^2 - 3 * x^3 - x^4 + 2 * x^5\nx between -2 and 2')).trust, 'enclosed');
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
