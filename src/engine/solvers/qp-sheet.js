import { Q } from '../num/rational.js';
import { exactValue } from '../eval/affine.js';
import { solveQP, reducedHessianPSD } from './qp.js';
import { certificateOf } from './lp/exact.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
const HALF = Q.ratio(1n, 2n);
const OPERATOR = { '<': '<=', '>': '>=', '=': '=' };
const MAX_UNKNOWNS = 12;
const GOAL_CLASSES = ['constant', 'affine', 'quadratic'];
const ROW_CLASSES = ['constant', 'affine'];

function evaluator(M) {
  const defs = new Map(M.defs.map(d => [d.slot, d]));
  return (ast, x) => {
    const ctx = {
      defs,
      value: () => {
        throw new RangeError('inexact');
      },
      exact: { forms: new Map(), values: new Map(M.unk.map((slot, j) => [slot, x[j]])), inexact: false }
    };
    return exactValue(ast, ctx);
  };
}

export function quadraticProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || M.ints.length || !M.obj) return null;
  if (!GOAL_CLASSES.includes(M.classes.obj) || !M.classes.cons.every(c => ROW_CLASSES.includes(c))) return null;
  try {
    const value = evaluator(M);
    const sgn = M.obj.sign > 0 ? ONE : Q.neg(ONE);
    const at = x => Q.mul(value(M.obj.ast, x), sgn);
    const point = (j, v, k = -1, w = ZERO) => Array.from({ length: n }, (_, i) => (i === j ? v : i === k ? w : ZERO));
    const c0 = at(point(-1, ZERO));
    const up = Array.from({ length: n }, (_, j) => at(point(j, ONE)));
    const down = Array.from({ length: n }, (_, j) => at(point(j, Q.neg(ONE))));
    const c = up.map((v, j) => Q.mul(Q.sub(v, down[j]), HALF));
    const H = Array.from({ length: n }, () => Array(n).fill(ZERO));
    for (let i = 0; i < n; i++) {
      H[i][i] = Q.sub(Q.add(up[i], down[i]), Q.mul(c0, Q.from(2)));
      for (let j = 0; j < i; j++) H[i][j] = H[j][i] = Q.add(Q.sub(Q.sub(at(point(i, ONE, j, ONE)), up[i]), up[j]), c0);
    }
    const dense = f => Array.from({ length: n }, (_, j) => f.coef.get(j) ?? ZERO);
    const rows = M.cons.map(k => {
      const L = M.affineExact(k.la);
      const R = M.affineExact(k.ra);
      const right = dense(R);
      return { a: dense(L).map((v, j) => Q.sub(v, right[j])), op: OPERATOR[k.op], b: Q.sub(R.c0, L.c0) };
    });
    if (M.inexactInput()) return null;
    return { n, H, c, rows };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function solveQuadratic(M, budget) {
  const problem = quadraticProblem(M);
  if (!problem) return null;
  const out = solveQP(problem, budget);
  const text = list => list.map(Q.toString);
  if (out.status === 'optimal') {
    const convex = reducedHessianPSD(problem.H, []);
    return {
      status: 'optimal',
      x: out.x.map(Q.toNumber),
      exact: out.x,
      convex,
      certificate: convex ? { kind: 'qp-kkt', x: text(out.x), lam: text(out.y), active: out.active, H: problem.H.map(text), psd: 'exact' } : null
    };
  }
  if (out.status === 'infeasible') return { status: 'infeasible', certificate: certificateOf(problem, out) };
  if (out.status === 'unbounded') return { status: 'unbounded', x: out.x.map(Q.toNumber), certificate: null };
  return { status: out.status, certificate: null };
}
