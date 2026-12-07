import { test, eq, ok, throws } from '../lib/t.mjs';
import { solveExact, fromFloats, verifyFeasible, verifyOptimal, verifyInfeasible, verifyUnbounded, certificateOf, BIT_CAP } from '../../src/engine/solvers/lp/exact.js';
import { solveLP } from '../../src/engine/solvers/lp/interface.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const q = s => Q.from(s);
const qs = a => a.map(v => Q.toString(v));
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = Array(n).fill(0), hi = Array(n).fill(INF)) => ({ n, rows, lo, hi, c });
const big = () => new Budget(1e12);
const solve = p => solveExact(fromFloats(p), big());
const Qp = p => fromFloats(p);

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const EXAMPLE = lp(2, [row([1, 1], '<=', 4), row([1, 0], '<=', 3)], [-1, -2]);

test('solveExact: a small optimum comes out exactly with duals, reduced costs and a basis', () => {
  const r = solve(EXAMPLE);
  eq(r.status, 'optimal');
  eq(qs(r.x), ['0', '4']);
  eq(Q.toString(r.f), '-8');
  eq(qs(r.y), ['-2', '0']);
  eq(qs(r.d), ['1', '0']);
  eq(r.basis.head.slice().sort(), [1, 3]);
  eq(r.basis.atUpper, [false, false, false, false]);
  eq([r.ray, r.farkas, r.reason], [null, null, null]);
});

test('solveExact: results are exact fractions that floats cannot hold', () => {
  const r = solve(lp(2, [row([3, 1], '=', 1), row([1, 3], '=', 1)], [1, 1], [-INF, -INF], [INF, INF]));
  eq(r.status, 'optimal');
  eq(qs(r.x), ['1/4', '1/4']);
  const t = solve(lp(1, [row([3], '=', 1)], [1], [-INF], [INF]));
  eq(qs(t.x), ['1/3']);
});

test('solveExact: decimal data is solved as decimals', () => {
  const p = { n: 2, rows: [{ a: [Q.fromDecimal('0.1'), Q.fromDecimal('0.3')], op: '<=', b: Q.fromDecimal('0.9') }, { a: [q(1), q(0)], op: '<=', b: Q.fromDecimal('2.5') }], lo: [q(0), q(0)], hi: [null, null], c: [q(-1), q(-1)] };
  const r = solveExact(p, big());
  eq(r.status, 'optimal');
  eq(qs(r.x), ['5/2', '13/6']);
  eq(Q.toString(r.f), '-14/3');
});

test('solveExact: infeasible gives a Farkas vector the exact checker accepts', () => {
  const p = Qp(lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1], [-INF], [INF]));
  const r = solveExact(p, big());
  eq(r.status, 'infeasible');
  ok(verifyInfeasible(p, r.farkas));
  eq([r.x, r.f, r.y, r.basis, r.ray], [null, null, null, null, null]);
});

test('solveExact: infeasibility that needs the bounds', () => {
  const p = Qp(lp(2, [row([1, 1], '>=', 10)], [1, 1], [0, 0], [3, 4]));
  const r = solveExact(p, big());
  eq(r.status, 'infeasible');
  ok(verifyInfeasible(p, r.farkas));
});

test('solveExact: infeasible equalities that are only off by a tiny exact amount', () => {
  const p = { n: 1, rows: [{ a: [q(3)], op: '=', b: q(1) }, { a: [q(3)], op: '=', b: Q.fromDecimal('1.0000000000000000000001') }], lo: [null], hi: [null], c: [q(1)] };
  const r = solveExact(p, big());
  eq(r.status, 'infeasible');
  ok(verifyInfeasible(p, r.farkas));
});

test('solveExact: crossed bounds are infeasible and name the variable', () => {
  const p = Qp(lp(2, [], [1, 1], [0, 5], [1, 4]));
  const r = solveExact(p, big());
  eq(r.status, 'infeasible');
  eq(r.crossed, 1);
  eq(r.farkas, null);
});

test('solveExact: unbounded gives a feasible point and a ray the exact checker accepts', () => {
  const p = Qp(lp(2, [row([1, -1], '<=', 3)], [-1, 0]));
  const r = solveExact(p, big());
  eq(r.status, 'unbounded');
  ok(verifyUnbounded(p, r.x, r.ray));
  ok(verifyFeasible(p, r.x));
  eq([r.f, r.y, r.farkas], [null, null, null]);
});

