import { simplex as tableau } from './tableau.js';
import { solveLP } from './interface.js';
import { Budget } from '../../budget.js';

export const FAST_SIZE = 30000;
export const TIE_SIZE = 100000;
const FAST_WORK = 4e9;
const OPS = { '<': '<=', '>': '>=', '=': '=' };

function residual(A, ops, b, x) {
  let worst = 0;
  for (let i = 0; i < A.length; i++) {
    let s = 0;
    for (let j = 0; j < x.length; j++) s += A[i][j] * x[j];
    const d = s - b[i];
    worst = Math.max(worst, ops[i] === '=' ? Math.abs(d) : ops[i] === '<' ? d : -d);
  }
  return worst;
}

function hintOf(r, n, m) {
  const basic = new Set(r.basis.head);
  const tight = [];
  for (let i = 0; i < m; i++) if (!basic.has(n + i)) tight.push(i);
  const cols = r.basis.head.filter(h => h < n).sort((a, b) => a - b);
  return tight.length === cols.length ? { tight, cols } : null;
}

function singleOptimum(r, ops, c) {
  const basic = new Set(r.basis.head);
  const n = c.length;
  let big = 0;
  for (const v of c) big = Math.max(big, Math.abs(v));
  const tol = 1e-7 * (1 + big);
  for (let j = 0; j < n; j++) if (!basic.has(j) && !(Math.abs(r.d[j]) > tol)) return false;
  return ops.every((op, i) => op === '=' || basic.has(n + i) || Math.abs(r.y[i]) > tol);
}

export function solveFast(A, ops, b, c, feas, tied = false) {
  const n = c.length;
  let r;
  try {
    r = solveLP({
      core: 'revised',
      n,
      rows: A.map((a, i) => ({ a: Float64Array.from(a), op: OPS[ops[i]], b: b[i] })),
      lo: new Float64Array(n).fill(-Infinity),
      hi: new Float64Array(n).fill(Infinity),
      c: Float64Array.from(c),
      feas,
      budget: new Budget(FAST_WORK)
    });
  } catch (e) {
    if (e instanceof RangeError || e instanceof TypeError) return null;
    throw e;
  }
  if (r.status !== 'optimal' || !r.basis || (!tied && !singleOptimum(r, ops, c))) return null;
  const x = Array.from(r.x);
  const scale = 1 + Math.max(0, ...b.map(Math.abs));
  if (!x.every(Number.isFinite) || residual(A, ops, b, x) > Math.max(feas, 1e-9) * scale) return null;
  return { status: 'optimal', x, f: r.f, basis: hintOf(r, n, A.length) };
}

export function simplex(A, ops, b, c, feas = 1e-7, W = { work: 0 }) {
  if (A.length * c.length >= FAST_SIZE && !Number.isFinite(W.limit ?? Infinity)) {
    const fast = solveFast(A, ops, b, c, feas, A.length * c.length >= TIE_SIZE);
    if (fast) return fast;
  }
  return tableau(A, ops, b, c, feas, W);
}
