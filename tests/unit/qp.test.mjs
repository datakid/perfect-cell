import { test, eq, ok, throws } from '../lib/t.mjs';
import { Q } from '../../src/engine/num/rational.js';
import { Budget } from '../../src/engine/budget.js';
import { solveQP, reducedHessianPSD, symmetric } from '../../src/engine/solvers/qp.js';
import { checkKKT } from '../reference/kkt.mjs';
import { solveByVertices } from '../reference/vertex.mjs';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const q = v => (typeof v === 'string' && v.includes('/') ? Q.from(v) : Q.fromDecimal(String(v)));
const show = v => Q.toString(v);
const make = (H, c, rows = []) => ({ n: c.length, H: H.map(r => r.map(q)), c: c.map(q), rows: rows.map(([a, op, b]) => ({ a: a.map(q), op, b: q(b) })) });
const big = () => new Budget(Infinity);
const plain = (H, c, rows) => ({ n: c.length, H, g: c, rows: rows.map(r => ({ a: r.a.map(show), op: r.op, b: show(r.b) })) });

function verify(problem, result) {
  const kkt = checkKKT(plain(problem.H.map(r => r.map(show)), problem.c.map(show), problem.rows), result.x.map(show));
  return kkt;
}

test('the projection of the origin onto a half plane', () => {
  const p = make([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2]]);
  const r = solveQP(p, big());
  eq(r.status, 'optimal');
  eq(r.x.map(show), ['1', '1']);
  eq(show(r.f), '2');
  eq(r.y.map(show), ['2']);
  eq(r.active, [0]);
});

test('unconstrained, equality constrained and singular cases', () => {
  const free = solveQP(make([[2, 0], [0, 4]], [-4, -8]), big());
  eq([free.status, free.x.map(show), show(free.f)], ['optimal', ['2', '2'], '-12']);
  const onLine = solveQP(make([[2, 0], [0, 2]], [0, 0], [[[1, 1], '=', 2]]), big());
  eq([onLine.status, onLine.x.map(show), onLine.y.map(show), onLine.active], ['optimal', ['1', '1'], ['2'], []]);
  const singular = solveQP(make([[2, 0], [0, 0]], [-2, 0]), big());
  eq([singular.status, singular.x.map(show)], ['optimal', ['1', '0']]);
  const pinned = solveQP(make([[2, 0], [0, 0]], [-2, 0], [[[0, 1], '>=', 3]]), big());
  eq([pinned.status, pinned.x.map(show)], ['optimal', ['1', '3']]);
});

test('rational data stays exact', () => {
  const p = make([['1/3', 0], [0, '1/3']], ['-1/3', 0], [[[1, 0], '<=', '1/2']]);
  const r = solveQP(p, big());
  eq([r.x.map(show), show(r.f), r.y.map(show)], [['1/2', '0'], '-1/8', ['-1/6']]);
});

test('several active constraints and ordering of rows', () => {
  const p = make([[2, 0], [0, 2]], [0, -6], [[[1, 0], '>=', 1], [[0, 1], '<=', 2], [[1, 1], '<=', 10]]);
  const r = solveQP(p, big());
  eq([r.x.map(show), r.active], [['1', '2'], [0, 1]]);
  eq(r.y.map(show), ['2', '-2', '0']);
});

test('an infeasible system is reported with its Farkas multipliers', () => {
  const p = make([[2]], [0], [[[1], '>=', 3], [[1], '<=', 1]]);
  const r = solveQP(p, big());
  eq(r.status, 'infeasible');
  eq(r.farkas.length, 2);
});

function rayIsValid(problem, r) {
  const rowOk = row => {
    const s = Q.sign(row.a.reduce((acc, v, j) => Q.add(acc, Q.mul(v, r.ray[j])), Q.from(0)));
    return row.op === '=' ? s === 0 : row.op === '<=' ? s <= 0 : s >= 0;
  };
  const Hd = problem.H.map(row => row.reduce((acc, v, j) => Q.add(acc, Q.mul(v, r.ray[j])), Q.from(0)));
  const cd = problem.c.reduce((acc, v, j) => Q.add(acc, Q.mul(v, r.ray[j])), Q.from(0));
  const start = problem.rows.every(row => {
    const s = Q.sign(Q.sub(row.a.reduce((acc, v, j) => Q.add(acc, Q.mul(v, r.x[j])), Q.from(0)), row.b));
    return row.op === '=' ? s === 0 : row.op === '<=' ? s <= 0 : s >= 0;
  });
  return start && problem.rows.every(rowOk) && Hd.every(Q.isZero) && Q.sign(cd) < 0;
}