test('solveExact: unbounded through a free variable and through a slack', () => {
  const free = Qp(lp(1, [], [1], [-INF], [INF]));
  const a = solveExact(free, big());
  eq(a.status, 'unbounded');
  ok(verifyUnbounded(free, a.x, a.ray));
  const slack = Qp(lp(2, [row([1, 1], '>=', 1), row([1, -1], '>=', 0)], [-1, -1], [0, 0], [INF, INF]));
  const b = solveExact(slack, big());
  eq(b.status, 'unbounded');
  ok(verifyUnbounded(slack, b.x, b.ray));
});

test('solveExact: free variables, fixed variables, equalities and bound flips', () => {
  const a = solve(lp(2, [row([1, 1], '>=', -10), row([1, -1], '<=', 3)], [1, 1], [-INF, -INF], [INF, INF]));
  eq(a.status, 'optimal');
  eq(Q.toString(a.f), '-10');
  const b = solve(lp(2, [row([1, 1], '<=', 10)], [-1, -1], [3, 0], [3, INF]));
  eq(qs(b.x), ['3', '7']);
  const c = solve(lp(3, [], [1, -1, 0], [-2, 1, 0], [5, 7, 0]));
  eq(qs(c.x), ['-2', '7', '0']);
  eq(c.basis.atUpper.slice(0, 3), [false, true, false]);
  const d = solve(lp(2, [row([1, 1], '=', 5)], [1, 2], [0, 0], [4, 4]));
  eq(qs(d.x), ['4', '1']);
});

test('solveExact: redundant and dependent equalities leave no artificial in the basis', () => {
  const r = solve(lp(2, [row([1, 1], '=', 4), row([2, 2], '=', 8), row([1, 0], '<=', 3), row([3, 3], '=', 12)], [-1, -2]));
  eq(r.status, 'optimal');
  eq(qs(r.x), ['0', '4']);
  ok(r.basis.head.every(h => h < 2 + 4));
  eq(new Set(r.basis.head).size, r.basis.head.length);
  eq(solve(lp(2, [row([1, 1], '=', 4), row([2, 2], '=', 9)], [1, 1])).status, 'infeasible');
});

test('solveExact: degenerate vertices terminate', () => {
  const rows = [row([1, 0, 0], '<=', 0), row([0, 1, 0], '<=', 0), row([0, 0, 1], '<=', 0), row([1, 1, 1], '<=', 0), row([1, 2, 3], '<=', 0)];
  const r = solve(lp(3, rows, [-1, -1, -1]));
  eq(r.status, 'optimal');
  eq(Q.toString(r.f), '0');
  const klee = solve(lp(3, [row([1, 0, 0], '<=', 5), row([4, 1, 0], '<=', 25), row([8, 4, 1], '<=', 125)], [-4, -2, -1]));
  eq(klee.status, 'optimal');
  eq(qs(klee.x), ['0', '0', '125']);
});

test('solveExact: ties in the ratio test go to the row whose basic variable has the smaller index', () => {
  const dup = solve(lp(1, [row([1], '<=', 1), row([1], '<=', 1)], [-1]));
  eq(qs(dup.y), ['-1', '0']);
  eq(dup.basis.head, [0, 2]);
  const rows = [row([0, 1], '<=', 1), row([1, 0], '<=', 1), row([1, 1], '<=', 1), row([1, 0], '<=', 1)];
  const r = solve(lp(2, rows, [-1, -3]));
  eq(qs(r.x), ['0', '1']);
  eq(qs(r.y), ['0', '0', '-3', '0']);
  eq(r.basis.head, [2, 3, 1, 5]);
});

test('solveExact: Beale\'s cycling example terminates at its optimum', () => {
  const rows = [row([0.25, -8, -1, 9], '<=', 0), row([0.5, -12, -0.5, 3], '<=', 0), row([0, 0, 1, 0], '<=', 1)];
  const r = solve(lp(4, rows, [-0.75, 20, -0.5, 6]));
  eq(r.status, 'optimal');
  eq(Q.toString(r.f), '-5/4');
  eq(qs(r.x), ['1', '0', '1', '0']);
});

