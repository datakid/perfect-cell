import { test, eq, ok } from '../lib/t.mjs';
import { rulePrices, rhsRanging, costRanging, MAX_SOLVES } from '../../src/engine/analysis/sensitivity.js';
import { solveExact, fromFloats } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { solveByVertices } from '../reference/vertex.mjs';

const INF = Infinity;
const q = s => Q.from(s);
const row = (a, op, b) => ({ a, op, b });
const lp = (n, rows, c, lo = Array(n).fill(0), hi = Array(n).fill(INF)) => ({ n, rows, lo, hi, c });
const big = () => ({ budget: new Budget(1e12) });
const solved = p => {
  const exact = fromFloats(p);
  return { exact, result: solveExact(exact, new Budget(1e12)), float: p };
};
const show = v => (v === null ? null : Q.toString(v));

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WYNDOR = lp(2, [row([1, 0], '<=', 4), row([0, 2], '<=', 12), row([3, 2], '<=', 18)], [-3, -5]);

const valueAt = (p, rowIndex, b) => solveByVertices({ ...p, rows: p.rows.map((r, i) => (i === rowIndex ? { ...r, b } : r)) });
const valueWithCost = (p, c) => solveByVertices({ ...p, c });

test('rulePrices: the classic production example gives the textbook prices and ranges', () => {
  const { exact, result } = solved(WYNDOR);
  eq([result.status, Q.toString(result.f)], ['optimal', '-36']);
  const r = rulePrices(exact, result, big());
  eq(r.complete, true);
  eq(r.prices.map(p => [p.row, show(p.price), show(p.down), show(p.up), p.degenerate, p.range.map(show)]), [[1, '-3/2', '-3/2', '-3/2', false, ['6', '18']], [2, '-1', '-1', '-1', false, ['12', '24']]]);
  eq(r.solves, 0);
  const none = rulePrices(exact, result, { budget: new Budget(0), maxSolves: 0 });
  eq([none.complete, none.prices.length, none.solves], [true, 2, 0]);
});

test('rulePrices: a slack row has no price entry', () => {
  const { exact, result } = solved(lp(1, [row([1], '<=', 10), row([1], '<=', 4)], [-1]));
  eq(rulePrices(exact, result, big()).prices.map(p => [p.row, show(p.price)]), [[1, '-1']]);
});

test('rulePrices: a kink very close to the current value needs several halvings of the nudge', () => {
  const p = { n: 1, rows: [{ a: [q(1)], op: '<=', b: q(4) }, { a: [q(1)], op: '<=', b: Q.fromDecimal('4.01') }], lo: [q(0)], hi: [null], c: [q(-1)] };
  const result = solveExact(p, new Budget(1e12));
  const r = rulePrices(p, result, big());
  eq(r.prices.map(x => [x.row, show(x.price), show(x.down), show(x.up), x.degenerate]), [[0, '-1', '-1', '-1', false]]);
  eq(r.solves, 0);
});

const single = (rows, c = [q(-1)]) => ({ n: 1, rows: rows.map(([op, b]) => ({ a: [q(1)], op, b: Q.fromDecimal(b) })), lo: [q(0)], hi: [null], c });
const priced = p => {
  const result = solveExact(p, new Budget(1e12));
  const out = rulePrices(p, result, big());
  return [out.solves, out.complete, out.prices.map(x => [x.row, show(x.price), show(x.down), show(x.up)])];
};

test('rulePrices: a price the basis confirms needs no nudge, even with a kink closer than ten halvings', () => {
  eq(priced(single([['<=', '100'], ['<=', '103']])), [0, true, [[0, '-1', '-1', '-1']]]);
  eq(priced(single([['<=', '4'], ['<=', '4.00001']])), [0, true, [[0, '-1', '-1', '-1']]]);
});

test('rulePrices: a kink very close to a degenerate row needs several halvings of the nudge', () => {
  const r = priced(single([['<=', '4'], ['<=', '4'], ['<=', '4.01']]));
  eq(r, [4, true, [[0, '-1', '-1', '0'], [1, '0', '-1', '0']]]);
});

test('rulePrices: where the basis cannot confirm a side, the first nudge is a sixteenth of the right-hand side and halves until the slopes agree', () => {
  eq(priced(single([['<=', '100'], ['<=', '100'], ['<=', '103']])), [4, true, [[0, '-1', '-1', '0'], [1, '0', '-1', '0']]]);
});

test('rulePrices: a nudge that makes the problem infeasible is halved until it does not', () => {
  eq(priced(single([['>=', '3'], ['>=', '3'], ['<=', '3.01']], [q(1)])), [9, true, [[0, '0', '0', '1'], [1, '1', '0', '1']]]);
});

