import { Q } from '../../num/rational.js';
import { Budget } from '../../budget.js';
import { solveSquare } from './basis.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
const MOST_UNKNOWNS = 40;
const CUT_WORK = 200000;
const BIGGEST = 1000000n;
const DEEP = 1e-4;
const PER_ROUND = 8;

const gcd = (a, b) => {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y) [x, y] = [y, x % y];
  return x;
};
const floorOf = q => (q.n >= 0n ? q.n / q.d : -((-q.n + q.d - 1n) / q.d));
const whole = n => ({ n, d: 1n });
const part = q => Q.sub(q, whole(floorOf(q)));

export function wholeRows(problem, ints) {
  if (!problem || problem.inexact || ints.length !== problem.n || problem.n > MOST_UNKNOWNS) return null;
  return problem.rows.map(row => {
    let scale = 1n;
    for (const v of row.a) scale = scale / gcd(scale, v.d) * v.d;
    const a = row.a.map(v => v.n * (scale / v.d));
    const common = a.reduce(gcd, 0n) || 1n;
    const sign = row.op === '>=' ? -1n : 1n;
    const b = Q.mul(row.b, Q.div(whole(sign * scale), whole(common)));
    return { a: a.map(v => sign * v / common), b: row.op === '=' ? b : whole(floorOf(b)) };
  });
}

function rounded(tight, weights) {
  const n = tight[0].a.length;
  const u = weights.map(part);
  const a = [];
  for (let j = 0; j < n; j++) {
    let s = ZERO;
    for (let t = 0; t < u.length; t++) if (!Q.isZero(u[t]) && tight[t].a[j]) s = Q.add(s, Q.mul(u[t], whole(tight[t].a[j])));
    if (s.d !== 1n || s.n > BIGGEST || s.n < -BIGGEST) return null;
    a.push(s.n);
  }
  if (a.every(v => v === 0n)) return null;
  let b = ZERO;
  for (let t = 0; t < u.length; t++) if (!Q.isZero(u[t])) b = Q.add(b, Q.mul(u[t], tight[t].b));
  const common = a.reduce(gcd, 0n);
  return { a: a.map(v => v / common), b: whole(floorOf(Q.div(b, whole(common)))) };
}

export function findCuts(rows, basis, x, tol) {
  const n = x.length;
  if (!basis || basis.tight.length !== n || basis.cols.length !== n) return [];
  const tight = basis.tight.map(i => rows[i]);
  const matrix = Array.from({ length: n }, (_, j) => tight.map(r => whole(r.a[j])));
  const budget = new Budget(CUT_WORK);
  const step = () => { if (!budget.charge(1)) throw new RangeError('cut work'); };
  const away = j => Math.abs(x[j] - Math.round(x[j]));
  const order = x.map((_, j) => j).filter(j => away(j) > tol).sort((i, j) => away(j) - away(i) || i - j).slice(0, PER_ROUND);
  const found = new Map();
  for (const j of order) {
    let u;
    try {
      u = solveSquare(matrix, x.map((_, k) => (k === j ? ONE : ZERO)), step);
    } catch (e) {
      if (!(e instanceof RangeError)) throw e;
      break;
    }
    if (!u) break;
    for (const weights of [u, u.map(Q.neg)]) {
      const cut = rounded(tight, weights);
      if (!cut) continue;
      const a = cut.a.map(Number);
      const depth = (a.reduce((s, v, k) => s + v * x[k], 0) - Q.toNumber(cut.b)) / Math.hypot(...a);
      if (depth > DEEP) found.set(cut.a.join() + '|' + cut.b.n, { ...cut, depth });
    }
  }
  return [...found.values()].sort((p, q) => q.depth - p.depth).slice(0, PER_ROUND);
}

export function floatCut(cut) {
  const a = cut.a.map(Number);
  const top = Math.max(...a.map(Math.abs));
  return { a: a.map(v => v / top), b: Q.toNumber(cut.b) / top };
}
