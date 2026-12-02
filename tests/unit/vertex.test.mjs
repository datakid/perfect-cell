import { test, eq, ok, throws } from '../lib/t.mjs';
import { parseQ, showQ, solveByVertices } from '../reference/vertex.mjs';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const lp = (n, rows, c, lo, hi) => ({ n, rows: rows.map(([a, op, b]) => ({ a, op, b })), c, lo: lo || Array(n).fill(0), hi: hi || Array(n).fill(Infinity) });

test('parseQ reads integers, decimals, exponents and fractions exactly', () => {
  eq(showQ(parseQ('4.50')), '9/2');
  eq(showQ(parseQ(0.1)), '1/10');
  eq(showQ(parseQ(1e-3)), '1/1000');
  eq(showQ(parseQ('-2.5e1')), '-25');
  eq(showQ(parseQ('6/4')), '3/2');
  eq(showQ(parseQ('-3/6')), '-1/2');
  eq(showQ(parseQ(7n)), '7');
  eq(showQ(parseQ(0)), '0');
  eq(showQ(parseQ(1e21)), '1000000000000000000000');
  eq(showQ(parseQ('.5')), '1/2');
  throws(() => parseQ('abc'), /not a number/);
  throws(() => parseQ(Infinity), /not finite/);
  throws(() => parseQ('1/0'), /division by zero/);
});

test('minimise x + y over two covering rows', () => {
  const r = solveByVertices(lp(2, [[[1, 2], '>=', 4], [[3, 1], '>=', 6]], [1, 1]));
  eq(r.status, 'optimal');
  eq(r.value, '14/5');
  eq(r.x, ['8/5', '6/5']);
  eq(r.vertices.length, 1);
});

test('maximise 3x + 2y', () => {
  const r = solveByVertices(lp(2, [[[1, 1], '<=', 4], [[1, 3], '<=', 6], [[1, 0], '<=', 3]], [-3, -2]));
  eq([r.status, r.value, r.x], ['optimal', '-11', ['3', '1']]);
});

test('Chvatal 2.1', () => {
  const r = solveByVertices(lp(3, [[[2, 3, 1], '<=', 5], [[4, 1, 2], '<=', 11], [[3, 4, 2], '<=', 8]], [-5, -4, -3]));
  eq([r.status, r.value, r.x], ['optimal', '-13', ['2', '0', '1']]);
});

test('Klee-Minty cube of dimension three', () => {
  const r = solveByVertices(lp(3, [[[1, 0, 0], '<=', 5], [[4, 1, 0], '<=', 25], [[8, 4, 1], '<=', 125]], [-4, -2, -1]));
  eq([r.status, r.value, r.x], ['optimal', '-125', ['0', '0', '125']]);
});

test('fractional optimum', () => {
  const r = solveByVertices(lp(2, [[[2, 1], '<=', 4], [[1, 2], '<=', 4]], [-1, -1]));
  eq([r.value, r.x], ['-8/3', ['4/3', '4/3']]);
});

test('decimal coefficients stay exact', () => {
  const r = solveByVertices(lp(2, [[[1, 1], '>=', 100]], [0.5, 0.25], [20, -Infinity], [Infinity, 70]));
  eq([r.status, r.value, r.x], ['optimal', '65/2', ['30', '70']]);
});

test('infeasible systems', () => {
  eq(solveByVertices(lp(2, [[[1, 1], '=', 10], [[1, 0], '>=', 7], [[0, 1], '>=', 7]], [0, 0])).status, 'infeasible');
  eq(solveByVertices(lp(2, [[[1, 1], '=', 1], [[1, 1], '=', 2]], [0, 0], [-Infinity, -Infinity], [Infinity, Infinity])).status, 'infeasible');
  eq(solveByVertices(lp(1, [], [1], [1], [0])).status, 'infeasible');
  eq(solveByVertices(lp(1, [[[1], '>=', 1], [[1], '<=', 0]], [1], [-Infinity], [Infinity])).status, 'infeasible');
});

test('unbounded objectives', () => {
  eq(solveByVertices(lp(1, [], [-1], [3], [Infinity])).status, 'unbounded');
  eq(solveByVertices(lp(2, [[[1, -1], '<=', 1]], [-1, -1])).status, 'unbounded');
  const free = solveByVertices(lp(1, [], [1], [-Infinity], [Infinity]));
  eq(free.status, 'unbounded');
  eq(free.value, null);
});

test('free variables and one-sided bounds', () => {
  const r = solveByVertices(lp(1, [], [1], [-4], [Infinity]));
  eq([r.status, r.value, r.x], ['optimal', '-4', ['-4']]);
  const unique = solveByVertices(lp(2, [[[1, 1], '=', 10], [[1, -1], '=', 2]], [0, 0], [-Infinity, -Infinity], [Infinity, Infinity]));
  eq([unique.status, unique.x, unique.vertices.length], ['optimal', ['6', '4'], 1]);
});

