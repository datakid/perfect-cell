import { test, eq, ok, near } from '../lib/t.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { solveRevised } from '../../src/engine/solvers/lp/revised.js';
import { solveExact, fromFloats } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = Array(n).fill(0), hi = Array(n).fill(INF), extra = {}) => ({ n, rows, lo, hi, c, ...extra });
const revised = p => solveLP({ ...p, core: 'revised' });
const KEYS = ['basis', 'd', 'f', 'farkas', 'ray', 'status', 'x', 'y'];
const TOL = 1e-7;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const dot = (a, x) => a.reduce((s, v, j) => s + v * x[j], 0);

function kkt(p, r) {
  const bad = [];
  p.rows.forEach((k, i) => {
    const v = dot(k.a, r.x);
    if (k.op === '<=' && v > k.b + TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' above');
    if (k.op === '>=' && v < k.b - TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' below');
    if (k.op === '=' && Math.abs(v - k.b) > TOL * (1 + Math.abs(k.b))) bad.push('row ' + i + ' off');
  });
  for (let j = 0; j < p.n; j++) {
    if (r.x[j] < p.lo[j] - TOL * (1 + Math.abs(p.lo[j])) || r.x[j] > p.hi[j] + TOL * (1 + Math.abs(p.hi[j]))) bad.push('bound ' + j);
    const d = p.c[j] - p.rows.reduce((s, k, i) => s + r.y[i] * k.a[j], 0);
    if (Math.abs(d - r.d[j]) > TOL * (1 + Math.abs(d))) bad.push('reduced cost ' + j + ' ' + d + ' vs ' + r.d[j]);
    const atLo = Number.isFinite(p.lo[j]) && Math.abs(r.x[j] - p.lo[j]) <= TOL * (1 + Math.abs(p.lo[j]));
    const atHi = Number.isFinite(p.hi[j]) && Math.abs(r.x[j] - p.hi[j]) <= TOL * (1 + Math.abs(p.hi[j]));
    if (atLo && atHi) continue;
    if (atLo ? d < -TOL * 10 : atHi ? d > TOL * 10 : Math.abs(d) > TOL * 10) bad.push('dual sign ' + j + ' d=' + d);
  }
  p.rows.forEach((k, i) => {
    const gap = k.b - dot(k.a, r.x);
    const tight = Math.abs(gap) <= TOL * (1 + Math.abs(k.b));
    if (k.op === '=') return;
    if (!tight && Math.abs(r.y[i]) > TOL * 10) bad.push('slack row ' + i + ' has price ' + r.y[i]);
    if (tight && (k.op === '<=' ? r.y[i] > TOL * 10 : r.y[i] < -TOL * 10)) bad.push('sign of price ' + i);
  });
  if (Math.abs(dot(p.c, r.x) - r.f) > TOL * (1 + Math.abs(r.f))) bad.push('objective');
  return bad;
}

function solveDense(M, b) {
  const m = b.length;
  const A = M.map((rw, i) => [...rw, b[i]]);
  for (let c = 0; c < m; c++) {
    let p = c;
    for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < m; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let t = c; t <= m; t++) A[r][t] -= f * A[c][t];
    }
  }
  return A.map((rw, i) => rw[m] / rw[i]);
}

function basisPoint(p, r) {
  const m = p.rows.length;
  const { head, atUpper } = r.basis;
  const total = p.n + m;
  const column = j => p.rows.map((k, i) => (j < p.n ? k.a[j] : i === j - p.n ? 1 : 0));
  const range = j => (j < p.n ? [p.lo[j], p.hi[j]] : p.rows[j - p.n].op === '<=' ? [0, INF] : p.rows[j - p.n].op === '>=' ? [-INF, 0] : [0, 0]);
  const rest = p.rows.map(k => k.b);
  const held = new Map();
  for (let j = 0; j < total; j++) {
    if (head.includes(j)) continue;
    const [lo, hi] = range(j);
    const v = atUpper[j] ? hi : Number.isFinite(lo) ? lo : Number.isFinite(hi) ? hi : 0;
    held.set(j, v);
    column(j).forEach((a, i) => {
      rest[i] -= a * v;
    });
  }
  const B = p.rows.map((_, i) => head.map(h => column(h)[i]));
  const xb = solveDense(B, rest);
  return xb && Array.from({ length: p.n }, (_, j) => (head.includes(j) ? xb[head.indexOf(j)] : held.get(j)));
}