test('solveExact: no variables and no rows', () => {
  const ok0 = solveExact({ n: 0, rows: [{ a: [], op: '<=', b: q(1) }, { a: [], op: '=', b: q(0) }], lo: [], hi: [], c: [] }, big());
  eq(ok0.status, 'optimal');
  eq(ok0.x, []);
  eq(Q.toString(ok0.f), '0');
  eq(solveExact({ n: 0, rows: [{ a: [], op: '<=', b: q(-1) }], lo: [], hi: [], c: [] }, big()).status, 'infeasible');
  eq(solveExact({ n: 0, rows: [{ a: [], op: '=', b: q(2) }], lo: [], hi: [], c: [] }, big()).status, 'infeasible');
  eq(solve(lp(1, [], [0], [-INF], [INF])).status, 'optimal');
});

test('solveExact: the answer does not depend on how the problem object is reused and the input is left alone', () => {
  const p = Qp(lp(3, [row([1, 2, 3], '<=', 12), row([3, 1, 0], '>=', 1), row([1, 1, 1], '=', 5)], [1, -2, 0.5], [0, -1, 0], [10, INF, 4]));
  const snapshot = JSON.stringify(p, (k, v) => (typeof v === 'bigint' ? String(v) : v));
  const a = solveExact(p, big());
  const b = solveExact(p, big());
  eq(a, b);
  eq(JSON.stringify(p, (k, v) => (typeof v === 'bigint' ? String(v) : v)), snapshot);
});

test('solveExact: needs a budget and obeys it', () => {
  throws(() => solveExact(Qp(EXAMPLE)), /budget/);
  const zero = solveExact(Qp(EXAMPLE), new Budget(0));
  eq([zero.status, zero.reason], ['limit', 'budget']);
  const tiny = solveExact(Qp(EXAMPLE), new Budget(50));
  eq([tiny.status, tiny.reason], ['limit', 'budget']);
  eq([tiny.x, tiny.f, tiny.y, tiny.ray, tiny.farkas, tiny.basis], [null, null, null, null, null, null]);
});

test('solveExact: the budget is polled before every step and ends the solve at once', () => {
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
  const many = Qp(lp(3, [row([1, 1, 1], '<=', 10), row([1, 2, 3], '<=', 20), row([3, 2, 1], '<=', 15)], [-1, -2, -3]));
  for (const after of [0, 1, 2]) {
    const stop = new Stopper(after);
    const r = solveExact(many, stop);
    eq([r.status, r.reason], ['limit', 'budget']);
    eq(stop.polls, after + 1);
  }
  eq(solveExact(many, new Stopper(1e9)).status, 'optimal');
});

test('solveExact: the work of a solve is charged to the budget and to its parent', () => {
  const parent = new Budget(1e12);
  const child = parent.child(1e11);
  eq(solveExact(Qp(EXAMPLE), child).status, 'optimal');
  ok(child.work > 0);
  eq(parent.work, child.work);
});

test('solveExact: numbers beyond the bit cap stop the solve with the reason bits', () => {
  const system = k => ({ n: 2, rows: [{ a: [Q.from(k + 1n), Q.from(3n * k + 7n)], op: '=', b: q(1) }, { a: [Q.from(5n * k + 2n), Q.from(2n * k + 9n)], op: '=', b: q(2) }], lo: [null, null], hi: [null, null], c: [q(1), q(1)] });
  const r = solveExact(system(1n << 2148n), big());
  eq([r.status, r.reason], ['limit', 'bits']);
  eq(BIT_CAP, 4096);
  const fine = solveExact(system(1n << 1700n), big());
  eq(fine.status, 'optimal');
  ok(verifyFeasible(system(1n << 1700n), fine.x));
});

test('solveExact: the cap applies to numerators of either sign and to denominators', () => {
  const M = Q.from(1n << 4200n);
  const two = (r0, r1, c) => ({ n: 2, rows: [r0, r1], lo: [q(0), q(0)], hi: [null, null], c });
  const posNum = two({ a: [q(1), q(1)], op: '<=', b: q(1) }, { a: [Q.neg(M), q(1)], op: '<=', b: q(5) }, [q(-1), q(0)]);
  const negNum = two({ a: [q(1), q(1)], op: '<=', b: q(1) }, { a: [M, q(1)], op: '<=', b: M }, [q(-1), q(0)]);
  const den = two({ a: [M, q(1)], op: '<=', b: q(1) }, { a: [q(0), q(1)], op: '<=', b: q(1) }, [q(-1), q(0)]);
  for (const p of [posNum, negNum, den]) {
    const r = solveExact(p, big());
    eq([r.status, r.reason], ['limit', 'bits']);
  }
  const edge = k => two({ a: [q(1), q(1)], op: '<=', b: q(1) }, { a: [Q.neg(Q.from((1n << 4096n) - k)), q(1)], op: '<=', b: q(0) }, [q(-1), q(0)]);
  eq(solveExact(edge(2n), big()).status, 'optimal');
  const over = solveExact(edge(1n), big());
  eq([over.status, over.reason], ['limit', 'bits']);
  const denEdge = k => two({ a: [Q.from(k), q(1)], op: '<=', b: q(1) }, { a: [q(0), q(1)], op: '<=', b: q(1) }, [q(-1), q(0)]);
  eq(solveExact(denEdge((1n << 4096n) - 1n), big()).status, 'optimal');
  eq(solveExact(denEdge(1n << 4096n), big()).status, 'limit');
});

