import { BUDGET } from '../constants.js';
import { simplex } from './lp/tableau.js';

export function milp(L, ints, R, tol = { feas: 1e-7, whole: 1e-6 }) {
  const n = L.c.length; let best = null, cut = false, frac = false, unb = null;
  R.work = R.work || 0;
  const go = ex => {
    const over = R.work > (R.limit ?? Infinity);
    if (over) R.stopped ??= 'branch and bound';
    if (R.nodes++ > 3000 || R.work > BUDGET.exact || over) { cut = true; return; }
    const r = simplex(L.A.concat(ex.map(e => e[0])), L.ops.concat(ex.map(e => e[1])), L.b.concat(ex.map(e => e[2])), L.c, tol.feas, R);
    if (!r) { cut = true; return; }
    if (r.status === 'unbounded') { unb = r; return; }
    if (r.status !== 'optimal') return;
    frac = true;
    if (best && r.f >= best.f - 1e-9) return;
    const i = ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > tol.whole);
    if (i === undefined) { ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
    const fl = Math.floor(r.x[i]), u = Array(n).fill(0); u[i] = 1;
    const dn = ex.concat([[u, '<', fl]]), up = ex.concat([[u, '>', fl + 1]]);
    for (const e of r.x[i] - fl < .5 ? [dn, up] : [up, dn]) go(e);
  };
  go([]);
  if (unb) return unb;
  if (best) return { ...best, cut };
  return cut ? null : { status: 'infeasible', frac };
}