test('rulePrices: a side the basis cannot confirm and ten halvings cannot confirm is left out rather than shown', () => {
  eq(priced(single([['<=', '4'], ['<=', '4'], ['>=', '3.9999999']])), [12, true, [[0, '-1', '-1', '0']]]);
});

test('rulePrices: two identical tight rows are both reported, each with its own up and down price', () => {
  const { exact, result } = solved(lp(1, [row([1], '<=', 4), row([1], '<=', 4)], [-1]));
  eq(rulePrices(exact, result, big()).prices.map(p => [p.row, show(p.down), show(p.up), p.degenerate]), [[0, '-1', '0', true], [1, '-1', '0', true]]);
});

test('rulePrices: a degenerate optimum gets different prices up and down and is flagged', () => {
  const { exact, result } = solved(lp(2, [row([1, 0], '<=', 1), row([0, 1], '<=', 1), row([1, 1], '<=', 2)], [-1, -1]));
  const r = rulePrices(exact, result, big());
  eq(r.prices.map(p => [p.row, show(p.price), show(p.down), show(p.up), p.degenerate]), [[0, '-1', '-1', '0', true], [1, '-1', '-1', '0', true], [2, '0', '-1', '0', true]]);
  for (const p of r.prices) ok(Q.cmp(p.down, p.price) <= 0 && Q.cmp(p.price, p.up) <= 0);
});

test('rulePrices: equality rows and >= rows carry prices with the right sign', () => {
  const { exact, result } = solved(lp(2, [row([1, 1], '=', 10), row([1, 0], '>=', 3), row([0, 1], '<=', 4)], [2, 1]));
  eq([result.status, Q.toString(result.f)], ['optimal', '16']);
  const r = rulePrices(exact, result, big());
  eq(r.prices.map(p => [p.row, show(p.price), p.range.map(show)]), [[0, '2', ['7', null]], [2, '-1', ['0', '7']]]);
  const ge = solved(lp(1, [row([1], '>=', 3)], [1]));
  eq(rulePrices(ge.exact, ge.result, big()).prices.map(p => [p.row, show(p.price), p.range.map(show)]), [[0, '1', ['0', null]]]);
});

test('rulePrices: bounds that bind do not appear as rows, free variables work', () => {
  const { exact, result } = solved(lp(2, [row([1, 1], '>=', -10), row([1, -1], '<=', 3)], [1, 1], [-INF, -INF], [INF, INF]));
  const r = rulePrices(exact, result, big());
  eq(r.prices.map(p => [p.row, show(p.price)]), [[0, '1']]);
});

test('rulePrices: ranges can be unbounded on either side', () => {
  const { exact, result } = solved(lp(2, [row([1, 1], '>=', 4)], [1, 2], [-INF, 0]));
  const r = rulePrices(exact, result, big());
  eq(r.prices.map(p => [p.row, show(p.price), p.range.map(show)]), [[0, '1', [null, null]]]);
  const one = solved(lp(2, [row([1, 1], '>=', 4)], [1, 2]));
  eq(rulePrices(one.exact, one.result, big()).prices.map(p => p.range.map(show)), [['0', null]]);
});

test('rulePrices: the re-solve cap stops early and says so, a spent budget gives no prices', () => {
  const p = single([['<=', '100'], ['<=', '100'], ['<=', '103']]);
  const result = solveExact(p, new Budget(1e12));
  const run = o => {
    const r = rulePrices(p, result, { budget: new Budget(1e12), ...o });
    return [r.complete, r.prices.length, r.solves];
  };
  eq(run({ maxSolves: 2 }), [false, 1, 2]);
  eq(run({ maxSolves: 3 }), [false, 1, 3]);
  eq(run({ maxSolves: 4 }), [true, 2, 4]);
  eq(run({ budget: new Budget(0) }), [false, 0, 2]);
  eq(MAX_SOLVES, 200);
});

test('rulePrices, rhsRanging, costRanging: refuse results that are not a proven optimum of this problem', () => {
  const { exact, result } = solved(WYNDOR);
  eq(rulePrices(exact, { ...result, status: 'infeasible' }, big()), null);
  eq(rulePrices(exact, { ...result, basis: null }, big()), null);
  eq(rulePrices(exact, { ...result, basis: { ...result.basis, head: [result.basis.head[0], result.basis.head[0], result.basis.head[1]] } }, big()), null);
  eq(rulePrices(exact, { ...result, basis: { ...result.basis, head: result.basis.head.slice(0, 2) } }, big()), null);
  eq(rulePrices(exact, { ...result, y: result.y.map(v => Q.add(v, q(1))) }, big()), null);
  eq(rulePrices(exact, { ...result, x: result.x.map(v => Q.add(v, q(1))) }, big()), null);
  eq(rulePrices(exact, null, big()), null);
  const wrong = { ...result, basis: { ...result.basis, head: [0, 1, 4] } };
  eq(rhsRanging(exact, wrong, [q(0), q(1), q(0)]), null);
  eq(costRanging(exact, wrong, [q(1), q(0)]), null);
  eq(rhsRanging(exact, result, [q(0), q(1)]), null);
  eq(costRanging(exact, result, [q(1)]), null);
});

