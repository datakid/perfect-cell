import { test, eq, ok, near, throws } from '../lib/t.mjs';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { Budget } from '../../src/engine/budget.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const free = n => Array(n).fill(-INF);
const open = n => Array(n).fill(INF);
const zeros = n => Array(n).fill(0);
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = zeros(n), hi = open(n), extra = {}) => ({ n, rows, lo, hi, c, ...extra });

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const feasible = (p, x, tol = 1e-6) => {
  for (const r of p.rows) {
    const v = r.a.reduce((s, a, j) => s + a * x[j], 0);
    if (r.op === '<=' && v > r.b + tol) return false;
    if (r.op === '>=' && v < r.b - tol) return false;
    if (r.op === '=' && Math.abs(v - r.b) > tol) return false;
  }
  return x.every((v, j) => v >= p.lo[j] - tol && v <= p.hi[j] + tol);
};

const objective = (p, x) => p.c.reduce((s, v, j) => s + v * x[j], 0);
const KEYS = ['basis', 'd', 'f', 'farkas', 'ray', 'status', 'x', 'y'];

test('solveLP: a small optimum with bounds from zero', () => {
  const r = solveLP(lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]));
  eq(r.status, 'optimal');
  near(r.f, -8, 1e-12);
  near(r.x[0], 0, 1e-9);
  near(r.x[1], 4, 1e-9);
});

test('solveLP: result shape has every key, a Float64Array for x, and nulls for the parts the tableau cannot give', () => {
  const r = solveLP(lp(2, [row([1, 1], '<=', 4)], [-1, -1]));
  eq(Object.keys(r).sort(), KEYS);
  ok(r.x instanceof Float64Array);
  eq([r.basis, r.y, r.d, r.ray, r.farkas], [null, null, null, null, null]);
});

test('solveLP: infeasible and unbounded results carry no point and no value', () => {
  for (const r of [solveLP(lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1])), solveLP(lp(1, [], [-1]))]) {
    eq(r.x, null);
    eq(r.f, null);
    eq(Object.keys(r).sort(), KEYS);
  }
  eq(solveLP(lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1])).status, 'infeasible');
  eq(solveLP(lp(1, [], [-1])).status, 'unbounded');
});

test('solveLP: every operator', () => {
  eq(solveLP(lp(1, [row([1], '=', 2.5)], [1], free(1), open(1))).x[0], 2.5);
  eq(solveLP(lp(1, [row([1], '>=', 2.5)], [1], free(1), open(1))).x[0], 2.5);
  eq(solveLP(lp(1, [row([1], '<=', 2.5)], [-1], free(1), open(1))).x[0], 2.5);
});

test('solveLP: free variables may go negative', () => {
  const r = solveLP(lp(2, [row([1, 1], '>=', -10), row([1, -1], '<=', 3)], [1, 1], free(2), open(2)));
  eq(r.status, 'optimal');
  near(r.f, -10, 1e-9);
  ok(r.x[0] + r.x[1] < -9.999999);
});

test('solveLP: bounds alone, no rows', () => {
  const r = solveLP(lp(3, [], [1, -1, 0], [-2, 1, 0], [5, 7, 0]));
  eq(r.status, 'optimal');
  near(r.x[0], -2, 1e-9);
  near(r.x[1], 7, 1e-9);
  near(r.f, -9, 1e-9);
});

test('solveLP: a fixed variable (lo equals hi) is held exactly', () => {
  const r = solveLP(lp(2, [row([1, 1], '<=', 10)], [-1, -1], [3, 0], [3, INF]));
  eq(r.status, 'optimal');
  near(r.x[0], 3, 1e-9);
  near(r.x[1], 7, 1e-9);
});

test('solveLP: crossed bounds are infeasible without solving anything', () => {
  const b = new Budget(1000);
  eq(solveLP(lp(2, [], [1, 1], [0, 5], [1, 4], { budget: b })).status, 'infeasible');
  eq(b.work, 0);
  eq(solveLP(lp(1, [], [1], [INF], [INF])).status, 'infeasible');
  eq(solveLP(lp(1, [], [1], [-INF], [-INF])).status, 'infeasible');
});

