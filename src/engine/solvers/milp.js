import { BUDGET } from '../constants.js';
import { simplex } from './lp/tableau.js';

const DIVE = 16;

export function nodeKey(lo, hi) {
  return lo.join() + '|' + hi.join();
}

function keyOf(n, ex) {
  const lo = Array(n).fill(null);
  const hi = Array(n).fill(null);
  for (const [u, op, v] of ex) {
    const j = u.indexOf(1);
    if (op === '>') lo[j] = lo[j] === null ? v : Math.max(lo[j], v);
    else hi[j] = hi[j] === null ? v : Math.min(hi[j], v);
  }
  return nodeKey(lo, hi);
}

export function milp(L, ints, R, tol = { feas: 1e-7, whole: 1e-6 }) {
  const n = L.c.length; let best = null, cut = false, frac = false, unb = null;
  R.work = R.work || 0;
  R.seen = new Map();
  const go = ex => {
    if (R.nodes++ > 3000 || R.work > BUDGET.exact || R.stopped) { cut = true; return; }
    const r = simplex(L.A.concat(ex.map(e => e[0])), L.ops.concat(ex.map(e => e[1])), L.b.concat(ex.map(e => e[2])), L.c, tol.feas, R);
    if (!r) { cut = true; return; }
    R.seen.set(keyOf(n, ex), { ex, status: r.status, basis: r.basis });
    if (r.status === 'unbounded') { unb = r; return; }
    if (r.status !== 'optimal') return;
    frac = true;
    if (best && r.f >= best.f - 1e-9) return;
    const i = ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > tol.whole);
    if (i === undefined) { ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
    const fl = Math.floor(r.x[i]), u = Array(n).fill(0); u[i] = 1;
    const dn = ex.concat([[u, '<', fl]]), up = ex.concat([[u, '>', fl + 1]]);
    const order = r.x[i] - fl < .5 ? [dn, up] : [up, dn];
    if (!best && ex.length >= DIVE) {
      const bound = e => {
        const q = simplex(L.A.concat(e.map(k => k[0])), L.ops.concat(e.map(k => k[1])), L.b.concat(e.map(k => k[2])), L.c, tol.feas, R);
        return q && q.status === 'optimal' ? q.f : q ? Infinity : -Infinity;
      };
      const [a, b] = order.map(bound);
      if (b < a) order.reverse();
      else if (a === b) order.splice(0, 2, dn, up);
    }
    for (const e of order) go(e);
  };
  go([]);
  if (unb) return unb;
  if (best) return { ...best, cut };
  return cut ? null : { status: 'infeasible', frac };
}