test('rhsRanging: a basic variable with both bounds limits the range from each side, and a singular basis is refused', () => {
  const { exact, result } = solved(lp(2, [row([1, 1], '<=', 5)], [-1, -1], [0, 0], [3, 4]));
  eq(result.status, 'optimal');
  const r = rhsRanging(exact, result, [q(1)]);
  eq([show(r.slope), r.range.map(show)], ['-1', ['-2', '2']]);
  const w = solved(WYNDOR);
  eq(rulePrices(w.exact, { ...w.result, basis: { ...w.result.basis, head: [0, 2, 4] } }, big()), null);
});

test('rhsRanging: slope and range of a direction, checked at both ends and just beyond them', () => {
  const { exact, result } = solved(WYNDOR);
  const r = rhsRanging(exact, result, [q(0), q(1), q(0)]);
  eq([show(r.slope), r.range.map(show)], ['-3/2', ['-6', '6']]);
  for (const theta of [-6, 0, 6, 3]) eq(valueAt(WYNDOR, 1, String(12 + theta)).value, Q.toString(Q.add(result.f, Q.mul(r.slope, q(theta)))));
  ok(valueAt(WYNDOR, 1, '19').value !== Q.toString(Q.add(result.f, Q.mul(r.slope, q(7)))));
  ok(valueAt(WYNDOR, 1, '5.9').value !== Q.toString(Q.add(result.f, Q.mul(r.slope, Q.fromDecimal('-6.1')))));
  const both = rhsRanging(exact, result, [q(0), q(1), q(1)]);
  eq([show(both.slope), both.range.map(show)], ['-5/2', ['-12', null]]);
  const none = rhsRanging(exact, result, [q(0), q(0), q(0)]);
  eq([show(none.slope), none.range], ['0', [null, null]]);
});

test('costRanging: the textbook ranges of both objective coefficients and the slope is the optimal point', () => {
  const { exact, result } = solved(WYNDOR);
  const first = costRanging(exact, result, [q(1), q(0)]);
  eq([show(first.slope), first.range.map(show)], ['2', ['-9/2', '3']]);
  const second = costRanging(exact, result, [q(0), q(1)]);
  eq([show(second.slope), second.range.map(show)], ['6', [null, '3']]);
  for (const theta of ['-4.5', '0', '3', '2']) {
    const c = [String(-3 + Number(theta)), '-5'];
    eq(valueWithCost(WYNDOR, c).value, Q.toString(Q.add(result.f, Q.mul(first.slope, Q.fromDecimal(theta)))));
  }
  ok(valueWithCost(WYNDOR, ['0.5', '-5']).value !== Q.toString(Q.add(result.f, Q.mul(first.slope, Q.fromDecimal('3.5')))));
  ok(valueWithCost(WYNDOR, ['-7.6', '-5']).value !== Q.toString(Q.add(result.f, Q.mul(first.slope, Q.fromDecimal('-4.6')))));
  ok(valueWithCost(WYNDOR, ['-3', '-1.9']).value !== Q.toString(Q.add(result.f, Q.mul(second.slope, Q.fromDecimal('3.1')))));
});

test('costRanging: variables at an upper bound, free variables and fixed variables', () => {
  const upper = solved(lp(2, [row([1, 1], '<=', 10)], [-1, -2], [0, 0], [4, 3]));
  const u = costRanging(upper.exact, upper.result, [q(1), q(0)]);
  eq([show(u.slope), u.range.map(show)], ['4', [null, '1']]);
  const free = solved(lp(2, [row([1, 1], '=', 5), row([1, -1], '<=', 1)], [1, 2], [-INF, -INF], [INF, INF]));
  const f = costRanging(free.exact, free.result, [q(1), q(0)]);
  eq([show(f.slope), f.range.map(show)], ['3', [null, '1']]);
  const loose = solved(lp(2, [row([1, 0], '<=', 5)], [-1, 0], [0, -INF], [INF, INF]));
  eq(costRanging(loose.exact, loose.result, [q(0), q(1)]).range.map(show), ['0', '0']);
  const fixed = solved(lp(2, [row([1, 1], '<=', 10)], [-1, -1], [3, 0], [3, INF]));
  const x = costRanging(fixed.exact, fixed.result, [q(1), q(0)]);
  eq(x.range, [null, null]);
});