test('revised: a small optimum with the full result', () => {
  const r = revised(lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]));
  eq(Object.keys(r).sort(), KEYS);
  eq(r.status, 'optimal');
  near(r.f, -8, 1e-12);
  ok(r.x instanceof Float64Array && r.y instanceof Float64Array && r.d instanceof Float64Array);
  near(r.y[0], -2, 1e-12);
  near(r.y[1], 0, 1e-12);
  near(r.d[0], 1, 1e-12);
  near(r.d[1], 0, 1e-12);
  eq(r.basis.head.slice().sort(), [1, 3]);
  eq([r.ray, r.farkas], [null, null]);
});

test('revised: the same hand cases as the tableau, with bounds handled natively', () => {
  const cases = [
    [lp(1, [row([1], '=', 2.5)], [1], [-INF], [INF]), 'optimal', 2.5],
    [lp(1, [row([1], '>=', 2.5)], [1], [-INF], [INF]), 'optimal', 2.5],
    [lp(1, [row([1], '<=', 2.5)], [-1], [-INF], [INF]), 'optimal', -2.5],
    [lp(2, [row([1, 1], '>=', -10), row([1, -1], '<=', 3)], [1, 1], [-INF, -INF], [INF, INF]), 'optimal', -10],
    [lp(3, [], [1, -1, 0], [-2, 1, 0], [5, 7, 0]), 'optimal', -9],
    [lp(2, [row([1, 1], '<=', 10)], [-1, -1], [3, 0], [3, INF]), 'optimal', -10],
    [lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1], [-INF], [INF]), 'infeasible', null],
    [lp(2, [], [1, 1], [0, 5], [1, 4]), 'infeasible', null],
    [lp(1, [], [-1]), 'unbounded', null],
    [lp(2, [row([0, 0], '=', 1)], [1, 1]), 'infeasible', null],
    [lp(2, [row([1, 1], '<=', 4), row([2, 2], '<=', 8), row([1, 0], '<=', 4), row([0, 0], '<=', 5), row([0, 1], '<=', 4)], [-1, -1]), 'optimal', -4]
  ];
  for (const [p, status, f] of cases) {
    const r = revised(p);
    eq(r.status, status, JSON.stringify(p, (k, v) => (v === INF ? 'inf' : v === -INF ? '-inf' : v)));
    if (f !== null) near(r.f, f, 1e-9);
  }
});

test('revised: no variables and no rows follow the same rules as the tableau route', () => {
  eq(revised({ n: 0, rows: [row([], '<=', 1)], lo: [], hi: [], c: [] }).status, 'optimal');
  eq(revised({ n: 0, rows: [row([], '>=', 1)], lo: [], hi: [], c: [] }).status, 'infeasible');
  eq(revised(lp(2, [], [1, 1])).status, 'optimal');
  eq(revised(lp(2, [], [1, 1], [0, 0], [1, 1])).f, 0);
});

test('revised: an optimal result is certified by independent KKT checks, a basis that reproduces the point, and the exact solver', () => {
  const cases = [
    lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]),
    lp(3, [row([1, 2, 3], '<=', 12), row([3, 1, 0], '>=', 1), row([1, 1, 1], '=', 5)], [1, -2, 0.5], [0, -1, 0], [10, INF, 4]),
    lp(2, [row([1, 1], '>=', 4), row([1, -1], '<=', 1)], [2, 1], [-INF, 0], [INF, 10]),
    lp(4, [row([1, 1, 1, 1], '<=', 10), row([1, -1, 0, 0], '>=', -2), row([0, 0, 1, -1], '=', 1)], [-1, -2, -3, -4], [0, 0, 0, 0], [6, 6, 6, 6])
  ];
  for (const p of cases) {
    const r = revised(p);
    eq(r.status, 'optimal');
    eq(kkt(p, r), []);
    const re = basisPoint(p, r);
    ok(re !== null);
    re.forEach((v, j) => near(v, r.x[j], 1e-7));
    eq(r.basis.head.length, p.rows.length);
    eq(new Set(r.basis.head).size, p.rows.length);
    ok(r.basis.head.every(h => h < p.n + p.rows.length));
    const exact = solveExact(fromFloats(p), new Budget(1e12));
    near(Q.toNumber(exact.f), r.f, 1e-9 * Math.max(1, Math.abs(r.f)));
  }
});

