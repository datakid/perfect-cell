import { Q } from '../num/rational.js';
import { withBudget } from '../budget.js';
import { solveExact } from './lp/exact.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
const HALF = Q.ratio(1n, 2n);

const dot = (u, v) => u.reduce((s, x, i) => (Q.isZero(x) || Q.isZero(v[i]) ? s : Q.add(s, Q.mul(x, v[i]))), ZERO);

function reduceRows(matrix, n) {
  const R = matrix.map(r => r.slice());
  const pivots = [];
  let row = 0;
  for (let c = 0; c < n && row < R.length; c++) {
    let p = row;
    while (p < R.length && Q.isZero(R[p][c])) p++;
    if (p === R.length) continue;
    [R[row], R[p]] = [R[p], R[row]];
    const lead = R[row][c];
    R[row] = R[row].map(v => Q.div(v, lead));
    for (let i = 0; i < R.length; i++) {
      if (i === row || Q.isZero(R[i][c])) continue;
      const f = R[i][c];
      R[i] = R[i].map((v, k) => Q.sub(v, Q.mul(f, R[row][k])));
    }
    pivots.push(c);
    row++;
  }
  return { R, pivots, rank: row };
}

function nullSpace(rows, n) {
  const { R, pivots } = reduceRows(rows, n);
  const free = Array.from({ length: n }, (_, c) => c).filter(c => !pivots.includes(c));
  return free.map(f => {
    const z = Array(n).fill(ZERO);
    z[f] = ONE;
    pivots.forEach((c, i) => {
      z[c] = Q.neg(R[i][f]);
    });
    return z;
  });
}

function positiveSemidefinite(matrix) {
  const k = matrix.length;
  const S = matrix.map(r => r.slice());
  for (let i = 0; i < k; i++) {
    const p = S[i][i];
    if (Q.sign(p) < 0) return false;
    if (Q.isZero(p)) {
      if (S[i].some((v, j) => j > i && !Q.isZero(v))) return false;
      continue;
    }
    for (let j = i + 1; j < k; j++) {
      if (Q.isZero(S[j][i])) continue;
      const f = Q.div(S[j][i], p);
      for (let c = i; c < k; c++) S[j][c] = Q.sub(S[j][c], Q.mul(f, S[i][c]));
    }
  }
  return true;
}

export function symmetric(H) {
  return H.every((row, i) => row.every((v, j) => j >= i || Q.cmp(v, H[j][i]) === 0));
}

export function reducedHessianPSD(H, equalityRows) {
  const n = H.length;
  if (!symmetric(H)) return false;
  const Z = nullSpace(equalityRows, n);
  if (!Z.length) return true;
  const HZ = Z.map(z => H.map(row => dot(row, z)));
  return positiveSemidefinite(Z.map(zi => HZ.map(hz => dot(zi, hz))));
}

function solveSystem(M, rhs) {
  const n = M[0].length;
  const { R, pivots } = reduceRows(M.map((row, i) => [...row, rhs[i]]), n + 1);
  if (pivots.includes(n)) return null;
  const x = Array(n).fill(ZERO);
  pivots.forEach((c, i) => {
    x[c] = R[i][n];
  });
  return x;
}

function inequalityForm(rows) {
  const eq = [], le = [];
  rows.forEach((r, i) => {
    if (r.op === '=') eq.push({ i, a: r.a, b: r.b, sign: 1 });
    else if (r.op === '<=') le.push({ i, a: r.a, b: r.b, sign: 1 });
    else le.push({ i, a: r.a.map(Q.neg), b: Q.neg(r.b), sign: -1 });
  });
  return { eq, le };
}

