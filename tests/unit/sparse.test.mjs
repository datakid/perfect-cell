import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/model/build.js';
import { solve } from '../../src/engine/solve.js';
import { solveSparse } from '../../src/engine/solvers/lp/sparse.js';
import { linear, simplex } from '../../src/engine/solvers/lp/tableau.js';
import { FAMILIES } from '../gen/lp.mjs';
import { sheetOf } from '../bench/sheets.mjs';

test('the sparse simplex agrees with the tableau on small generated sheets', () => {
  for (const args of [['cover', 1, 20, 45, 4], ['cover', 2, 30, 60, 4], ['randomSparse', 1, 20, 60, 5]]) {
    const [family, ...rest] = args;
    const L = linear(build(sheetOf(FAMILIES[family](...rest))));
    const fast = solveSparse(L.A, L.ops, L.b, L.c), slow = simplex(L.A, L.ops, L.b, L.c, 1e-7, { work: 0 });
    ok(fast && slow.status === 'optimal', args.join());
    const f = slow.x.reduce((s, v, j) => s + v * L.c[j], 0);
    ok(Math.abs(fast.f - f) <= 1e-6 * (1 + Math.abs(f)), args.join() + ' ' + fast.f + ' ' + f);
  }
});

test('a large linear sheet is solved by the sparse path and claims no exact proof', () => {
  const R = solve(build(sheetOf(FAMILIES.cover(1, 400, 1200, 4))));
  eq([R.status, R.trust, R.method], ['optimal', 'verified', 'sparse revised simplex']);
  ok(R.resid <= 1e-6);
});