test('solveExact: only nonbasic variables carry an at-upper flag', () => {
  const r = solve(lp(2, [row([-2, -1], '>=', 0)], [0, 3], [-2, 0], [2, 1]));
  eq(r.status, 'optimal');
  eq(r.basis.head, [2]);
  eq(r.basis.atUpper, [false, false, false]);
});

test('solveExact: large and awkward rationals stay exact', () => {
  const d = Q.ratio(1234567890123456789n, 987654321987654321n);
  const p = { n: 2, rows: [{ a: [d, q(1)], op: '<=', b: q(1) }, { a: [q(1), d], op: '<=', b: q(1) }], lo: [q(0), q(0)], hi: [null, null], c: [q(-1), q(-1)] };
  const r = solveExact(p, big());
  eq(r.status, 'optimal');
  eq(Q.cmp(r.x[0], r.x[1]), 0);
  eq(Q.cmp(Q.add(Q.mul(d, r.x[0]), r.x[1]), q(1)), 0);
});

test('fromFloats: exact binary values and infinite bounds become null', () => {
  const p = fromFloats(lp(2, [row([0.5, -0.75], '>=', 0.1)], [1, 2], [-INF, 3], [INF, 4]));
  eq(Q.toString(p.rows[0].a[0]), '1/2');
  eq(Q.toString(p.rows[0].a[1]), '-3/4');
  eq(Q.toString(p.rows[0].b), '3602879701896397/36028797018963968');
  eq(p.lo[0], null);
  eq(p.hi[0], null);
  eq(Q.toString(p.lo[1]), '3');
  eq(Q.toString(p.hi[1]), '4');
  eq(qs(p.c), ['1', '2']);
  throws(() => fromFloats(lp(1, [row([NaN], '<=', 1)], [1])), /finite/);
});

const verifyP = Qp(EXAMPLE);
const X = ['0', '4'].map(q);
const Y = ['-2', '0'].map(q);

test('verifyFeasible: rows, bounds and length', () => {
  ok(verifyFeasible(verifyP, X));
  ok(verifyFeasible(verifyP, ['1', '1'].map(q)));
  ok(!verifyFeasible(verifyP, ['4', '0'].map(q)));
  ok(!verifyFeasible(verifyP, ['0', '5'].map(q)));
  ok(!verifyFeasible(verifyP, ['-1', '0'].map(q)));
  ok(!verifyFeasible(verifyP, ['0'].map(q)));
  const eqp = Qp(lp(1, [row([2], '=', 3)], [1], [-INF], [INF]));
  ok(verifyFeasible(eqp, [Q.ratio(3n, 2n)]));
  ok(!verifyFeasible(eqp, [q(1)]));
  const ge = Qp(lp(1, [row([1], '>=', 3)], [1], [-INF], [8]));
  ok(verifyFeasible(ge, [q(3)]));
  ok(!verifyFeasible(ge, [q(2)]));
  ok(!verifyFeasible(ge, [q(9)]));
});

test('verifyOptimal: accepts the optimum and rejects every kind of tampering', () => {
  ok(verifyOptimal(verifyP, X, Y));
  ok(!verifyOptimal(verifyP, X, ['-1', '0'].map(q)));
  ok(!verifyOptimal(verifyP, X, ['0', '0'].map(q)));
  ok(!verifyOptimal(verifyP, X, ['-2', '-1'].map(q)));
  ok(!verifyOptimal(verifyP, X, ['2', '0'].map(q)));
  ok(!verifyOptimal(verifyP, X, ['-2'].map(q)));
  ok(!verifyOptimal(verifyP, ['0', '3'].map(q), Y));
  ok(!verifyOptimal(verifyP, ['4', '1'].map(q), Y));
  ok(!verifyOptimal(verifyP, ['3', '1'].map(q), ['-1', '-1'].map(q)));
  ok(verifyOptimal(verifyP, ['0', '4'].map(q), ['-2', '0'].map(q)));
});