test('revised: an infeasible result carries a Farkas vector that proves it', () => {
  const cases = [
    lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1], [-INF], [INF]),
    lp(2, [row([1, 1], '>=', 10)], [1, 1], [0, 0], [3, 4]),
    lp(2, [row([1, 1], '=', 4), row([2, 2], '=', 9)], [1, 1], [-INF, -INF], [INF, INF]),
    lp(2, [row([1, 0], '>=', 5), row([1, 0], '<=', 3), row([0, 1], '<=', 10)], [0, 0])
  ];
  for (const p of cases) {
    const r = revised(p);
    eq(r.status, 'infeasible');
    eq([r.x, r.f], [null, null]);
    let reach = 0;
    let rhs = 0;
    p.rows.forEach((k, i) => {
      if (k.op === '<=') ok(r.farkas[i] <= 1e-9, 'sign of <= multiplier');
      if (k.op === '>=') ok(r.farkas[i] >= -1e-9, 'sign of >= multiplier');
      rhs += r.farkas[i] * k.b;
    });
    for (let j = 0; j < p.n; j++) {
      const g = p.rows.reduce((s, k, i) => s + r.farkas[i] * k.a[j], 0);
      if (Math.abs(g) < 1e-9) continue;
      const bound = g > 0 ? p.hi[j] : p.lo[j];
      ok(Number.isFinite(bound), 'the box must be finite where the multiplier needs it');
      reach += g * bound;
    }
    ok(reach < rhs - 1e-9, 'farkas reach ' + reach + ' below ' + rhs);
  }
});

test('revised: an unbounded result carries a feasible point and a ray', () => {
  const cases = [
    lp(2, [row([1, -1], '<=', 3)], [-1, 0]),
    lp(1, [], [1], [-INF], [INF]),
    lp(2, [row([1, 1], '>=', 1), row([1, -1], '>=', 0)], [-1, -1], [0, 0], [INF, INF])
  ];
  for (const p of cases) {
    const r = revised(p);
    eq(r.status, 'unbounded');
    p.rows.forEach(k => {
      const v = dot(k.a, r.x);
      if (k.op === '<=') ok(v <= k.b + TOL);
      if (k.op === '>=') ok(v >= k.b - TOL);
      const w = dot(k.a, r.ray);
      if (k.op === '<=') ok(w <= TOL);
      if (k.op === '>=') ok(w >= -TOL);
      if (k.op === '=') ok(Math.abs(w) <= TOL);
    });
    for (let j = 0; j < p.n; j++) {
      if (r.ray[j] > TOL) ok(p.hi[j] === INF);
      if (r.ray[j] < -TOL) ok(p.lo[j] === -INF);
    }
    ok(dot(p.c, r.ray) < -TOL);
  }
});

test('revised: Beale cycling example and a degenerate vertex terminate at the optimum', () => {
  const beale = lp(4, [row([0.25, -8, -1, 9], '<=', 0), row([0.5, -12, -0.5, 3], '<=', 0), row([0, 0, 1, 0], '<=', 1)], [-0.75, 20, -0.5, 6]);
  near(revised(beale).f, -1.25, 1e-9);
  const rows = [row([1, 0, 0], '<=', 0), row([0, 1, 0], '<=', 0), row([0, 0, 1], '<=', 0), row([1, 1, 1], '<=', 0), row([1, 2, 3], '<=', 0)];
  near(revised(lp(3, rows, [-1, -1, -1])).f, 0, 1e-12);
});

function kleeMinty(n) {
  const rows = [];
  for (let i = 0; i < n; i++) {
    const a = Array(n).fill(0);
    for (let j = 0; j < i; j++) a[j] = 2 * 10 ** (i - j);
    a[i] = 1;
    rows.push(row(a, '<=', 100 ** i));
  }
  return lp(n, rows, Array.from({ length: n }, (_, j) => -(10 ** (n - 1 - j))));
}

function feasibleLP(r, n, m, density) {
  const int = (lo, hi) => lo + Math.floor(r() * (hi - lo + 1));
  const x0 = Array.from({ length: n }, () => int(0, 10));
  const rows = [];
  for (let i = 0; i < m; i++) {
    const a = Array.from({ length: n }, () => (r() < density ? int(-9, 9) : 0));
    const ax = dot(a, x0);
    const op = r() < 0.05 ? '=' : r() < 0.5 ? '<=' : '>=';
    const slack = int(0, 8);
    rows.push(row(a, op, op === '<=' ? ax + slack : op === '>=' ? ax - slack : ax));
  }
  return lp(n, rows, Array.from({ length: n }, () => int(-9, 9)), Array(n).fill(0), Array(n).fill(20));
}

test('revised: Klee-Minty reaches the optimum and its certificate checks out', () => {
  const p = kleeMinty(8);
  const r = solveRevised({ ...p, budget: new Budget(Infinity) });
  eq(r.status, 'optimal');
  near(r.f, -(100 ** 7), 1e-6 * 100 ** 7);
  eq(kkt(p, r), []);
  near(solveLP(p).f, r.f, 1e-9 * Math.abs(r.f));
});