test('non-unique optimum lists every optimal vertex', () => {
  const r = solveByVertices(lp(2, [[[1, 1], '>=', 1]], [1, 1]));
  eq([r.status, r.value], ['optimal', '1']);
  eq(r.vertices.length, 2);
  eq(r.vertices.map(v => v.join(',')).sort(), ['0,1', '1,0']);
});

test('zero objective returns the whole vertex set of the region', () => {
  const r = solveByVertices(lp(2, [[[2, 4], '=', 3], [[1, 2], '=', 1.5]], [0, 0]));
  eq([r.status, r.value], ['optimal', '0']);
  eq(r.vertices.map(v => v.join(',')).sort(), ['0,3/4', '3/2,0']);
});

test('degenerate vertices are reported once', () => {
  const r = solveByVertices(lp(2, [[[1, 1], '>=', 0], [[1, 0], '<=', 5]], [1, 1]));
  eq([r.status, r.value, r.vertices.length], ['optimal', '0', 1]);
  const pyramid = solveByVertices(lp(3, [[[1, 1, 1], '<=', 1], [[1, 1, 0], '<=', 1], [[0, 1, 1], '<=', 1], [[1, 0, 1], '<=', 1]], [-1, -1, -1]));
  eq([pyramid.status, pyramid.value], ['optimal', '-1']);
  eq(pyramid.vertices.length, 3);
});

test('bounds given as variable limits behave like rows', () => {
  const viaBounds = solveByVertices(lp(2, [[[1, 1], '<=', 10]], [-1, -2], [0, 0], [6, 7]));
  const viaRows = solveByVertices(lp(2, [[[1, 1], '<=', 10], [[1, 0], '<=', 6], [[0, 1], '<=', 7]], [-1, -2]));
  eq([viaBounds.status, viaBounds.value, viaBounds.x], [viaRows.status, viaRows.value, viaRows.x]);
  eq(viaBounds.value, '-17');
});

test('row order does not change the answer', () => {
  const rand = rng(5);
  const rows = [[[2, 3, 1], '<=', 5], [[4, 1, 2], '<=', 11], [[3, 4, 2], '<=', 8], [[1, 1, 1], '>=', 1]];
  const base = solveByVertices(lp(3, rows, [-5, -4, -3]));
  for (let i = 0; i < 12; i++) {
    const shuffled = rows.map(r => [rand(), r]).sort((a, b) => a[0] - b[0]).map(p => p[1]);
    const r = solveByVertices(lp(3, shuffled, [-5, -4, -3]));
    eq([r.status, r.value, r.x], [base.status, base.value, base.x]);
  }
});

test('size limits are enforced', () => {
  throws(() => solveByVertices(lp(7, [], Array(7).fill(1))), /limited/);
  throws(() => solveByVertices(lp(2, Array.from({ length: 13 }, () => [[1, 1], '<=', 5]), [1, 1])), /limited/);
});

test('optimum is feasible and no sampled feasible point beats it', () => {
  const rand = rng(77);
  for (let t = 0; t < 120; t++) {
    const n = 2 + Math.floor(rand() * 2), m = 2 + Math.floor(rand() * 4);
    const ri = () => Math.floor(rand() * 19) - 9;
    const rows = Array.from({ length: m }, () => [Array.from({ length: n }, ri), ['<=', '>='][Math.floor(rand() * 2)], ri() * 3]);
    const c = Array.from({ length: n }, ri);
    const problem = lp(n, rows, c, Array(n).fill(0), Array(n).fill(10));
    const r = solveByVertices(problem);
    const feasible = x => rows.every(([a, op, b]) => { const s = a.reduce((q, v, j) => q + v * x[j], 0); return op === '<=' ? s <= b + 1e-9 : s >= b - 1e-9; });
    if (r.status === 'infeasible') {
      for (let k = 0; k < 300; k++) ok(!feasible(Array.from({ length: n }, () => rand() * 10)), 'sampled point feasible in an infeasible problem');
      continue;
    }
    eq(r.status, 'optimal');
    const v = r.value.includes('/') ? Number(r.value.split('/')[0]) / Number(r.value.split('/')[1]) : Number(r.value);
    ok(feasible(r.x.map(s => (s.includes('/') ? Number(s.split('/')[0]) / Number(s.split('/')[1]) : Number(s)))), 'optimal vertex infeasible');
    for (let k = 0; k < 300; k++) {
      const x = Array.from({ length: n }, () => rand() * 10);
      if (feasible(x)) ok(c.reduce((q, w, j) => q + w * x[j], 0) >= v - 1e-9, 'sampled point beats the optimum');
    }
  }
});