test('solveLP: no variables checks the constant rows', () => {
  const ok0 = solveLP({ n: 0, rows: [row([], '<=', 1), row([], '>=', -1), row([], '=', 0)], lo: [], hi: [], c: [] });
  eq(ok0.status, 'optimal');
  eq(ok0.f, 0);
  eq(ok0.x.length, 0);
  eq(solveLP({ n: 0, rows: [row([], '<=', -1)], lo: [], hi: [], c: [] }).status, 'infeasible');
  eq(solveLP({ n: 0, rows: [row([], '>=', 1)], lo: [], hi: [], c: [] }).status, 'infeasible');
  eq(solveLP({ n: 0, rows: [row([], '=', 1)], lo: [], hi: [], c: [] }).status, 'infeasible');
  eq(solveLP({ n: 0, rows: [], lo: [], hi: [], c: [] }).status, 'optimal');
});

test('solveLP: constant rows are judged with the feasibility tolerance scaled by the largest right-hand side', () => {
  const none = { n: 0, lo: [], hi: [], c: [] };
  eq(solveLP({ ...none, rows: [row([], '<=', -1e-9)] }).status, 'optimal');
  eq(solveLP({ ...none, rows: [row([], '>=', 1e-9)] }).status, 'optimal');
  eq(solveLP({ ...none, rows: [row([], '=', 1e-9)] }).status, 'optimal');
  eq(solveLP({ ...none, rows: [row([], '=', -1e-9)] }).status, 'optimal');
  eq(solveLP({ ...none, rows: [row([], '=', 1e-3)] }).status, 'infeasible');
  eq(solveLP({ ...none, rows: [row([], '<=', -0.05)] }).status, 'infeasible');
  eq(solveLP({ ...none, rows: [row([], '<=', -0.05), row([], '<=', 1e6)] }).status, 'optimal');
  eq(solveLP({ ...none, rows: [row([], '<=', -0.05), row([], '<=', 1e6)], feas: 1e-12 }).status, 'infeasible');
});

test('solveLP: numbers that break the tableau give limit, never a wrong answer', () => {
  const huge = lp(3, [row([1, 1e308, 1e300], '<=', 1e308), row([1e-300, 1e300, -2], '>=', 3), row([1e300, 1e154, 1e300], '>=', 1e154), row([-1e308, 0.5, 1e308], '=', 3)], [1e308, 1e154, 1e300]);
  const r = solveLP(huge);
  eq(r.status, 'limit');
  eq([r.x, r.f], [null, null]);
});

test('solveLP: redundant, degenerate and zero rows', () => {
  const r = solveLP(lp(2, [row([1, 1], '<=', 4), row([2, 2], '<=', 8), row([1, 0], '<=', 4), row([0, 0], '<=', 5), row([0, 1], '<=', 4)], [-1, -1]));
  eq(r.status, 'optimal');
  near(r.f, -4, 1e-9);
  eq(solveLP(lp(2, [row([0, 0], '=', 1)], [1, 1])).status, 'infeasible');
});

test('solveLP: the same problem twice gives identical bits and leaves the input alone', () => {
  const p = lp(3, [row([1, 2, 3], '<=', 12.5), row([3, 1, 0], '>=', 1), row([1, 1, 1], '=', 5)], [1, -2, 0.5], [0, -1, 0], [10, INF, 4]);
  const before = JSON.stringify(p, (k, v) => (v === INF ? 'inf' : v === -INF ? '-inf' : v));
  const a = solveLP(p);
  const b = solveLP(p);
  eq(a, b);
  eq(JSON.stringify(p, (k, v) => (v === INF ? 'inf' : v === -INF ? '-inf' : v)), before);
});

test('solveLP: typed arrays are accepted for rows, bounds and costs', () => {
  const r = solveLP({ n: 2, rows: [row(new Float64Array([1, 1]), '<=', 4)], lo: new Float64Array([0, 0]), hi: new Float64Array([INF, INF]), c: new Float64Array([-1, -2]) });
  eq(r.status, 'optimal');
  near(r.f, -8, 1e-9);
});

test('solveLP: an exhausted budget returns limit and does no work', () => {
  const b = new Budget(0);
  const r = solveLP(lp(2, [row([1, 1], '<=', 4)], [-1, -1], zeros(2), open(2), { budget: b }));
  eq(r.status, 'limit');
  eq(r.x, null);
  eq(b.work, 0);
});

test('solveLP: a solve charges the budget and a child budget charges its parent', () => {
  const parent = new Budget(1e9);
  const child = parent.child(1e8);
  const r = solveLP(lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2], zeros(2), open(2), { budget: child }));
  eq(r.status, 'optimal');
  ok(child.work > 0);
  eq(parent.work, child.work);
});

