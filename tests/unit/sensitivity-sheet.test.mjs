import { test, eq, ok } from '../lib/t.mjs';
import { build } from '../../src/engine/index.js';
import { sensitivityOf, plainNumber } from '../../src/engine/analysis/sensitivity.js';
import { exactProblem, solveExact } from '../../src/engine/solvers/lp/exact.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';
import { fmt } from '../../src/ui/format.js';

const big = () => ({ budget: new Budget(1e12) });

function prepared(text) {
  const M = build(text);
  const problem = exactProblem(M);
  const result = problem ? solveExact(problem, new Budget(1e12)) : null;
  return { M, problem, result, found: problem && result ? sensitivityOf(M, problem, result, big()) : null };
}

const withB = (problem, i, b) => ({ ...problem, rows: problem.rows.map((r, k) => (k === i ? { ...r, b } : r)) });

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('plainNumber: the same text as the page shows, for 4000 random numbers and the edge cases', () => {
  const r = rng(991);
  for (let i = 0; i < 4000; i++) {
    const v = (r() < 0.5 ? -1 : 1) * Math.pow(10, Math.floor(r() * 30) - 14) * r();
    eq(plainNumber(v), fmt(v));
  }
  for (const v of [0, -0, 1e-9, 0.99e-9, 1e-5, 9.9999e-6, 1e12, 999999999999.9, NaN, Infinity, -Infinity, 1 / 3, -2.5, 1234567.891, 0.1 + 0.2]) eq(plainNumber(v), fmt(v));
});

test('sensitivityOf: the chairs and tables sheet gives the textbook prices, ranges and sentences', () => {
  const { found } = prepared('chairs >= 0\ntables >= 0\n4*chairs + 7*tables <= 280\n3*chairs + 2*tables <= 120\nprofit = 30*chairs + 50*tables\nmaximize profit');
  eq(found.inputs, []);
  eq(found.rules.map(r => [r.line, r.row, r.priceQ, r.range]), [[2, 2, '90/13', [160, 420]], [3, 3, '10/13', [80, 210]]]);
  eq(found.rules[0].price, 90 / 13);
  eq(found.rules[0].sentence, 'One more on line 3 adds 6.923077 profit. Holds from 160 to 420');
  eq(found.rules[1].sentence, 'One more on line 4 adds 0.7692308 profit. Holds from 80 to 210');
  ok(!('down' in found.rules[0]) && !('up' in found.rules[0]));
});

test('sensitivityOf: for a minimised goal a rule that costs says adds, an open end of the range says infinity', () => {
  const { found } = prepared('cost = 3*x + 2*y\nx + y >= 4\nx <= 3\nx >= 0\ny >= 0\nminimize cost');
  eq(found.rules.map(r => [r.line, r.priceQ, r.range]), [[1, '2', [0, Infinity]], [3, '1', [-Infinity, 3]]]);
  eq(found.rules[0].sentence, 'One more on line 2 adds 2 cost. Holds from 0 to ∞');
  eq(found.rules[1].sentence, 'One more on line 4 adds 1 cost. Holds from −∞ to 3');
});

test('sensitivityOf: a rule that lowers a minimised goal says removes with the size of the drop', () => {
  const { found } = prepared('cost = 0 - 3*x - 2*y\nx + y <= 10\nx <= 6\nminimize cost');
  eq(found.rules.map(r => [r.priceQ, r.sentence.split(' ').slice(5, 8).join(' ')]), [['-2', 'removes 2 cost.'], ['-1', 'removes 1 cost.']]);
});

test('sensitivityOf: a degenerate vertex reports the price below and above separately', () => {
  const { found } = prepared('x + y <= 4\nx <= 4\ny >= 0\nx >= 0\nprofit = 2*x + y\nmaximize profit');
  const kinked = found.rules.filter(r => 'down' in r);
  ok(kinked.length >= 1, JSON.stringify(found.rules));
  for (const r of kinked) {
    ok(r.down < r.up || r.down > r.up);
    ok(Math.min(r.down, r.up) <= r.price && r.price <= Math.max(r.down, r.up));
  }
});

