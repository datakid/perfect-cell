import { test, eq, ok, throws } from '../lib/t.mjs';
import { parseQ, showQ, isPSD, checkKKT } from '../reference/kkt.mjs';

const rng = seed => () => {
  seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const qp = (H, g, rows = [], lo, hi) => ({ n: g.length, H, g, rows: rows.map(([a, op, b]) => ({ a, op, b })), lo, hi });
const verdict = r => [r.feasible, r.kkt, r.optimal];

test('number parsing is exact', () => {
  eq(showQ(parseQ('1/3')), '1/3');
  eq(showQ(parseQ(0.25)), '1/4');
  eq(showQ(parseQ('-.5')), '-1/2');
  eq(showQ(parseQ(3n)), '3');
  throws(() => parseQ('x'), /not a number/);
  throws(() => parseQ(NaN), /not finite/);
});

test('positive semidefinite test', () => {
  ok(isPSD([[2, 0], [0, 2]]));
  ok(isPSD([[1, 1], [1, 1]]));
  ok(isPSD([[0, 0], [0, 0]]));
  ok(isPSD([[4, 2], [2, 1]]));
  ok(isPSD([[1]]));
  ok(isPSD([]));
  ok(!isPSD([[1, 2], [2, 1]]));
  ok(!isPSD([[-1]]));
  ok(!isPSD([[0, 1], [1, 0]]));
  ok(!isPSD([[1, 0], [0, -1e-9]]));
  ok(!isPSD([[2, 1, 0], [1, 2, 3], [0, 3, 1]]));
  ok(isPSD([[2, -1, 0], [-1, 2, -1], [0, -1, 2]]));
  ok(isPSD([['1/3', '1/6'], ['1/6', '1/12']]));
  ok(!isPSD([['1/3', '1/6'], ['1/6', '1/13']]));
  throws(() => isPSD([[1, 2], [3, 1]]), /not symmetric/);
  throws(() => isPSD([[1, 2]]), /not square/);
});

test('projection onto a half plane is optimal at the foot point', () => {
  const p = qp([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2]]);
  const r = checkKKT(p, [1, 1]);
  eq(verdict(r), [true, true, true]);
  eq(r.value, '2');
  eq(r.multipliers, ['2']);
  eq(r.psd, true);
});

test('a vertex needs one multiplier per active constraint', () => {
  const p = qp([[2, 0], [0, 2]], [0, 0], [[[1, 0], '>=', 1], [[0, 1], '>=', 1]]);
  const r = checkKKT(p, [1, 1]);
  eq(verdict(r), [true, true, true]);
  eq(r.multipliers, ['2', '2']);
  eq(verdict(checkKKT(p, [1, 2])), [true, false, false]);
  eq(verdict(checkKKT(p, [2, 1])), [true, false, false]);
  const q = qp([[2, 0], [0, 2]], [0, -6], [[[1, 0], '>=', 1], [[0, 1], '<=', 2]]);
  eq(verdict(checkKKT(q, [1, 2])), [true, true, true]);
  eq(checkKKT(q, [1, 2]).multipliers, ['2', '2']);
});

test('wrong, interior and infeasible points are rejected', () => {
  const p = qp([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2]]);
  eq(verdict(checkKKT(p, [2, 0])), [true, false, false]);
  eq(verdict(checkKKT(p, [2, 2])), [true, false, false]);
  eq(verdict(checkKKT(p, [0, 0])), [false, false, false]);
  eq(checkKKT(p, [0, 0]).multipliers, null);
});

test('unconstrained quadratic', () => {
  const p = qp([[1]], [-1]);
  eq(verdict(checkKKT(p, [1])), [true, true, true]);
  eq(checkKKT(p, [1]).value, '-1/2');
  eq(verdict(checkKKT(p, [0])), [true, false, false]);
  eq(verdict(checkKKT(p, ['1/2'])), [true, false, false]);
});

test('bounds act as constraints with signed multipliers', () => {
  const p = qp([[2]], [-6], [], [-Infinity], [2]);
  const r = checkKKT(p, [2]);
  eq(verdict(r), [true, true, true]);
  eq(r.value, '-8');
  eq(r.multipliers, ['2']);
  eq(verdict(checkKKT(qp([[2]], [0], [], [-1], [Infinity]), [-1])), [true, false, false]);
  eq(verdict(checkKKT(qp([[2]], [0], [], [-1], [Infinity]), [0])), [true, true, true]);
});

test('a fixed variable counts as an equality with a free multiplier', () => {
  const p = qp([[2]], [4], [], [3], [3]);
  const r = checkKKT(p, [3]);
  eq(verdict(r), [true, true, true]);
  eq(r.multipliers, ['-10']);
  eq(verdict(checkKKT(p, [2])), [false, false, false]);
});

test('equality multipliers may have either sign', () => {
  const p = qp([[2, 0], [0, 2]], [4, 4], [[[1, 1], '=', 2]]);
  const r = checkKKT(p, [1, 1]);
  eq(verdict(r), [true, true, true]);
  eq(r.multipliers, ['-6']);
});

test('dependent active constraints are handled', () => {
  const p = qp([[2, 0], [0, 2]], [0, 0], [[[1, 1], '>=', 2], [[2, 2], '>=', 4]]);
  const r = checkKKT(p, [1, 1]);
  eq(verdict(r), [true, true, true]);
  ok(r.multipliers.filter(m => m !== '0').length === 1);
});