test('an unbounded ray respects every row, the Hessian and the objective', () => {
  const cone = make([[0, 0], [0, 0]], [-3, 1], [[[1, -1], '<=', 1], [[1, 0], '>=', 0], [[0, 1], '>=', 0]]);
  const a = solveQP(cone, big());
  eq(a.status, 'unbounded');
  ok(rayIsValid(cone, a));
  const line = make([[0, 0], [0, 0]], [-1, -1], [[[0, 1], '=', 0]]);
  const b = solveQP(line, big());
  eq(b.status, 'unbounded');
  ok(rayIsValid(line, b));
  const curved = make([[1, 0], [0, 0]], [0, -1], [[[0, 1], '>=', 0], [[1, 0], '<=', 4]]);
  const c = solveQP(curved, big());
  eq(c.status, 'unbounded');
  ok(rayIsValid(curved, c));
});

test('degenerate optima use no more active rows than needed', () => {
  const p = make([[2, 0], [0, 2]], [0, 0], [[[1, 0], '>=', 0], [[0, 1], '>=', 0], [[1, 1], '>=', 0]]);
  const r = solveQP(p, big());
  eq([r.status, r.x.map(show), r.active, r.y.map(show)], ['optimal', ['0', '0'], [], ['0', '0', '0']]);
});

test('asymmetric Hessians are never treated as convex', () => {
  const m = rows => rows.map(r => r.map(q));
  ok(!reducedHessianPSD(m([[1, 3], [0, 1]]), []));
  eq(solveQP(make([[1, 3], [0, 1]], [0, 0]), big()).status, 'nonconvex');
});

test('the work budget cuts the search short', () => {
  const rows = [];
  for (let j = 0; j < 3; j++) {
    rows.push([[0, 1, 2].map(k => (k === j ? 1 : 0)), '>=', -8], [[0, 1, 2].map(k => (k === j ? 1 : 0)), '<=', 8]);
  }
  const p = make([[0, 0, 0], [0, 0, 0], [0, 0, 0]], [1, 1, 1], rows);
  const full = new Budget(Infinity);
  const done = solveQP(p, full);
  eq([done.status, done.x.map(show)], ['optimal', ['-8', '-8', '-8']]);
  eq(solveQP(p, new Budget(Math.floor(full.work / 2))).status, 'limit');
  for (const share of [0, 0.1, 0.3, 0.5, 0.7, 0.9]) {
    const r = solveQP(p, new Budget(Math.floor(full.work * share)));
    ok(r.status === 'limit' || (r.status === 'optimal' && r.x.map(show).join() === '-8,-8,-8'), 'share ' + share + ' gave ' + r.status);
  }
});

test('unbounded problems come with a recession ray', () => {
  const p = make([[1, 0], [0, 0]], [0, -1], [[[0, 1], '>=', 0]]);
  const r = solveQP(p, big());
  eq(r.status, 'unbounded');
  ok(Q.sign(r.ray[0]) === 0 && Q.sign(r.ray[1]) > 0);
  const lin = solveQP(make([[0]], [-1]), big());
  eq(lin.status, 'unbounded');
});

test('indefinite problems are refused unless the equalities make them convex', () => {
  eq(solveQP(make([[-2]], [0], [[[1], '<=', 1], [[1], '>=', -1]]), big()).status, 'nonconvex');
  eq(solveQP(make([[1, 2], [2, 1]], [0, 0]), big()).status, 'nonconvex');
  eq(solveQP(make([[0, 1], [1, 0]], [0, 0]), big()).status, 'nonconvex');
  const reduced = solveQP(make([[2, 0], [0, -2]], [0, 0], [[[0, 1], '=', 0]]), big());
  eq([reduced.status, reduced.x.map(show)], ['optimal', ['0', '0']]);
  eq(solveQP({ n: 2, H: [[Q.from(1), Q.from(2)], [Q.from(3), Q.from(1)]], c: [Q.from(0), Q.from(0)], rows: [] }, big()).status, 'nonconvex');
});

test('the reduced Hessian test', () => {
  const m = rows => rows.map(r => r.map(q));
  ok(reducedHessianPSD(m([[2, 0], [0, 2]]), []));
  ok(reducedHessianPSD(m([[1, 1], [1, 1]]), []));
  ok(!reducedHessianPSD(m([[1, 2], [2, 1]]), []));
  ok(reducedHessianPSD(m([[1, 2], [2, 1]]), m([[1, -1]])));
  ok(!reducedHessianPSD(m([[1, 2], [2, 1]]), m([[1, 1]])));
  ok(reducedHessianPSD(m([[2, 0], [0, -2]]), m([[0, 1]])));
  ok(!reducedHessianPSD(m([[2, 0], [0, -2]]), m([[1, 0]])));
  ok(reducedHessianPSD(m([[0, 1, 0], [1, 0, 0], [0, 0, 1]]), m([[1, -1, 0]])));
  ok(!reducedHessianPSD(m([[0, 1, 0], [1, 0, 0], [0, 0, 1]]), m([[1, 1, 0]])));
  ok(reducedHessianPSD(m([[1, 0], [0, 1]]), m([[1, 0], [0, 1]])));
  ok(!reducedHessianPSD(m([[1, 2], [3, 1]]), []));
  ok(symmetric(m([[1, 2], [2, 1]])) && !symmetric(m([[1, 2], [3, 1]])));
});