test('revised: a solve with several refactorisations agrees with the tableau and with the KKT conditions', () => {
  const r = rng(99);
  const p = feasibleLP(r, 60, 200, 0.1);
  const got = solveRevised({ ...p, budget: new Budget(Infinity) });
  eq(got.status, 'optimal');
  ok(got.iterations > 130, 'iterations ' + got.iterations);
  near(got.f, solveLP(p).f, 1e-9 * Math.max(1, Math.abs(got.f)));
  eq(kkt(p, got), []);
});

test('revised: a budget that is spent gives limit with no answer, and a solve charges the budget and its parent', () => {
  const p = lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]);
  const spent = solveLP({ ...p, core: 'revised', budget: new Budget(0) });
  eq([spent.status, spent.x, spent.f], ['limit', null, null]);
  const parent = new Budget(1e12);
  const child = parent.child(1e11);
  eq(solveLP({ ...p, core: 'revised', budget: child }).status, 'optimal');
  ok(child.work > 0);
  eq(parent.work, child.work);
  const big = feasibleLP(rng(99), 60, 200, 0.1);
  eq(solveLP({ ...big, core: 'revised', budget: new Budget(50000) }).status, 'limit');
});

test('revised: rows with wildly different scales give the same answer as when they are balanced', () => {
  const p = lp(2, [row([1e6, 1e6], '<=', 4e6), row([1, 0], '<=', 3)], [-1, -2]);
  const q = lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]);
  const a = revised(p);
  const b = revised(q);
  near(a.f, b.f, 1e-9);
  near(a.y[0], b.y[0] / 1e6, 1e-12);
  eq(kkt(p, a), []);
});

test('revised: free variables, equality chains and more than a refactor interval of pivots', () => {
  const n = 120;
  const rows = [];
  for (let i = 0; i < n - 1; i++) {
    const a = Array(n).fill(0);
    a[i] = 1;
    a[i + 1] = -1;
    rows.push(row(a, '<=', 1));
  }
  const sum = Array(n).fill(1);
  rows.push(row(sum, '=', 60));
  const p = lp(n, rows, Array.from({ length: n }, (_, j) => (j % 3) - 1), Array(n).fill(0), Array(n).fill(5));
  const r = revised(p);
  const t = solveLP(p);
  eq(r.status, t.status);
  near(r.f, t.f, 1e-8 * Math.max(1, Math.abs(t.f)));
  eq(kkt(p, r), []);
});

test('revised: 400 random small LPs agree with exact vertex enumeration', () => {
  const r = rng(2024);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
  for (let i = 0; i < 400; i++) {
    const n = int(1, 4);
    const m = int(0, 6);
    const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => (r() < 0.25 ? 0 : int(-9, 9))), ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1], int(-20, 20)));
    const boxed = r() < 0.75;
    const lo = Array.from({ length: n }, () => (boxed || r() < 0.5 ? int(-6, 0) : -INF));
    const hi = Array.from({ length: n }, (_, j) => (boxed || r() < 0.5 ? (lo[j] === -INF ? 0 : lo[j]) + int(0, 12) : INF));
    const p = { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-9, 9)) };
    const ref = solveByVertices(p);
    const got = revised(p);
    eq(got.status, ref.status, 'case ' + i);
    seen[ref.status]++;
    if (ref.status === 'optimal') {
      const [num, den] = ref.value.split('/');
      near(got.f, Number(num) / Number(den ?? 1), 1e-9 * Math.max(1, Math.abs(got.f)));
      eq(kkt(p, got), [], 'case ' + i);
    }
  }
  ok(seen.optimal > 150 && seen.infeasible > 20 && seen.unbounded > 10, JSON.stringify(seen));
});

function degenerateLP(seed, n = 20 + (seed % 5), m = 40 + (seed % 9)) {
  const r = rng(seed);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => (r() < 0.25 ? int(-9, 9) : 0)), r() < 0.5 ? '<=' : '>=', 0));
  return lp(n, rows, Array.from({ length: n }, () => int(-9, 9)), Array(n).fill(0), Array(n).fill(20));
}

const run = (p, extra = {}) => solveRevised({ ...p, budget: new Budget(Infinity), ...extra });

test('revised: pivot counts of fixed problems are pinned, so pricing, tie-breaking and bound flips cannot drift unnoticed', () => {
  const small = run(feasibleLP(rng(7), 40, 80, 0.2));
  eq([small.status, small.iterations], ['optimal', 158]);
  const large = run(feasibleLP(rng(99), 60, 200, 0.1));
  eq([large.status, large.iterations], ['optimal', 405]);
  eq(run(kleeMinty(8)).iterations, 15);
});