function randomLP(r) {
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  const n = int(2, 4);
  const m = int(1, 5);
  const rows = Array.from({ length: m }, () => row(Array.from({ length: n }, () => (r() < 0.3 ? 0 : int(-4, 6))), r() < 0.2 ? '=' : r() < 0.5 ? '<=' : '>=', int(0, 20)));
  const lo = Array.from({ length: n }, () => int(-3, 0));
  const hi = lo.map(v => v + int(2, 9));
  return lp(n, rows, Array.from({ length: n }, () => int(-6, 6)), lo, hi);
}

test('rhsRanging and costRanging: inside the ranges the optimal value is exactly linear (checked by vertex enumeration on 250 random LPs)', () => {
  const r = rng(2468);
  let rhsChecked = 0;
  let costChecked = 0;
  for (let i = 0; i < 250; i++) {
    const p = randomLP(r);
    const { exact, result } = solved(p);
    if (result.status !== 'optimal') continue;
    const k = Math.floor(r() * p.rows.length);
    const dir = p.rows.map((_, j) => (j === k ? q(1) : q(0)));
    const rr = rhsRanging(exact, result, dir);
    ok(rr !== null);
    const points = [rr.range[0], rr.range[1], Q.ratio(1n, 3n)].filter(v => v !== null && Q.cmp(Q.abs(v), q(1000)) < 0);
    for (const theta of points) {
      if (rr.range[0] !== null && Q.cmp(theta, rr.range[0]) < 0) continue;
      if (rr.range[1] !== null && Q.cmp(theta, rr.range[1]) > 0) continue;
      const got = valueAt(p, k, Q.toString(Q.add(Q.fromDouble(p.rows[k].b), theta)));
      eq(got.status, 'optimal');
      eq(got.value, Q.toString(Q.add(result.f, Q.mul(rr.slope, theta))), 'rhs case ' + i);
      rhsChecked++;
    }
    const j = Math.floor(r() * p.n);
    const dc = p.c.map((_, t) => (t === j ? q(1) : q(0)));
    const cr = costRanging(exact, result, dc);
    ok(cr !== null);
    const cpoints = [cr.range[0], cr.range[1], Q.ratio(-1n, 4n)].filter(v => v !== null && Q.cmp(Q.abs(v), q(1000)) < 0);
    for (const theta of cpoints) {
      if (cr.range[0] !== null && Q.cmp(theta, cr.range[0]) < 0) continue;
      if (cr.range[1] !== null && Q.cmp(theta, cr.range[1]) > 0) continue;
      const c = p.c.map((v, t) => (t === j ? Q.toString(Q.add(Q.fromDouble(v), theta)) : String(v)));
      const got = valueWithCost(p, c);
      eq(got.value, Q.toString(Q.add(result.f, Q.mul(cr.slope, theta))), 'cost case ' + i);
      costChecked++;
    }
  }
  ok(rhsChecked > 200 && costChecked > 150, rhsChecked + ' ' + costChecked);
});

test('rulePrices: every price of 150 random LPs equals the one-sided slope of the exact value function, found by vertex enumeration', () => {
  const r = rng(1357);
  let priced = 0;
  const h = Q.ratio(1n, 10n ** 7n);
  for (let i = 0; i < 150; i++) {
    const p = randomLP(r);
    const { exact, result } = solved(p);
    if (result.status !== 'optimal') continue;
    const out = rulePrices(exact, result, big());
    ok(out !== null && out.complete, 'case ' + i);
    for (const pr of out.prices) {
      const base = Q.fromDouble(p.rows[pr.row].b);
      const upV = valueAt(p, pr.row, Q.toString(Q.add(base, h)));
      const downV = valueAt(p, pr.row, Q.toString(Q.sub(base, h)));
      if (upV.status === 'optimal') eq(Q.toString(Q.div(Q.sub(Q.from(upV.value), result.f), h)), Q.toString(pr.up), 'up of case ' + i);
      if (downV.status === 'optimal') eq(Q.toString(Q.div(Q.sub(result.f, Q.from(downV.value)), h)), Q.toString(pr.down), 'down of case ' + i);
      ok(Q.cmp(pr.down, pr.price) <= 0 && Q.cmp(pr.price, pr.up) <= 0);
      priced++;
    }
  }
  ok(priced > 40, 'priced ' + priced);
});
