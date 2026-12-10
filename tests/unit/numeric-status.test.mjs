import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';

const run = text => {
  const M = build(text);
  eq(M.err, -1, text);
  return solve(M);
};

const RANK = { exact: 4, enclosed: 3, verified: 2, unproven: 1 };

test('a contradictory pair of bounds is infeasible, however the goal behaves', () => {
  const sheets = [
    'price is between 100 and 4.5\nmaximize max(-z)',
    'price is between 100 and 4.5\nmaximize price',
    'e is between 100 and .5\nmaximize z ^ 2 - z'
  ];
  for (const s of sheets) eq(run(s).status, 'infeasible', s);
});

test('a rule that the equations make impossible is infeasible, not unbounded', () => {
  const s = 'b = 10 b - pi\nmaximize e\n0.25 squared ^ 0.25 / 100 is at most 100 / -b\ne equals 4.5 a\nx = 3 * 3 ^ y\nz = x - .5';
  eq(run(s).status, 'infeasible', s);
});

test('a goal that can grow without limit inside a feasible set is unbounded', () => {
  const sheets = ['x ^ 2 >= 4\nmaximize x', 'x * y >= 1\nx >= 0.5\nmaximize x + y', 'maximize x ^ 2\nx >= 0'];
  for (const s of sheets) eq(run(s).status, 'unbounded', s);
});

test('an unbounded or infeasible numeric answer never carries a proof label', () => {
  const sheets = ['x ^ 2 >= 4\nmaximize x', 'price is between 100 and 4.5\nmaximize max(-z)'];
  for (const s of sheets) {
    const r = run(s);
    ok(RANK[r.trust] <= RANK.verified, s + ' is labelled ' + r.trust);
  }
});

test('a goal that a stationary point of the search hides is still found unbounded', () => {
  const sheets = [
    'x <= 10\nmax a%\nUnits = a * Units\npi = (e)',
    'z = -1e3\npi = z + z\nminimize Units\n(a) is at most -1e3 + a%\ne / a - a * 1e3 > max(100 - 10)',
    'maximize b\nb <= 600 + price + 10 / Units',
    'integer price\nminimize 2 pi / Units',
    'maximize 3 / a * 1e3',
    'b is between 1 and 3\nz = 10\nmaximize Units * a * pi ^ 4.5\nUnits squared <= 1e3 - b + Units',
    'maximize a * x\nx >= 1\nx ^ 2 <= 50'
  ];
  for (const s of sheets) eq(run(s).status, 'unbounded', s);
});

test('a finite optimum stays optimal however large it is', () => {
  const cases = [
    ['maximize x\nx ^ 2 <= 1e14', 'x', 1e7],
    ['maximize x\nx ^ 2 + y ^ 2 <= 1e12', 'x', 1e6],
    ['maximize x\nexp(x) <= 1e6', 'x', Math.log(1e6)],
    ['minimize (x - 3) ^ 2 + y ^ 2\nx + y >= 1', 'x', 3]
  ];
  for (const [s, name, want] of cases) {
    const r = run(s), M = build(s);
    eq(r.status, 'optimal', s);
    ok(Math.abs(r.x[M.unk.findIndex(i => M.names[i] === name)] - want) <= 1e-5 * (1 + Math.abs(want)), s + ' gave ' + r.x);
  }
});

test('an unbounded answer comes with a point that passes the independent audit', () => {
  const sheets = ['x ^ 2 >= 4\nmaximize x', 'x * y >= 1\nx >= 0.5\nmaximize x + y', 'x <= 10\nmax a%\nUnits = a * Units\npi = (e)'];
  for (const s of sheets) {
    const r = run(s);
    eq(r.status, 'unbounded', s);
    ok(r.resid <= build(s).tol.audit, s + ' has residual ' + r.resid);
  }
});

test('a rule set with a square root at the edge of its domain is still found feasible', () => {
  const s = '2 * Units ^ z =< a + 100%\nx = 10 + pi * abs(4.5)\npi = 1 b ^ .5 + x';
  const r = run(s), M = build(s);
  eq(r.status, 'solved', s);
  ok(r.resid <= M.tol.audit, 'residual ' + r.resid);
});