test('revised: a long run of degenerate pivots switches to Bland pricing, which finishes at the same optimum with more pivots', () => {
  for (const [seed, plain, forced] of [[3, 17, 50], [7, 12, 111]]) {
    const p = degenerateLP(seed);
    const a = run(p);
    const b = run(p, { stall: 3 });
    eq([a.status, a.iterations], ['optimal', plain]);
    eq([b.status, b.iterations], ['optimal', forced]);
    near(a.f, b.f, 1e-9 * Math.max(1, Math.abs(a.f)));
    near(a.f, solveLP(p).f, 1e-9 * Math.max(1, Math.abs(a.f)));
  }
  const never = run(degenerateLP(3), { stall: 1e9 });
  eq(never.iterations, 17);
});

test('revised: reduced costs below the tolerance of 1e-9 are ignored, larger ones are not', () => {
  near(run(lp(1, [row([1], '<=', 10)], [-1e-4])).f, -1e-3, 1e-12);
  eq(run(lp(1, [row([1], '<=', 10)], [-1e-10])).f, 0);
});

test('revised: a refactorisation that does not reproduce the equations is a numerical failure, never an answer', () => {
  const n = 8;
  const rows = Array.from({ length: n }, (_, i) => row(Array.from({ length: n }, (_, j) => 1 / (i + j + 1)), '=', i % 2 ? -1 : 1));
  const hilbert = lp(n, rows, Array(n).fill(0), Array(n).fill(-INF), Array(n).fill(INF));
  const r = run(hilbert);
  eq([r.status, r.reason, r.x], ['limit', 'numerics', null]);
  eq(revised(hilbert).status, 'limit');
});

test('revised: the residual check is relative to the size of the right-hand sides', () => {
  const p = lp(2, [row([1, 1], '=', 1e12), row([1, -1], '<=', 3e11)], [1, 2]);
  const r = run(p);
  eq(r.status, 'optimal');
  near(r.x[0], 6.5e11, 1);
  near(r.x[1], 3.5e11, 1);
});

test('revised: right-hand sides in the hundreds of billions that are not exact in binary still pass the relative residual check', () => {
  const r = run(lp(2, [row([1, 1], '=', 1e12 / 3), row([1, -1], '<=', 3e11 / 7)], [1, 2]));
  eq(r.status, 'optimal');
  near(r.x[0], 188095238095.2381, 1);
});

test('revised: Bland pricing starts only after a long run of degenerate pivots, and nondegenerate pivots reset the count', () => {
  const big = degenerateLP(100, 72, 119);
  eq(run(big).iterations, 65);
  eq(run(feasibleLP(rng(99), 60, 200, 0.1), { stall: 5 }).iterations, 405);
});

test('revised: the budget is polled before every pivot and ends the solve at once', () => {
  class Stopper extends Budget {
    constructor(after) {
      super(1e15);
      this.polls = 0;
      this.after = after;
    }

    charge(units) {
      this.work += units;
      return true;
    }

    get exhausted() {
      return ++this.polls > this.after;
    }
  }
  const p = feasibleLP(rng(7), 40, 80, 0.2);
  for (const after of [0, 1, 5]) {
    const stop = new Stopper(after);
    const r = solveRevised({ ...p, budget: stop });
    eq([r.status, r.reason], ['limit', 'budget']);
    eq(stop.polls, after + 1);
  }
});

test('revised: the feasibility tolerance of the problem decides a near miss', () => {
  const p = lp(1, [row([1], '>=', 1 + 1e-6), row([1], '<=', 1)], [1], [0], [5]);
  eq(solveLP({ ...p, core: 'revised', feas: 1e-5 }).status, 'optimal');
  eq(solveLP({ ...p, core: 'revised', feas: 1e-7 }).status, 'infeasible');
  eq(revised(p).status, 'infeasible');
});

test('revised: the slack of a satisfied equality row is basic and carries no at-upper flag', () => {
  const r = revised(lp(1, [row([1], '=', 2)], [-1], [0], [2]));
  eq(r.status, 'optimal');
  eq(r.basis, { head: [1], atUpper: [true, false] });
});

test('revised: only nonbasic variables carry an at-upper flag', () => {
  const r = revised(lp(2, [row([-2, -1], '>=', 0)], [0, 3], [-2, 0], [2, 1]));
  eq(r.status, 'optimal');
  eq(r.basis.head, [2]);
  eq(r.basis.atUpper, [false, false, false]);
});