test('verifyOptimal: a tight row needs the right sign of multiplier', () => {
  const p = Qp(lp(2, [row([1, 1], '<=', 3)], [1, 1]));
  ok(!verifyOptimal(p, [q(1), q(2)], [q(1)]));
  const g = Qp(lp(2, [row([1, 1], '>=', 3)], [-1, -1]));
  ok(!verifyOptimal(g, [q(1), q(2)], [q(-1)]));
  ok(verifyOptimal(Qp(lp(2, [row([1, 1], '<=', 3)], [-1, -1])), [q(1), q(2)], [q(-1)]));
  ok(verifyOptimal(Qp(lp(2, [row([1, 1], '>=', 3)], [1, 1])), [q(1), q(2)], [q(1)]));
});

test('verifyOptimal: a point that breaks a row or a bound is refused even when the multipliers fit it', () => {
  const rowBroken = Qp(lp(1, [row([1], '<=', 3)], [0], [-INF], [INF]));
  ok(verifyOptimal(rowBroken, [q(3)], [q(0)]));
  ok(!verifyOptimal(rowBroken, [q(5)], [q(0)]));
  const boundBroken = Qp(lp(1, [], [0], [0], [4]));
  ok(verifyOptimal(boundBroken, [q(2)], []));
  ok(!verifyOptimal(boundBroken, [q(5)], []));
  ok(!verifyOptimal(boundBroken, [q(-1)], []));
});

test('verifyOptimal: >= rows, equalities, fixed and free variables', () => {
  const ge = Qp(lp(1, [row([1], '>=', 3)], [1], [-INF], [INF]));
  ok(verifyOptimal(ge, [q(3)], [q(1)]));
  ok(!verifyOptimal(ge, [q(3)], [q(-1)]));
  ok(!verifyOptimal(ge, [q(4)], [q(0)]));
  const free = Qp(lp(2, [row([1, 1], '=', 5)], [1, 1], [-INF, -INF], [INF, INF]));
  ok(verifyOptimal(free, [q(2), q(3)], [q(1)]));
  ok(!verifyOptimal(free, [q(2), q(3)], [q(2)]));
  const fixed = Qp(lp(1, [], [5], [2], [2]));
  ok(verifyOptimal(fixed, [q(2)], []));
  const upper = Qp(lp(1, [], [-1], [0], [4]));
  ok(verifyOptimal(upper, [q(4)], []));
  ok(!verifyOptimal(upper, [q(0)], []));
  const slackRow = Qp(lp(1, [row([1], '<=', 4)], [1], [0], [INF]));
  ok(verifyOptimal(slackRow, [q(0)], [q(0)]));
  ok(!verifyOptimal(slackRow, [q(0)], [q(-1)]));
});

test('verifyInfeasible: accepts a Farkas vector and rejects tampering', () => {
  const p = Qp(lp(1, [row([1], '>=', 3), row([1], '<=', 2)], [1], [-INF], [INF]));
  ok(verifyInfeasible(p, ['1', '-1'].map(q)));
  ok(verifyInfeasible(p, ['2', '-2'].map(q)));
  ok(!verifyInfeasible(p, ['-1', '1'].map(q)));
  ok(!verifyInfeasible(p, ['1', '0'].map(q)));
  ok(!verifyInfeasible(p, ['0', '0'].map(q)));
  ok(!verifyInfeasible(p, ['1'].map(q)));
  const boxed = Qp(lp(2, [row([1, 1], '>=', 10)], [1, 1], [0, 0], [3, 4]));
  ok(verifyInfeasible(boxed, [q(1)]));
  const open = Qp(lp(2, [row([1, 1], '>=', 10)], [1, 1], [0, 0], [3, INF]));
  ok(!verifyInfeasible(open, [q(1)]));
  const touching = Qp(lp(2, [row([1, 1], '>=', 7)], [1, 1], [0, 0], [3, 4]));
  ok(!verifyInfeasible(touching, [q(1)]));
  const feasibleRow = Qp(lp(1, [row([1], '>=', -10)], [1], [0], [4]));
  ok(!verifyInfeasible(feasibleRow, [q(-1)]));
  ok(!verifyInfeasible(feasibleRow, [q(1)]));
  const withExtra = Qp(lp(2, [row([1, 1], '>=', 10), row([1, 0], '<=', 100)], [1, 1], [0, 0], [3, 4]));
  ok(verifyInfeasible(withExtra, [q(1), q(0)]));
  ok(!verifyInfeasible(withExtra, [q(1)]));
  const eqs = Qp(lp(1, [row([1], '=', 1), row([1], '=', 2)], [1], [-INF], [INF]));
  ok(verifyInfeasible(eqs, ['-1', '1'].map(q)));
  ok(!verifyInfeasible(eqs, ['1', '-1'].map(q)));
});