test('sensitivityOf: a tight rule with no price and no kink is left out, one with a kink and a zero price stays and says adds', () => {
  const { found } = prepared('x >= 0\ny >= 0\nx + y <= 4\n2*x + 2*y <= 8\nprofit = x + y\nmaximize profit');
  eq(found.rules.map(r => r.line), [2, 3]);
  eq(found.rules[1].price, 0);
  eq([found.rules[1].down, found.rules[1].up], [0, 0.5]);
  ok(found.rules[1].sentence.startsWith('One more on line 4 adds 0 profit.'), found.rules[1].sentence);
  eq([found.rules[0].down, found.rules[0].up, found.rules[0].price], [0, 1, 1]);
});

test('sensitivityOf: prices of a maximised goal are negated back from the minimised form and ranges are not', () => {
  const max = prepared('x <= 5\nprofit = 3*x\nmaximize profit').found;
  const min = prepared('x <= 5\ncost = 0 - 3*x\nminimize cost').found;
  eq(max.rules.map(r => [r.priceQ, r.range]), [['3', [-Infinity, Infinity]]]);
  eq(min.rules.map(r => [r.priceQ, r.range]), [['-3', [-Infinity, Infinity]]]);
  eq(max.rules[0].sentence, 'One more on line 1 adds 3 profit. Holds from −∞ to ∞');
  const bounded = prepared('x >= 0\nx <= 5\nprofit = 3*x\nmaximize profit').found;
  eq(bounded.rules.map(r => [r.line, r.priceQ, r.range]), [[1, '3', [0, Infinity]]]);
});

test('sensitivityOf: an inexact coefficient keeps the number and drops the exact text', () => {
  const { found } = prepared('x >= 0\ny >= 0\nx + y <= pi\nprofit = x + 2*y\nmaximize profit');
  eq(found.rules.map(r => [r.line, r.priceQ, r.price]), [[0, null, -1], [2, null, 2]]);
});

test('sensitivityOf: a sheet without a goal or without an optimum has no prices', () => {
  eq(prepared('x + y <= 4').found, null);
  eq(prepared('x + y <= 4\nx + y >= 5\nmaximize x').found, null);
  eq(prepared('x >= 1\nmaximize x').found, null);
});

test('sensitivityOf: 120 random sheets, every price is the exact slope inside its range and not beyond it', () => {
  const r = rng(4417);
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let checked = 0;
  let beyond = 0;
  for (let i = 0; i < 600 && checked < 120; i++) {
    const names = ['x', 'y', 'z'].slice(0, int(2, 3));
    const lines = names.map(n => n + ' >= 0');
    for (let k = int(2, 5); k > 0; k--) lines.push(names.filter(() => r() < 0.8).map(n => int(1, 6) + '*' + n).join(' + ') + ' <= ' + int(5, 60));
    lines.push('profit = ' + names.map(n => int(1, 9) + '*' + n).join(' + '), 'maximize profit');
    const text = lines.filter(l => !l.startsWith(' <=') && !/^ ?<=/.test(l)).join('\n');
    const { M, problem, result, found } = prepared(text);
    if (M.err >= 0 || !found || result.status !== 'optimal') continue;
    for (const p of found.rules) {
      checked++;
      const b = problem.rows[p.row].b;
      const slope = p.priceQ;
      const solved = delta => {
        const r2 = solveExact(withB(problem, p.row, Q.add(b, delta)), new Budget(1e12));
        return r2.status === 'optimal' ? Q.sub(r2.f, result.f) : null;
      };
      const [lo, hi] = p.range;
      const room = Number.isFinite(hi) ? Math.min(1, (hi - Q.toNumber(b)) / 2) : 1;
      if (room > 0) {
        const delta = Q.ratio(BigInt(Math.round(room * 1000)), 1000n);
        const change = solved(delta);
        ok(change !== null, text);
        eq(Q.toString(Q.neg(change)), Q.toString(Q.mul(Q.from(slope), delta)), 'inside ' + text);
      }
      if (Number.isFinite(hi)) {
        const past = solved(Q.add(Q.sub(Q.fromDouble(hi), b), Q.from(1)));
        const expected = Q.mul(Q.from(slope), Q.add(Q.sub(Q.fromDouble(hi), b), Q.from(1)));
        if (past === null || Q.toString(Q.neg(past)) !== Q.toString(expected)) beyond++;
      }
    }
  }
  ok(checked >= 120, 'rules checked ' + checked);
  ok(beyond > 5, 'ranges with a visible end ' + beyond);
});
