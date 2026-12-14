import { test, eq, ok } from '../lib/t.mjs';
import { build, solve } from '../../src/engine/index.js';
import { exactProblem, solveExact } from '../../src/engine/solvers/lp/exact.js';
import { inputRanges } from '../../src/engine/analysis/sensitivity.js';
import { Budget } from '../../src/engine/budget.js';
import { Q } from '../../src/engine/num/rational.js';

const SHEET = 'cost = 4.50\nprice = 12\nwood = 280\nhours = 120\nchairs >= 0\ntables >= 0\n4*chairs + 7*tables <= wood\n3*chairs + 2*tables <= hours\nprofit = (price - cost) * chairs + 50 * tables\nmaximize profit';

const inputsOf = text => {
  const R = solve(build(text));
  return R.sensitivity ? R.sensitivity.inputs : null;
};

const near = (a, b, slack) => (a === null || b === null ? a === b : Math.abs(a - b) <= slack);

function tightKey(text) {
  const M = build(text);
  if (M.err >= 0) return 'error';
  const p = exactProblem(M);
  if (!p) return 'none';
  const r = solveExact(p, new Budget(1e8));
  if (r.status !== 'optimal') return r.status;
  return p.rows.map((row, i) => (Q.cmp(row.a.reduce((s, v, j) => Q.add(s, Q.mul(v, r.x[j])), Q.from(0)), row.b) === 0 ? i : -1)).filter(i => i >= 0).join(',');
}

const withValue = (text, line, value) => text.split('\n').map((l, i) => (i === line ? l.replace(/=\s*-?[\d.]+\s*$/, '= ' + value) : l)).join('\n');

test('inputRanges: the chairs and tables sheet gives the ranges that can be worked out by hand', () => {
  const found = inputsOf(SHEET);
  eq(found.map(i => [i.name, i.line, i.value, i.approx]), [['cost', 0, 4.5, true], ['price', 1, 12, true], ['wood', 2, 280, true], ['hours', 3, 120, true]]);
  const by = Object.fromEntries(found.map(i => [i.name, i.range]));
  ok(near(by.cost[0], -16.5714285714, 0.01) && by.cost[1] === null, JSON.stringify(by.cost));
  ok(by.price[0] === null && near(by.price[1], 33.0714285714, 0.01), JSON.stringify(by.price));
  ok(near(by.wood[0], 0, 0.1) && near(by.wood[1], 420, 0.1), JSON.stringify(by.wood));
  ok(near(by.hours[0], 80, 0.05) && by.hours[1] === null, JSON.stringify(by.hours));
});

test('inputRanges: sentences follow the template with the page number format and an open end shown as infinity', () => {
  const found = inputsOf(SHEET);
  eq(found[0].sentence, 'cost can move from −16.57125 to ∞ before the tight rules change');
  ok(/^price can move from −∞ to 33\.07\d+ before the tight rules change$/.test(found[1].sentence), found[1].sentence);
  ok(/^wood can move from 0(\.\d+)? to 419\.99\d* before the tight rules change$/.test(found[2].sentence) || /^wood can move from [\d.]+ to 4(19|20)[\d.,]* before/.test(found[2].sentence), found[2].sentence);
});

test('inputRanges: only typed numbers that reach the rules or the goal are inputs', () => {
  const text = 'unused = 5\nrate = 5%\nloss = -3\nshare = 2 * 3\nx >= 0\nx <= 10 + loss * 0 + share * 0\nmaximize x * (rate + 1) + loss * 0';
  const found = inputsOf(text);
  eq(found.map(i => i.name), ['loss']);
  eq(found[0].value, -3);
  eq(inputsOf('x >= 0\nx <= 10\nmaximize x').length, 0);
  eq(inputsOf('x >= 1\nx <= 0'), null);
});

test('inputRanges: no more than six inputs, and a sheet without prices has none', () => {
  const names = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  const text = names.map((n, i) => n + ' = ' + (i + 2)).join('\n') + '\nx >= 0\nx <= ' + names.join(' + ') + '\nmaximize x';
  const found = inputsOf(text);
  ok(found.length <= 6 && found.length >= 1, 'inputs ' + found.length);
  eq(found.map(i => i.name), names.slice(0, found.length));
});

test('inputRanges: on 80 random sheets every range keeps the tight rules inside and changes them just outside', () => {
  let s = 12345;
  const r = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const int = (a, b) => a + Math.floor(r() * (b - a + 1));
  let sheets = 0;
  let sides = 0;
  for (let k = 0; k < 400 && sheets < 80; k++) {
    const caps = [int(20, 60), int(20, 60)];
    const c = [int(1, 9), int(1, 9)];
    const text = ['cap1 = ' + caps[0], 'cap2 = ' + caps[1], 'u = ' + c[0], 'v = ' + c[1], 'x >= 0', 'y >= 0', int(1, 5) + '*x + ' + int(1, 5) + '*y <= cap1', int(1, 5) + '*x + ' + int(1, 5) + '*y <= cap2', 'goal = u * x + v * y', 'maximize goal'].join('\n');
    const found = inputsOf(text);
    if (!found || found.length === 0) continue;
    sheets++;
    const base = tightKey(text);
    for (const input of found) {
      eq(tightKey(withValue(text, input.line, input.value)), base);
      const [lo, hi] = input.range;
      const width = 0.01 * (Math.abs(input.value) + 1);
      if (lo !== null) {
        eq(tightKey(withValue(text, input.line, lo + width)), base, input.name + ' just inside the low end of ' + JSON.stringify(text));
        ok(tightKey(withValue(text, input.line, lo - width - 0.002 * Math.abs(lo))) !== base, input.name + ' just outside the low end ' + lo + ' of ' + JSON.stringify(text));
        sides++;
      } else eq(tightKey(withValue(text, input.line, input.value - 1e4)), base, input.name + ' far below');
      if (hi !== null) {
        eq(tightKey(withValue(text, input.line, hi - width)), base, input.name + ' just inside the high end of ' + JSON.stringify(text));
        ok(tightKey(withValue(text, input.line, hi + width + 0.002 * Math.abs(hi))) !== base, input.name + ' just outside the high end ' + hi + ' of ' + JSON.stringify(text));
        sides++;
      } else eq(tightKey(withValue(text, input.line, input.value + 1e4)), base, input.name + ' far above');
    }
  }
  ok(sheets >= 80 && sides >= 100, sheets + ' sheets, ' + sides + ' bounded sides');
});

test('inputRanges: when the re-solves run out the inputs so far are kept whole and the rest are left out', () => {
  const M = build(SHEET);
  const problem = exactProblem(M);
  const result = solveExact(problem, new Budget(1e8));
  const all = inputRanges(M, problem, result, {});
  eq(all.length, 4);
  for (const solves of [0, 10, 40, 80, 120]) {
    const some = inputRanges(M, problem, result, { solves });
    ok(some.length < all.length || solves >= 120, 'solves ' + solves + ' gave ' + some.length);
    eq(some, all.slice(0, some.length));
  }
  eq(inputRanges(M, problem, result, { solves: 0 }), []);
});

test('inputRanges: definitions reached along millions of paths are each followed once', () => {
  const defs = ['p0 = 1', 'q0 = 2'];
  for (let i = 1; i <= 30; i++) defs.push('p' + i + ' = p' + (i - 1) + ' + q' + (i - 1), 'q' + i + ' = p' + (i - 1) + ' + q' + (i - 1));
  const found = inputsOf(defs.join('\n') + '\nx >= 0\nx <= p30 + q30\nmaximize x');
  eq(found.map(i => i.name), ['p0', 'q0']);
});