function candidate(problem, eq, le, chosen) {
  const n = problem.n;
  const active = [...eq, ...chosen.map(k => le[k])];
  const m = active.length;
  const K = problem.H.map((row, j) => [...row, ...active.map(r => r.a[j])]);
  for (const r of active) K.push([...r.a, ...Array(m).fill(ZERO)]);
  const sol = solveSystem(K, [...problem.c.map(Q.neg), ...active.map(r => r.b)]);
  if (!sol) return null;
  const x = sol.slice(0, n);
  for (const r of le) if (Q.cmp(dot(r.a, x), r.b) > 0) return null;
  const lam = sol.slice(n);
  for (let k = 0; k < chosen.length; k++) if (Q.sign(lam[eq.length + k]) < 0) return null;
  return { x, lam, active };
}

function objective(problem, x) {
  const Hx = problem.H.map(row => dot(row, x));
  return Q.add(Q.mul(HALF, dot(x, Hx)), dot(problem.c, x));
}

function multipliers(problem, found, eq) {
  const y = problem.rows.map(() => ZERO);
  found.active.forEach((r, k) => {
    y[r.i] = r.sign === 1 ? Q.neg(found.lam[k]) : found.lam[k];
  });
  return { y, activeRows: found.active.map(r => r.i).filter(i => !eq.some(e => e.i === i)) };
}

function lpProblem(n, rows, lo, hi, c) {
  return { n, rows, lo, hi, c };
}

function recession(problem, eq, le, budget) {
  const n = problem.n;
  const rows = [
    ...eq.map(r => ({ a: r.a, op: '=', b: ZERO })),
    ...le.map(r => ({ a: r.a, op: '<=', b: ZERO })),
    ...problem.H.map(row => ({ a: row, op: '=', b: ZERO }))
  ];
  const box = Q.from(1), low = Q.from(-1);
  const out = solveExact(lpProblem(n, rows, Array(n).fill(low), Array(n).fill(box), problem.c), budget);
  if (out.status === 'optimal' && Q.sign(out.f) < 0) return out.x;
  return null;
}

function* subsets(count, limit) {
  const pick = [];
  function* go(start, size) {
    if (pick.length === size) {
      yield pick.slice();
      return;
    }
    for (let i = start; i < count; i++) {
      pick.push(i);
      yield* go(i + 1, size);
      pick.pop();
    }
  }
  for (let size = 0; size <= limit; size++) yield* go(0, size);
}

export function solveQP(problem, budget, options = {}) {
  const n = problem.n;
  if (!budget) throw new TypeError('solveQP: a budget is required');
  if (problem.H.length !== n || problem.c.length !== n || problem.H.some(r => r.length !== n) || problem.rows.some(r => r.a.length !== n)) throw new RangeError('solveQP: dimension mismatch');
  return withBudget(budget, () => {
    const { eq, le } = inequalityForm(problem.rows);
    if (!reducedHessianPSD(problem.H, eq.map(r => r.a))) return { status: 'nonconvex' };
    const feas = solveExact(lpProblem(n, problem.rows, Array(n).fill(null), Array(n).fill(null), Array(n).fill(ZERO)), budget);
    if (feas.status === 'infeasible') return { status: 'infeasible', farkas: feas.farkas };
    if (feas.status !== 'optimal') return { status: 'limit' };
    const accept = found => {
      const { y, activeRows } = multipliers(problem, found, eq);
      return { status: 'optimal', x: found.x, f: objective(problem, found.x), y, active: activeRows };
    };
    if (options.guess) {
      const guess = options.guess.map(v => Q.fromDouble(v));
      const tight = le.map((r, k) => k).filter(k => Math.abs(Q.toNumber(dot(le[k].a, guess)) - Q.toNumber(le[k].b)) <= 1e-6 * (1 + Math.abs(Q.toNumber(le[k].b))));
      const found = candidate(problem, eq, le, tight);
      if (found) return accept(found);
    }
    const cap = Math.min(le.length, n);
    for (const chosen of subsets(le.length, cap)) {
      if (!budget.charge(n + le.length)) return { status: 'limit' };
      const found = candidate(problem, eq, le, chosen);
      if (found) return accept(found);
    }
    const ray = recession(problem, eq, le, budget);
    if (ray) return { status: 'unbounded', x: feas.x, ray };
    return { status: 'limit' };
  });
}