test('solveLP: a solve that exceeds nothing still reports optimal when the budget runs out afterwards', () => {
  const b = new Budget(1);
  const r = solveLP(lp(2, [row([1, 1], '<=', 4)], [-1, -2], zeros(2), open(2), { budget: b }));
  eq(r.status, 'optimal');
  eq(b.exhausted, true);
  eq(solveLP(lp(2, [row([1, 1], '<=', 4)], [-1, -2], zeros(2), open(2), { budget: b })).status, 'limit');
});

test('solveLP: the feasibility tolerance decides a near miss', () => {
  const p = lp(1, [row([1], '>=', 1 + 1e-6), row([1], '<=', 1)], [1]);
  eq(solveLP({ ...p, feas: 1e-5 }).status, 'optimal');
  eq(solveLP({ ...p, feas: 1e-7 }).status, 'infeasible');
  eq(solveLP(p).status, 'infeasible');
});

test('solveLP: malformed problems are refused', () => {
  const good = lp(2, [row([1, 1], '<=', 4)], [1, 1]);
  throws(() => solveLP(null), /n must be/);
  throws(() => solveLP({ ...good, n: -1 }), /n must be/);
  throws(() => solveLP({ ...good, n: 1.5 }), /n must be/);
  throws(() => solveLP({ ...good, rows: null }), /rows must be/);
  throws(() => solveLP({ ...good, rows: [row([1, 1], '<', 4)] }), /operator/);
  throws(() => solveLP({ ...good, rows: [null] }), /operator/);
  throws(() => solveLP({ ...good, rows: [row([1], '<=', 4)] }), /coefficients/);
  throws(() => solveLP({ ...good, rows: [row([1, NaN], '<=', 4)] }), /coefficients/);
  throws(() => solveLP({ ...good, rows: [row([1, Infinity], '<=', 4)] }), /coefficients/);
  throws(() => solveLP({ ...good, rows: [row([1, 1], '<=', NaN)] }), /right-hand/);
  throws(() => solveLP({ ...good, rows: [row([1, 1], '<=', Infinity)] }), /right-hand/);
  throws(() => solveLP({ ...good, rows: [row([1, 1], '<=', '4')] }), /right-hand/);
  throws(() => solveLP({ ...good, lo: [0] }), /lo and hi/);
  throws(() => solveLP({ ...good, hi: [NaN, 1] }), /lo and hi/);
  throws(() => solveLP({ ...good, lo: undefined }), /lo and hi/);
  throws(() => solveLP({ ...good, c: [1] }), /c needs/);
  throws(() => solveLP({ ...good, c: [1, Infinity] }), /c needs/);
});

function randomProblem(r) {
  const n = 1 + Math.floor(r() * 4);
  const m = Math.floor(r() * 7);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const rows = [];
  for (let i = 0; i < m; i++) rows.push(row(Array.from({ length: n }, () => (r() < 0.25 ? 0 : int(-9, 9))), ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1], int(-20, 20)));
  const boxed = r() < 0.75;
  const lo = Array.from({ length: n }, () => (boxed || r() < 0.5 ? int(-6, 0) : -INF));
  const hi = Array.from({ length: n }, (_, j) => (boxed || r() < 0.5 ? (lo[j] === -INF ? 0 : lo[j]) + int(0, 12) : INF));
  return { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-9, 9)) };
}

test('solveLP: 400 random small LPs agree with exact vertex enumeration on status and value', () => {
  const r = rng(2024);
  const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
  for (let i = 0; i < 400; i++) {
    const p = randomProblem(r);
    const ref = solveByVertices(p);
    const got = solveLP(p);
    eq(got.status, ref.status, 'case ' + i + ' ' + JSON.stringify(p, (k, v) => (v === INF ? 'inf' : v === -INF ? '-inf' : v)));
    seen[ref.status]++;
    if (ref.status !== 'optimal') continue;
    const [num, den] = ref.value.split('/');
    near(got.f, Number(num) / Number(den ?? 1), 1e-9, 'value of case ' + i);
    ok(feasible(p, got.x), 'point of case ' + i + ' is feasible');
    near(objective(p, got.x), got.f, 1e-9, 'objective at the point of case ' + i);
  }
  ok(seen.optimal > 150 && seen.infeasible > 20 && seen.unbounded > 10, JSON.stringify(seen));
});
