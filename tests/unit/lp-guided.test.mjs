import { test, eq, ok } from '../lib/t.mjs';
import { solveExact, solveGuided, fromFloats, verifyOptimal, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { FAMILIES, rng } from '../gen/lp.mjs';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const q = s => Q.from(s);
const qs = a => a.map(v => Q.toString(v));
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = Array(n).fill(0), hi = Array(n).fill(null)) => ({ n, rows: rows.map(r => ({ a: r.a.map(q), op: r.op, b: q(r.b) })), lo: lo.map(v => (v === null ? null : q(v))), hi: hi.map(v => (v === null ? null : q(v))), c: c.map(q) });
const big = () => new Budget(1e9);

function randomProblem(seed) {
  const r = rng(seed);
  const n = 2 + Math.floor(r() * 5);
  const m = 2 + Math.floor(r() * 6);
  const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => Math.floor(r() * 9) - 2), r() < 0.2 ? '>=' : r() < 0.1 ? '=' : '<=', 5 + Math.floor(r() * 40)));
  return lp(n, rows, Array.from({ length: n }, () => Math.floor(r() * 9) - 6), Array.from({ length: n }, () => (r() < 0.3 ? null : 0)), Array.from({ length: n }, () => (r() < 0.5 ? 30 : null)));
}

test('solveGuided: agrees with solveExact on 300 random problems, every answer verified exactly', () => {
  let optimal = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const p = randomProblem(seed);
    const a = solveExact(p, big());
    const b = solveGuided(p, big());
    eq(b.status, a.status, 'status seed ' + seed);
    if (a.status !== 'optimal') continue;
    optimal++;
    eq(Q.cmp(a.f, b.f), 0, 'value seed ' + seed);
    ok(verifyOptimal(p, b.x, b.y), 'verified seed ' + seed);
    eq(qs(b.x), qs(a.x), 'point seed ' + seed);
    eq(qs(b.y), qs(a.y), 'duals seed ' + seed);
    eq(qs(b.d), qs(a.d), 'reduced costs seed ' + seed);
  }
  ok(optimal > 100, 'enough optimal problems: ' + optimal);
});

test('solveGuided: planning, blend and cover families give the exact answer of the cold solver', () => {
  const cases = [FAMILIES.planning(3, 6, 3), FAMILIES.blend(2, 6, 8), FAMILIES.cover(4, 8, 14, 3), FAMILIES.randomSparse(5, 8, 12, 3)];
  for (const f of cases) {
    const p = fromFloats(f);
    const a = solveExact(p, big());
    const b = solveGuided(p, big());
    eq(b.status, a.status);
    if (a.status === 'optimal') eq(Q.cmp(a.f, b.f), 0);
  }
});

test('solveGuided: a degenerate vertex gives the duals and basis of the cold solver, not another valid pair', () => {
  const rows = [row([0, 1], '<=', 1), row([1, 0], '<=', 1), row([1, 1], '<=', 1), row([1, 0], '<=', 1)];
  const p = lp(2, rows, [-1, -3]);
  const a = solveExact(p, big());
  const b = solveGuided(p, big());
  eq(qs(b.y), qs(a.y));
  eq(b.basis.head, a.basis.head);
  eq(qs(b.y), ['0', '0', '-3', '0']);
});

test('solveGuided: a basis hint that is feasible but not optimal never gives a wrong optimum', () => {
  const p = lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]);
  const slackBasis = { head: [2, 3], atUpper: [false, false, false, false] };
  const r = solveGuided(p, big(), slackBasis);
  eq(r.status, 'optimal');
  eq(Q.toString(r.f), '-8');
  eq(qs(r.x), ['0', '4']);
});

test('solveGuided: a nonsense hint falls back to the cold solver', () => {
  const p = lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]);
  for (const hint of [{ head: [0, 0], atUpper: [] }, { head: [9, 1], atUpper: [] }, { head: [1], atUpper: [] }, { head: [0, 1], atUpper: [] }, { head: [-1, 3], atUpper: [] }, { head: [0.5, 3], atUpper: [] }, { head: [0, 1.5], atUpper: [] }, { head: [2, 2], atUpper: [] }, { head: [3, 3], atUpper: [] }]) {
    const r = solveGuided(p, big(), hint);
    eq(r.status, 'optimal');
    eq(Q.toString(r.f), '-8');
  }
});

test('solveGuided: the optimum of the cold solver is accepted as a hint and certified', () => {
  const p = randomProblem(7);
  const a = solveExact(p, big());
  ok(a.status === 'optimal');
  const b = solveGuided(p, big(), a.basis);
  eq(qs(b.x), qs(a.x));
  eq(certificateOf(p, b).kind, 'lp-optimal');
});

test('solveGuided: infeasible and unbounded problems come from the cold solver', () => {
  const none = solveGuided(lp(1, [row([1], '<=', 1), row([1], '>=', 2)], [1]), big());
  eq(none.status, 'infeasible');
  const free = solveGuided(lp(1, [row([1], '>=', 1)], [-1]), big());
  eq(free.status, 'unbounded');
});

test('solveGuided: needs a budget and obeys it', () => {
  const p = randomProblem(11);
  let failed = false;
  try {
    solveGuided(p);
  } catch (e) {
    failed = /budget/.test(String(e));
  }
  ok(failed);
  const r = solveGuided(p, new Budget(0));
  eq([r.status, r.reason], ['limit', 'budget']);
});

test('solveGuided: numbers past 4096 bits stop the proof with the reason bits, wherever they appear', () => {
  const huge = '1' + '0'.repeat(1300);
  const cases = [
    [lp(1, [row([3], '<=', huge)], [-1]), { head: [0], atUpper: [false, false] }],
    [lp(1, [row([1], '<=', 10)], ['-' + huge]), { head: [0], atUpper: [false, false] }],
    [lp(2, [row([1, huge], '<=', 10), row([0, 1], '<=', 3)], [-1, 1]), { head: [0, 3], atUpper: [false, false, false, false] }]
  ];
  for (const [p, basis] of cases) {
    const r = solveGuided(p, big(), basis);
    eq([r.status, r.reason], ['limit', 'bits']);
  }
});