test('degenerate vertex with more active constraints than variables', () => {
  const p = qp([[0]], [1], [[[1], '>=', 0], [[1], '>=', 0], [[2], '>=', 0]]);
  const r = checkKKT(p, [0]);
  eq(verdict(r), [true, true, true]);
  ok(r.multipliers.some(m => m !== '0'));
  const q = qp([[2]], [1], [[[1], '>=', 0], [[1], '>=', 0], [[2], '>=', 0]]);
  eq(verdict(checkKKT(q, [0])), [true, true, true]);
  eq(verdict(checkKKT(qp([[0]], [-1], [[[1], '>=', 0], [[1], '>=', 0]]), [0])), [true, false, false]);
});

test('non convex problems satisfy KKT without being certified', () => {
  const p = qp([[-2]], [0], [], [-1], [1]);
  const r = checkKKT(p, [1]);
  eq([r.feasible, r.kkt, r.psd, r.psdReduced, r.optimal], [true, true, false, false, false]);
  const s = checkKKT(p, [0]);
  eq([s.kkt, s.optimal], [true, false]);
});

test('indefinite H is fine when it is positive on the equality null space', () => {
  const p = qp([[2, 0], [0, -2]], [0, 0], [[[0, 1], '=', 0]]);
  const r = checkKKT(p, [0, 0]);
  eq([r.psd, r.psdReduced, r.kkt, r.optimal], [false, true, true, true]);
  eq(r.value, '0');
  const q = qp([[2, 0], [0, -2]], [0, 0], [[[0, 1], '<=', 0]]);
  const s = checkKKT(q, [0, 0]);
  eq([s.psdReduced, s.optimal], [false, false]);
});

test('the equality null space uses the true basis', () => {
  const H = [[0, 1, 0], [1, 1, 0], [0, 0, 1]];
  const bad = checkKKT(qp(H, [0, 0, 0], [[[1, 1, 1], '=', 0]]), [0, 0, 0]);
  eq([bad.kkt, bad.psdReduced, bad.optimal], [true, false, false]);
  const good = checkKKT(qp([[0, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0], [[[1, 1, 1], '=', 0]]), [0, 0, 0]);
  eq([good.kkt, good.psdReduced, good.optimal], [true, true, true]);
  const twoEq = checkKKT(qp([[1, 0, 0], [0, 1, 0], [0, 0, 1]], [0, 0, 0], [[[1, 1, 1], '=', 0], [[1, -1, 0], '=', 0]]), [0, 0, 0]);
  eq(twoEq.optimal, true);
});

test('rational data stays exact', () => {
  const p = qp([['1/3', 0], [0, '1/3']], ['-1/3', 0], [[[1, 0], '<=', '1/2']]);
  const r = checkKKT(p, ['1/2', 0]);
  eq(verdict(r), [true, true, true]);
  eq(r.value, '-1/8');
  eq(r.multipliers, ['1/6']);
});

test('inputs are validated', () => {
  throws(() => checkKKT(qp([[1, 2], [3, 1]], [0, 0]), [0, 0]), /not symmetric/);
  throws(() => checkKKT(qp([[1]], [0, 0]), [0, 0]), /dimension/);
  throws(() => checkKKT(qp([[1]], [0]), [0, 0]), /dimension/);
  throws(() => checkKKT({ n: 2, H: [[1, 0], [0, 1]], g: [0, 0], rows: [] }, [0]), /dimension/);
});

test('constructed optimal points are certified and random points are never wrongly certified', () => {
  const rand = rng(2468);
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  let certified = 0, rejected = 0;
  for (let t = 0; t < 150; t++) {
    const n = 2;
    const B = Array.from({ length: n }, () => Array.from({ length: n }, () => ri(-2, 2)));
    const H = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => B.reduce((s, row) => s + row[i] * row[j], 0)));
    const star = Array.from({ length: n }, () => ri(-3, 3));
    const rows = [], lambdas = [];
    for (let k = 0; k < 3; k++) {
      const a = Array.from({ length: n }, () => ri(-2, 2));
      const val = a.reduce((s, v, i) => s + v * star[i], 0);
      const mode = ri(0, 2);
      if (mode === 0) { rows.push([a, '<=', val]); lambdas.push(ri(0, 2)); }
      else if (mode === 1) { rows.push([a, '<=', val + ri(1, 3)]); lambdas.push(0); }
      else { rows.push([a, '>=', val - ri(1, 3)]); lambdas.push(0); }
    }
    const g = Array.from({ length: n }, (_, i) => -H[i].reduce((s, h, j) => s + h * star[j], 0) - rows.reduce((s, r, k) => s + lambdas[k] * r[0][i], 0));
    const p = qp(H, g, rows);
    const r = checkKKT(p, star);
    ok(r.feasible && r.kkt && r.optimal, 'constructed case ' + t);
    certified++;
    const value = x => 0.5 * x.reduce((s, xi, i) => s + xi * H[i].reduce((q, h, j) => q + h * x[j], 0), 0) + g.reduce((s, gi, i) => s + gi * x[i], 0);
    const best = r.value.includes('/') ? Number(r.value.split('/')[0]) / Number(r.value.split('/')[1]) : Number(r.value);
    for (let k = 0; k < 40; k++) {
      const x = Array.from({ length: n }, () => ri(-6, 6));
      const c = checkKKT(p, x);
      if (c.optimal) {
        ok(Math.abs(value(x) - best) < 1e-9, 'certified point with a different value');
      } else rejected++;
      const feasible = rows.every(([a, op, b]) => { const s = a.reduce((q, v, i) => q + v * x[i], 0); return op === '<=' ? s <= b : s >= b; });
      if (feasible) ok(value(x) >= best - 1e-9, 'feasible point beats a certified optimum');
    }
  }
  ok(certified === 150 && rejected > 1000);
});