test('a tiny budget gives up instead of guessing', () => {
  const p = make([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2]]);
  eq(solveQP(p, new Budget(0)).status, 'limit');
  throws(() => solveQP(p), /budget is required/);
  throws(() => solveQP({ ...p, c: [Q.from(0)] }, big()), /dimension mismatch/);
  throws(() => solveQP({ ...p, rows: [{ a: [Q.from(1)], op: '<=', b: Q.from(1) }] }, big()), /dimension mismatch/);
});

test('a float guess of the active set is tried first and a wrong guess is harmless', () => {
  const p = make([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2], [[1, 0], '<=', 5]]);
  const good = solveQP(p, big(), { guess: [1.0000001, 0.9999999] });
  eq([good.status, good.x.map(show)], ['optimal', ['1', '1']]);
  const bad = solveQP(p, big(), { guess: [5, 5] });
  eq([bad.status, bad.x.map(show)], ['optimal', ['1', '1']]);
  const spent = new Budget(Infinity);
  solveQP(p, spent, { guess: [1, 1] });
  const blind = new Budget(Infinity);
  solveQP(p, blind);
  ok(spent.work <= blind.work);
});

test('every optimum is a KKT point of the reference checker, and agrees with vertex enumeration when H is zero', () => {
  const rand = rng(123);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  let optimal = 0, lpChecked = 0;
  for (let t = 0; t < 120; t++) {
    const n = 2 + ri(0, 1), m = 2 + ri(0, 2);
    const lp = rand() < 0.25;
    const B = Array.from({ length: n }, () => Array.from({ length: n }, () => ri(-2, 2)));
    const H = lp ? Array.from({ length: n }, () => Array(n).fill(0)) : Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => B.reduce((s, row) => s + row[i] * row[j], 0)));
    const c = Array.from({ length: n }, () => ri(-5, 5));
    const rows = Array.from({ length: m }, () => [Array.from({ length: n }, () => ri(-3, 3)), ['<=', '>=', '='][ri(0, 2) % 2 + (rand() < 0.1 ? 1 : 0)], ri(-6, 6)]);
    for (let j = 0; j < n; j++) {
      rows.push([Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)), '>=', -8]);
      rows.push([Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)), '<=', 8]);
    }
    const p = make(H, c, rows);
    const r = solveQP(p, big());
    if (r.status === 'nonconvex' || r.status === 'limit') continue;
    if (r.status === 'infeasible') {
      const ref = solveByVertices({ n, rows: p.rows.map(x => ({ a: x.a.map(show), op: x.op, b: show(x.b) })), c: c.map(String), lo: Array(n).fill(-Infinity), hi: Array(n).fill(Infinity) });
      eq(ref.status, 'infeasible', 'trial ' + t);
      continue;
    }
    eq(r.status, 'optimal', 'trial ' + t);
    optimal++;
    const kkt = verify(p, r);
    ok(kkt.feasible && kkt.kkt && kkt.optimal, 'trial ' + t + ' not a KKT point: ' + JSON.stringify(kkt));
    eq(kkt.value, show(r.f));
    if (lp) {
      const ref = solveByVertices({ n, rows: p.rows.map(x => ({ a: x.a.map(show), op: x.op, b: show(x.b) })), c: c.map(String), lo: Array(n).fill(-Infinity), hi: Array(n).fill(Infinity) });
      eq([ref.status, ref.value], ['optimal', show(r.f)], 'LP trial ' + t);
      lpChecked++;
    }
  }
  ok(optimal > 60 && lpChecked > 8, optimal + ' optimal, ' + lpChecked + ' LP');
});

test('no sampled feasible point beats a reported optimum', () => {
  const rand = rng(77);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  for (let t = 0; t < 60; t++) {
    const n = 2;
    const B = Array.from({ length: n }, () => Array.from({ length: n }, () => ri(-2, 2)));
    const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => B.reduce((s, row) => s + row[i] * row[j], 0)));
    const c = [ri(-4, 4), ri(-4, 4)];
    const rows = [[[1, 0], '<=', 5], [[-1, 0], '<=', 5], [[0, 1], '<=', 5], [[0, -1], '<=', 5], [[ri(-2, 2), ri(-2, 2)], '<=', ri(0, 6)]];
    const p = make(H, c, rows);
    const r = solveQP(p, big());
    if (r.status !== 'optimal') continue;
    const best = Q.toNumber(r.f);
    for (let k = 0; k < 400; k++) {
      const x = [rand() * 10 - 5, rand() * 10 - 5];
      if (rows.every(([a, op, b]) => a[0] * x[0] + a[1] * x[1] <= b + 1e-12)) {
        const v = 0.5 * (x[0] * (H[0][0] * x[0] + H[0][1] * x[1]) + x[1] * (H[1][0] * x[0] + H[1][1] * x[1])) + c[0] * x[0] + c[1] * x[1];
        ok(v >= best - 1e-9, 'sampled point beats the optimum: ' + v + ' < ' + best);
      }
    }
  }
});
