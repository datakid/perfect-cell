import { test, eq, ok, near } from '../lib/t.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { solveExact, fromFloats } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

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

function randomLP(r, kind, maxN = 40, maxM = 60) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(2, maxN);
  const m = int(1, maxM);
  const x0 = Array.from({ length: n }, () => int(0, 10));
  const rows = [];
  for (let i = 0; i < m; i++) {
    const a = Array.from({ length: n }, () => (r() < 0.2 ? int(-9, 9) : 0));
    const ax = a.reduce((s, v, j) => s + v * x0[j], 0);
    const op = r() < 0.12 ? '=' : r() < 0.5 ? '<=' : '>=';
    const slack = kind === 'degenerate' ? 0 : kind === 'infeasible' ? int(-25, 25) : int(0, 8);
    rows.push({ a, op, b: op === '<=' ? ax + slack : op === '>=' ? ax - slack : ax });
  }
  const lo = Array.from({ length: n }, () => (r() < 0.8 ? 0 : -INF));
  const hi = Array.from({ length: n }, () => (kind === 'unbounded' ? INF : r() < 0.7 ? 20 : INF));
  return { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-9, 9)) };
}

test('P-lp-core: on 240 random LPs (n <= 40, m <= 60, density 0.2) the revised and tableau cores give the same status and the same objective', () => {
  const r = rng(8080);
  const seen = {};
  for (let i = 0; i < 240; i++) {
    const kind = ['feasible', 'degenerate', 'infeasible', 'unbounded'][i % 4];
    const p = randomLP(r, kind);
    const tableau = solveLP(p);
    const revised = solveLP({ ...p, core: 'revised' });
    eq(revised.status, tableau.status, 'case ' + i + ' ' + kind);
    seen[tableau.status] = (seen[tableau.status] ?? 0) + 1;
    if (tableau.status === 'optimal') near(revised.f, tableau.f, 1e-9 * Math.max(1, Math.abs(tableau.f)), 'case ' + i + ' ' + kind);
  }
  ok(seen.optimal > 80 && seen.infeasible > 15 && seen.unbounded > 15, JSON.stringify(seen));
});

test('P-lp-core: 100 smaller ones (n <= 12, m <= 18) are also settled exactly, and the revised core agrees with the exact status and value', () => {
  const r = rng(8081);
  let checked = 0;
  for (let i = 0; i < 100; i++) {
    const kind = ['feasible', 'degenerate', 'infeasible', 'unbounded'][i % 4];
    const p = randomLP(r, kind, 12, 18);
    const revised = solveLP({ ...p, core: 'revised' });
    const exact = solveExact(fromFloats(p), new Budget(1e13));
    if (exact.status === 'limit') continue;
    checked++;
    eq(revised.status, exact.status, 'case ' + i + ' ' + kind);
    if (exact.status === 'optimal') near(revised.f, Q.toNumber(exact.f), 1e-8 * Math.max(1, Math.abs(revised.f)), 'case ' + i);
  }
  ok(checked >= 90, 'checked ' + checked);
});
