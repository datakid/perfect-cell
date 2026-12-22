import { test, eq, ok } from '../lib/t.mjs';
import { solveExact, verifyOptimal, certificateOf } from '../../src/engine/solvers/lp/exact.js';
import { solveHinted } from '../../src/engine/solvers/lp/basis.js';
import { simplex } from '../../src/engine/solvers/lp/tableau.js';
import { rng } from '../gen/lp.mjs';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const q = s => Q.from(s);
const qs = a => a.map(v => Q.toString(v));
const OPS = { '<=': '<', '>=': '>', '=': '=' };
const big = () => new Budget(1e9);

function lp(rows, c) {
  const n = c.length;
  const all = [...rows, ...Array.from({ length: n }, (_, j) => ({ a: Array.from({ length: n }, (_, k) => (k === j ? 1 : 0)), op: '>=', b: 0 }))];
  return { n, rows: all.map(r => ({ a: r.a.map(q), op: r.op, b: q(r.b) })), lo: Array(n).fill(null), hi: Array(n).fill(null), c: c.map(q) };
}

function hintOf(p) {
  const found = simplex(p.rows.map(r => r.a.map(Q.toNumber)), p.rows.map(r => OPS[r.op]), p.rows.map(r => Q.toNumber(r.b)), p.c.map(Q.toNumber));
  return found.status === 'optimal' ? found.basis : null;
}

function random(seed) {
  const r = rng(seed);
  const n = 2 + Math.floor(r() * 5);
  const m = 2 + Math.floor(r() * 6);
  const rows = Array.from({ length: m }, () => ({ a: Array.from({ length: n }, () => Math.floor(r() * 9) - 2), op: r() < 0.2 ? '>=' : r() < 0.1 ? '=' : '<=', b: 5 + Math.floor(r() * 40) }));
  return lp(rows, Array.from({ length: n }, () => Math.floor(r() * 9) - 6));
}

test('solveHinted: with the float basis it gives the result of solveExact, down to the duals and the basis rows', () => {
  let taken = 0;
  let checked = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const p = random(seed);
    const cold = solveExact(p, big());
    if (cold.status !== 'optimal') continue;
    const hint = hintOf(p);
    const hot = solveHinted(p, big(), hint);
    eq(hot.status, 'optimal', 'seed ' + seed);
    eq(Q.cmp(hot.f, cold.f), 0, 'value seed ' + seed);
    ok(verifyOptimal(p, hot.x, hot.y), 'verified seed ' + seed);
    eq(qs(hot.x), qs(cold.x), 'point seed ' + seed);
    eq(qs(hot.y), qs(cold.y), 'duals seed ' + seed);
    eq(qs(hot.d), qs(cold.d), 'reduced costs seed ' + seed);
    eq([...hot.basis.head].sort((a, b) => a - b), [...cold.basis.head].sort((a, b) => a - b), 'basis seed ' + seed);
    const side = (b, k) => (k >= p.n && p.rows[k - p.n].op === '=' ? null : b);
    eq(hot.basis.atUpper.map(side), cold.basis.atUpper.map(side), 'sides seed ' + seed);
    if (hot.basis.head.every((h, i) => (h < p.n ? true : h === p.n + i))) taken++;
    checked++;
  }
  ok(checked > 100, 'enough problems: ' + checked);
  ok(taken > 50, 'the hinted proof was used: ' + taken);
});

test('solveHinted: the basis head has each loose rule at its own row and the unknowns on the tight rules', () => {
  const p = lp([{ a: [2, 1], op: '<=', b: 7 }, { a: [1, 3], op: '<=', b: 8 }, { a: [1, 1], op: '<=', b: 100 }], [-1, -1]);
  const r = solveHinted(p, big(), hintOf(p));
  eq(r.basis.head[2], 2 + 2);
  eq([r.basis.head[0], r.basis.head[1]].sort(), [0, 1]);
});

test('solveHinted: a degenerate vertex gives the duals and basis of the cold solver', () => {
  const p = lp([{ a: [0, 1], op: '<=', b: 1 }, { a: [1, 0], op: '<=', b: 1 }, { a: [1, 1], op: '<=', b: 1 }, { a: [1, 0], op: '<=', b: 1 }], [-1, -3]);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), hintOf(p));
  eq(qs(hot.y), qs(cold.y));
  eq(hot.basis.head, cold.basis.head);
});

test('solveHinted: several optima give the point and duals of the cold solver', () => {
  const p = lp([{ a: [1, 1], op: '<=', b: 4 }, { a: [1, 0], op: '<=', b: 3 }], [-1, -1]);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), hintOf(p));
  eq(qs(hot.x), qs(cold.x));
  eq(qs(hot.y), qs(cold.y));
});

