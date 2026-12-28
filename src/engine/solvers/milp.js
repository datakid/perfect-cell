import { BUDGET } from '../constants.js';
import { simplex } from './lp/tableau.js';
import { bestBound } from './best-bound.js';

const DIVE = 16;
const RETRY = 4e8;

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

export function milp(L, ints, R, tol = { feas: 1e-7, whole: 1e-6 }, step = 0, near = false, rows = null) {
  const open = r => !R.stopped && (r === null || r.cut);
  let found = branch(L, ints, R, tol, step, near, false, BUDGET.exact);
  if (step && open(found)) {
    R.nodes = 0;
    found = branch(L, ints, R, tol, step, near, true, R.work + RETRY) ?? found;
  }
  if (!near || !open(found)) return found;
  const last = bestBound(L, ints, R, tol, step, found, rows ? rows() : null);
  if (!last || last.status !== 'optimal' || last.cut || !step || !loose(L, ints, R, tol)) return last;
  const closer = nearest(L, ints, R, tol, last, step);
  return closer ? { ...last, x: closer } : last;
}

function branch(L, ints, R, tol, step, near, pruned, cap) {
  const n = L.c.length; let best = null, cut = false, frac = false, unb = null, deep = false;
  R.work = R.work || 0;
  R.seen = new Map();
  const go = ex => {
    if (R.nodes++ > 3000 || R.work > cap || R.stopped) { cut = true; return; }
    const r = simplex(L.A.concat(ex.map(e => e[0])), L.ops.concat(ex.map(e => e[1])), L.b.concat(ex.map(e => e[2])), L.c, tol.feas, R);
    if (!r) { cut = true; return; }
    R.seen.set(keyOf(n, ex), { ex, status: r.status, basis: r.basis });
    if (r.status === 'unbounded') { unb = r; return; }
    if (r.status !== 'optimal') return;
    frac = true;
    if (best && r.f >= best.f - ((deep || pruned) && step ? step * 0.999 : 1e-9)) return;
    const i = ints.find(j => Math.abs(r.x[j] - Math.round(r.x[j])) > tol.whole);
    if (i === undefined) { ints.forEach(j => r.x[j] = Math.round(r.x[j])); best = r; return; }
    const fl = Math.floor(r.x[i]), u = Array(n).fill(0); u[i] = 1;
    const dn = ex.concat([[u, '<', fl]]), up = ex.concat([[u, '>', fl + 1]]);
    const order = r.x[i] - fl < .5 ? [dn, up] : [up, dn];
    if (!best && ex.length >= DIVE) deep = true;
    if (!best && ex.length >= DIVE) order.sort((p, q) => (r.x[i] > 0 ? p === dn : p === up) ? -1 : 1);
    for (const e of order) go(e);
  };
  go([]);
  if (unb) return unb;
  if (best && near && (deep || pruned) && !cut && loose(L, ints, R, tol)) {
    const closer = nearest(L, ints, R, tol, best, step);
    if (closer) best = { ...best, x: closer };
  }
  if (best) return { ...best, cut };
  return cut ? null : { status: 'infeasible', frac };
}

function loose(L, ints, R, tol) {
  const n = L.c.length;
  for (const j of ints.slice(0, 12)) {
    for (const sign of [1, -1]) {
      const c = Array(n).fill(0);
      c[j] = sign;
      const q = simplex(L.A, L.ops, L.b, c, tol.feas, R);
      if (q && q.status === 'unbounded') return true;
    }
  }
  return false;
}

function nearest(L, ints, R, tol, best, step) {
  const n = L.c.length, k = ints.length;
  const pad = row => row.concat(Array(k).fill(0));
  const A = L.A.map(pad), ops = L.ops.slice(), b = L.b.slice();
  ints.forEach((j, m) => {
    for (const sign of [-1, 1]) {
      const row = Array(n + k).fill(0);
      row[n + m] = 1;
      row[j] = sign;
      A.push(row);
      ops.push('>');
      b.push(0);
    }
  });
  A.push(pad(L.c));
  ops.push('<');
  b.push(best.f + (step ? step * 0.001 : 1e-7));
  const M2 = { A, ops, b, c: Array(n).fill(0).concat(Array(k).fill(1)) };
  const R2 = { work: 0, nodes: 0, limit: R.limit, notes: [], stopped: null };
  const found = milp(M2, ints, R2, tol);
  R.work += R2.work;
  if (!found || found.status !== 'optimal' || found.cut) return null;
  const x = Array.from(found.x).slice(0, n);
  ints.forEach(j => { x[j] = Math.round(x[j]); });
  return x;
}
