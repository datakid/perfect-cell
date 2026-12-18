import { test, eq, ok, near } from '../lib/t.mjs';
import { simplex as dispatch, solveFast, FAST_SIZE, TIE_SIZE } from '../../src/engine/solvers/lp/core.js';
import { simplex as tableau } from '../../src/engine/solvers/lp/tableau.js';
import { rng } from '../gen/lp.mjs';

function problem(seed, n, m, tie = false) {
  const r = rng(seed);
  const A = [];
  const ops = [];
  const b = [];
  for (let i = 0; i < m; i++) {
    A.push(Array.from({ length: n }, () => 1 + Math.floor(r() * 9)));
    ops.push('<');
    b.push(tie && i === 0 ? 100 : 100 + Math.floor(r() * 400));
  }
  for (let j = 0; j < n; j++) {
    A.push(Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)));
    ops.push('>');
    b.push(0);
  }
  const c = tie ? A[0].map(v => -v) : Array.from({ length: n }, () => -(1 + Math.floor(r() * 9)));
  return { A, ops, b, c };
}

const big = (seed, tie) => problem(seed, 20, Math.ceil(FAST_SIZE / 20), tie);

test('solveFast: a unique optimum equals the tableau answer', () => {
  for (let seed = 1; seed <= 25; seed++) {
    const p = big(seed, false);
    const fast = solveFast(p.A, p.ops, p.b, p.c, 1e-7);
    const slow = tableau(p.A, p.ops, p.b, p.c, 1e-7, { work: 0 });
    ok(fast !== null, 'fast path taken, seed ' + seed);
    eq(fast.status, slow.status);
    near(fast.f, slow.f, 1e-7 * (1 + Math.abs(slow.f)), 'value seed ' + seed);
    fast.x.forEach((v, j) => near(v, slow.x[j], 1e-6, 'x' + j + ' seed ' + seed));
  }
});

test('simplex: several optima give exactly the tableau point', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const p = big(seed, true);
    eq(solveFast(p.A, p.ops, p.b, p.c, 1e-7), null);
    const got = dispatch(p.A, p.ops, p.b, p.c, 1e-7, { work: 0 });
    const want = tableau(p.A, p.ops, p.b, p.c, 1e-7, { work: 0 });
    eq(got.x, want.x);
    eq(got.f, want.f);
  }
});

test('simplex: a sheet with a budget line stays on the tableau and charges its work', () => {
  const p = big(3, false);
  const W = { work: 0, limit: 1e12 };
  dispatch(p.A, p.ops, p.b, p.c, 1e-7, W);
  ok(W.work > 0);
});

test('simplex: a small sheet stays on the tableau and charges its work', () => {
  const p = problem(4, 3, 4, false);
  ok(p.A.length * p.c.length < FAST_SIZE);
  const W = { work: 0 };
  dispatch(p.A, p.ops, p.b, p.c, 1e-7, W);
  ok(W.work > 0);
});

test('simplex: a large unbounded or infeasible sheet gets the tableau verdict', () => {
  const n = 20;
  const rows = Array.from({ length: Math.ceil(FAST_SIZE / n) }, () => Array(n).fill(1));
  const nonneg = Array.from({ length: n }, (_, j) => Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)));
  const A = [...rows, ...nonneg];
  const ops = A.map(() => '>');
  const b = A.map(() => 0);
  eq(dispatch(A, ops, b, Array(n).fill(-1), 1e-7, { work: 0 }).status, 'unbounded');
  const none = problem(5, n, Math.ceil(FAST_SIZE / n), false);
  const A2 = [...none.A, Array(n).fill(1)];
  eq(dispatch(A2, [...none.ops, '>'], [...none.b, 1e9], none.c, 1e-7, { work: 0 }).status, 'infeasible');
});

test('simplex: a large sheet without a budget line takes the fast path and charges no tableau work', () => {
  const p = big(6, false);
  const W = { work: 0 };
  const r = dispatch(p.A, p.ops, p.b, p.c, 1e-7, W);
  eq(r.status, 'optimal');
  eq(W.work, 0);
});

test('solveFast: when ties are accepted a tied optimum is returned with the optimal value', () => {
  for (let seed = 1; seed <= 5; seed++) {
    const p = big(seed, true);
    const fast = solveFast(p.A, p.ops, p.b, p.c, 1e-7, true);
    const slow = tableau(p.A, p.ops, p.b, p.c, 1e-7, { work: 0 });
    ok(fast !== null, 'taken, seed ' + seed);
    near(fast.f, slow.f, 1e-7 * (1 + Math.abs(slow.f)), 'value seed ' + seed);
    ok(fast.x.every(v => v >= -1e-9), 'nonnegative seed ' + seed);
  }
});

test('simplex: above the tie size a tied optimum comes from the fast path without tableau work', () => {
  const n = 50;
  const p = problem(7, n, Math.ceil(TIE_SIZE / n), true);
  ok(p.A.length * n >= TIE_SIZE);
  const W = { work: 0 };
  const r = dispatch(p.A, p.ops, p.b, p.c, 1e-7, W);
  eq(r.status, 'optimal');
  eq(W.work, 0);
});