test('verifyUnbounded: accepts a ray and rejects tampering', () => {
  const p = Qp(lp(2, [row([1, -1], '<=', 3)], [-1, 0]));
  const x = [q(0), q(0)];
  ok(verifyUnbounded(p, x, [q(1), q(1)]));
  ok(!verifyUnbounded(p, x, [q(1), q(0)]));
  ok(!verifyUnbounded(p, x, [q(0), q(1)]));
  ok(!verifyUnbounded(p, x, [q(-1), q(-1)]));
  ok(!verifyUnbounded(p, [q(5), q(0)], [q(1), q(1)]));
  ok(!verifyUnbounded(p, x, [q(1)]));
  const capped = Qp(lp(2, [row([1, -1], '<=', 3)], [-1, 0], [0, 0], [INF, 7]));
  ok(!verifyUnbounded(capped, x, [q(1), q(2)]));
  ok(!verifyUnbounded(capped, x, [q(1), q(1)]));
  const lowerOpen = Qp(lp(1, [], [1], [-INF], [INF]));
  ok(verifyUnbounded(lowerOpen, [q(0)], [q(-1)]));
  const lowerClosed = Qp(lp(1, [], [1], [0], [INF]));
  ok(!verifyUnbounded(lowerClosed, [q(1)], [q(-1)]));
  const eqp = Qp(lp(2, [row([1, -1], '=', 0)], [-1, 0], [-INF, -INF], [INF, INF]));
  ok(verifyUnbounded(eqp, [q(0), q(0)], [q(1), q(1)]));
  ok(!verifyUnbounded(eqp, [q(0), q(0)], [q(1), q(2)]));
  const geq = Qp(lp(2, [row([1, -1], '>=', 0)], [-1, 0], [-INF, -INF], [INF, INF]));
  ok(verifyUnbounded(geq, [q(0), q(0)], [q(1), q(0)]));
  ok(!verifyUnbounded(geq, [q(0), q(0)], [q(1), q(2)]));
});

function randomExact(r) {
  const n = 1 + Math.floor(r() * 4);
  const m = Math.floor(r() * 7);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const dec = () => (r() < 0.5 ? int(-9, 9) : int(-36, 36) / 4);
  const rows = [];
  for (let i = 0; i < m; i++) rows.push({ a: Array.from({ length: n }, () => (r() < 0.25 ? 0 : dec())), op: ['<=', '>=', '='][r() < 0.15 ? 2 : r() < 0.5 ? 0 : 1], b: int(-20, 20) });
  const boxed = r() < 0.75;
  const lo = Array.from({ length: n }, () => (boxed || r() < 0.5 ? int(-6, 0) : -INF));
  const hi = Array.from({ length: n }, (_, j) => (boxed || r() < 0.5 ? (lo[j] === -INF ? 0 : lo[j]) + int(0, 12) : INF));
  return { n, rows, lo, hi, c: Array.from({ length: n }, () => int(-9, 9)) };
}

const decimal = p => ({
  n: p.n,
  rows: p.rows.map(k => ({ a: k.a.map(v => Q.fromDecimal(String(v))), op: k.op, b: Q.fromDecimal(String(k.b)) })),
  lo: p.lo.map(v => (v === -INF ? null : Q.fromDecimal(String(v)))),
  hi: p.hi.map(v => (v === INF ? null : Q.fromDecimal(String(v)))),
  c: p.c.map(v => Q.fromDecimal(String(v)))
});