test('solveHinted: a hint that is wrong, partial or of another kind falls back to the cold answer', () => {
  const p = lp([{ a: [1, 1], op: '<=', b: 4 }, { a: [1, 0], op: '<=', b: 3 }], [-1, -2]);
  const want = solveExact(p, big());
  const hints = [null, {}, { tight: [0], cols: [] }, { tight: [0, 1], cols: [0, 0] }, { tight: [1, 2], cols: [0, 1] }, { tight: [0], cols: [1], ray: { col: 0, sign: 1 } }, { tight: [0], cols: [1], art: [{ row: 0, sign: 1 }] }, { tight: [], cols: [] }];
  for (const hint of hints) {
    const got = solveHinted(p, big(), hint);
    eq(got.status, 'optimal');
    eq(qs(got.x), qs(want.x));
  }
});

test('solveHinted: a work limit stops the proof with limit and budget, and nothing is certified', () => {
  const p = random(5);
  const r = solveHinted(p, new Budget(0), hintOf(p));
  eq([r.status, r.reason], ['limit', 'budget']);
  eq(certificateOf(p, r), null);
});

test('solveHinted: numbers past 4096 bits stop the proof with the reason bits', () => {
  const huge = '1' + '0'.repeat(1300);
  const p = { n: 1, rows: [{ a: [q(3)], op: '<=', b: q(huge) }, { a: [q(1)], op: '>=', b: q(0) }], lo: [null], hi: [null], c: [q(-1)] };
  const r = solveHinted(p, big(), { tight: [0], cols: [0] });
  eq([r.status, r.reason], ['limit', 'bits']);
});

test('solveHinted: a problem with a bound that the optimum sits on gets the cold answer and basis', () => {
  const p = lp([{ a: [1, 1], op: '<=', b: 10 }], [-1, 0]);
  p.hi[0] = q(10);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), hintOf(p));
  eq(qs(hot.x), qs(cold.x));
  eq(hot.basis, cold.basis);
});

test('solveHinted: goals parallel to a rule give the cold solver point, duals and basis', () => {
  let differing = 0;
  for (let seed = 1; seed <= 300; seed++) {
    const base = random(seed);
    const first = base.rows[0].a.map(Q.toNumber);
    const p = lp(base.rows.slice(0, base.rows.length - base.n).map(r => ({ a: r.a.map(Q.toNumber), op: r.op, b: Q.toNumber(r.b) })), first.map(v => -v));
    const cold = solveExact(p, big());
    if (cold.status !== 'optimal') continue;
    const hot = solveHinted(p, big(), hintOf(p));
    eq(qs(hot.x), qs(cold.x), 'point seed ' + seed);
    eq(qs(hot.y), qs(cold.y), 'duals seed ' + seed);
    eq([...hot.basis.head].sort((a, b) => a - b), [...cold.basis.head].sort((a, b) => a - b), 'basis seed ' + seed);
    differing++;
  }
  ok(differing > 50, 'enough tied problems: ' + differing);
});

test('solveHinted: a repeated equality gives the cold answer', () => {
  const p = lp([{ a: [1, 1], op: '=', b: 4 }, { a: [1, 1], op: '=', b: 4 }, { a: [1, 0], op: '<=', b: 3 }], [-1, -2]);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), hintOf(p));
  eq([hot.status, qs(hot.x), qs(hot.y)], [cold.status, qs(cold.x), qs(cold.y)]);
  eq(hot.basis, cold.basis);
});

test('solveHinted: an equality whose slack is basic at zero gets the cold answer', () => {
  const p = lp([{ a: [1, 1], op: '=', b: 4 }, { a: [0, 1], op: '<=', b: 4 }], [-1, -2]);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), { tight: [2, 1], cols: [0, 1] });
  eq([hot.status, qs(hot.x), qs(hot.y)], [cold.status, qs(cold.x), qs(cold.y)]);
  eq(hot.basis, cold.basis);
});

test('solveHinted: an unknown that no tight rule holds gets the cold answer', () => {
  const p = { n: 2, rows: [{ a: [q(1), q(0)], op: '>=', b: q(1) }, { a: [q(0), q(1)], op: '<=', b: q(5) }], lo: [null, null], hi: [null, null], c: [q(1), q(0)] };
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), { tight: [0], cols: [0] });
  eq(qs(hot.x), qs(cold.x));
  eq(qs(hot.y), qs(cold.y));
  eq(hot.basis, cold.basis);
});

test('solveHinted: an optimum with fewer tight rules than unknowns gets the cold answer', () => {
  const p = lp([{ a: [1, 0], op: '<=', b: 3 }], [0, 0]);
  const cold = solveExact(p, big());
  const hot = solveHinted(p, big(), hintOf(p));
  eq(qs(hot.x), qs(cold.x));
  eq(qs(hot.y), qs(cold.y));
  eq(hot.basis, cold.basis);
});

test('solveHinted: unbounded and infeasible problems come from the cold solver', () => {
  const none = lp([{ a: [1], op: '<=', b: 1 }, { a: [1], op: '>=', b: 2 }], [1]);
  eq(solveHinted(none, big(), { tight: [0], cols: [0] }).status, 'infeasible');
  const free = lp([{ a: [1], op: '>=', b: 1 }], [-1]);
  eq(solveHinted(free, big(), { tight: [0], cols: [0], ray: { col: 0, sign: 1 } }).status, 'unbounded');
});
