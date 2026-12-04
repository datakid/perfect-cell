import { test, eq, ok } from '../lib/t.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { solveExact, fromFloats, verifyOptimal, verifyInfeasible, verifyUnbounded } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randomLP(r, maxN, maxM) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = 1 + Math.floor(r() * maxN);
  const m = Math.floor(r() * (maxM + 1));
  const rows = [];
  for (let i = 0; i < m; i++) {
    const op = r() < 0.15 ? '=' : r() < 0.5 ? '<=' : '>=';
    rows.push({ a: Array.from({ length: n }, () => (r() < 0.3 ? 0 : int(-9, 9))), op, b: int(-20, 20) });
  }
  const lo = Array.from({ length: n }, () => int(-6, 0));
  const hi = lo.map(v => v + int(0, 12));
  return { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-9, 9)) };
}

const describe = p => JSON.stringify(p);

test('P-lp: random bounded LPs (n <= 5, m <= 8): exact and float status and value equal exact vertex enumeration, every exact answer verifies', () => {
  const r = rng(4242);
  let optimal = 0;
  for (let i = 0; i < 400; i++) {
    const p = randomLP(r, 5, 8);
    const ref = solveByVertices(p);
    const ex = fromFloats(p);
    const exact = solveExact(ex, new Budget(1e12));
    eq(exact.status, ref.status, 'exact status ' + describe(p));
    const float = solveLP(p);
    eq(float.status, ref.status, 'float status ' + describe(p));
    if (ref.status === 'optimal') {
      optimal++;
      eq(Q.toString(exact.f), ref.value, 'exact value ' + describe(p));
      ok(verifyOptimal(ex, exact.x, exact.y), 'optimality certificate ' + describe(p));
      const [num, den] = ref.value.split('/');
      ok(Math.abs(float.f - Number(num) / Number(den ?? 1)) <= 1e-9 * Math.max(1, Math.abs(float.f)), 'float value ' + describe(p));
    } else if (exact.crossed === undefined) ok(verifyInfeasible(ex, exact.farkas), 'farkas ' + describe(p));
  }
  ok(optimal > 100, 'optimal count ' + optimal);
});

test('P-lp: with some bounds removed, exact unbounded results come with rays that verify and agree with the reference', () => {
  const r = rng(515);
  let unbounded = 0;
  for (let i = 0; i < 250; i++) {
    const p = randomLP(r, 4, 6);
    for (let j = 0; j < p.n; j++) {
      if (r() < 0.4) p.hi[j] = INF;
      if (r() < 0.3) p.lo[j] = -INF;
    }
    const ref = solveByVertices(p);
    const ex = fromFloats(p);
    const exact = solveExact(ex, new Budget(1e12));
    eq(exact.status, ref.status, describe(p));
    if (ref.status === 'unbounded') {
      unbounded++;
      ok(verifyUnbounded(ex, exact.x, exact.ray), 'ray ' + describe(p));
    }
    if (ref.status === 'optimal') {
      eq(Q.toString(exact.f), ref.value, describe(p));
      ok(verifyOptimal(ex, exact.x, exact.y), describe(p));
    }
  }
  ok(unbounded > 15, 'unbounded count ' + unbounded);
});

test('P-lp: exact results are independent of the order of the rows', () => {
  const r = rng(808);
  for (let i = 0; i < 120; i++) {
    const p = randomLP(r, 4, 6);
    const shuffled = { ...p, rows: p.rows.slice().reverse() };
    const a = solveExact(fromFloats(p), new Budget(1e12));
    const b = solveExact(fromFloats(shuffled), new Budget(1e12));
    eq(a.status, b.status, describe(p));
    if (a.status === 'optimal') eq(Q.toString(a.f), Q.toString(b.f), describe(p));
  }
});