test('solveExact: 600 random LPs with decimal data agree with exact vertex enumeration, and every answer carries a valid certificate', () => {
  const r = rng(77);
  const seen = { optimal: 0, infeasible: 0, unbounded: 0 };
  for (let i = 0; i < 600; i++) {
    const p = randomExact(r);
    const ref = solveByVertices(p);
    const ex = decimal(p);
    const got = solveExact(ex, big());
    eq(got.status, ref.status, 'case ' + i + ' ' + JSON.stringify(p, (k, v) => (v === INF ? 'inf' : v === -INF ? '-inf' : v)));
    seen[ref.status]++;
    if (ref.status === 'optimal') {
      eq(Q.toString(got.f), ref.value, 'value of case ' + i);
      ok(verifyOptimal(ex, got.x, got.y), 'certificate of case ' + i);
      eq(got.basis.head.length, p.rows.length);
    } else if (ref.status === 'infeasible' && got.crossed === undefined) ok(verifyInfeasible(ex, got.farkas), 'farkas of case ' + i);
    else if (ref.status === 'unbounded') ok(verifyUnbounded(ex, got.x, got.ray), 'ray of case ' + i);
  }
  ok(seen.optimal > 250 && seen.infeasible > 40 && seen.unbounded > 20, JSON.stringify(seen));
});

test('solveExact: its values equal the float interface on integer problems', () => {
  const r = rng(91);
  let compared = 0;
  for (let i = 0; i < 200; i++) {
    const p = randomExact(r);
    for (const k of p.rows) k.a = k.a.map(Math.round);
    const f = solveLP(p);
    const e = solveExact(fromFloats(p), big());
    eq(e.status, f.status);
    if (f.status === 'optimal') {
      ok(Math.abs(Q.toNumber(e.f) - f.f) <= 1e-9 * Math.max(1, Math.abs(f.f)));
      compared++;
    }
  }
  ok(compared > 50);
});

test('certificateOf: optimal, unbounded, and infeasible results become the three certificate kinds in the oracle\'s format', () => {
  const opt = Qp(EXAMPLE);
  eq(certificateOf(opt, solveExact(opt, big())), { kind: 'lp-optimal', x: ['0', '4'], y: ['-2', '0'] });
  const unb = Qp(lp(2, [row([1, -1], '<=', 3)], [-1, 0]));
  const u = solveExact(unb, big());
  const uc = certificateOf(unb, u);
  eq([uc.kind, uc.x, uc.ray], ['lp-unbounded', qs(u.x), qs(u.ray)]);
  const inf = Qp(lp(1, [row([1], '>=', 3), row([1], '<=', 100), row([1], '<=', 2)], [1], [-INF], [INF]));
  const c = certificateOf(inf, solveExact(inf, big()));
  eq(c.kind, 'lp-infeasible');
  eq(c.rows, [{ row: 0 }, { row: 2 }]);
  const mult = c.u.map(v => Q.from(v));
  eq(Q.toString(mult.reduce((t, k, i) => Q.add(t, Q.mul(k, inf.rows[i].a[0])), q(0))), '0');
  ok(Q.sign(mult.reduce((t, k, i) => Q.add(t, Q.mul(k, inf.rows[i].b)), q(0))) !== 0);
});

test('certificateOf: bounds appear as bound rows with the multiplier that cancels the combination', () => {
  const p = Qp(lp(2, [row([1, 1], '>=', 10)], [1, 1], [0, 0], [3, 4]));
  const c = certificateOf(p, solveExact(p, big()));
  eq(c.rows, [{ row: 0 }, { var: 0, side: 'hi' }, { var: 1, side: 'hi' }]);
  eq(c.u, ['-1', '1', '1']);
  const low = Qp(lp(2, [row([1, 1], '<=', -1)], [1, 1], [0, 0], [3, 4]));
  const d = certificateOf(low, solveExact(low, big()));
  eq(d.rows, [{ row: 0 }, { var: 0, side: 'lo' }, { var: 1, side: 'lo' }]);
  eq(d.u, ['1', '-1', '-1']);
});

test('certificateOf: no certificate for a stopped solve, crossed bounds or an unproven result', () => {
  const p = Qp(EXAMPLE);
  eq(certificateOf(p, solveExact(p, new Budget(0))), null);
  const crossed = Qp(lp(2, [], [1, 1], [0, 5], [1, 4]));
  eq(certificateOf(crossed, solveExact(crossed, big())), null);
  eq(certificateOf(p, { status: 'infeasible', farkas: null }), null);
});
