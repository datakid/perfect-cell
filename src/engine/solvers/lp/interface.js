import { simplex } from './tableau.js';
import { solveRevised } from './revised.js';
import { presolve, postsolve } from './presolve.js';

const OPS = { '<=': '<', '>=': '>', '=': '=' };
const DEFAULT_FEAS = 1e-7;

const outcome = (status, x = null, f = null) => ({ status, x, f, basis: null, y: null, d: null, ray: null, farkas: null });

function isNumberArray(v, n) {
  return Array.isArray(v) || ArrayBuffer.isView(v) ? v.length === n && Array.prototype.every.call(v, x => typeof x === 'number' && !Number.isNaN(x)) : false;
}

function validate(p) {
  if (!p || !Number.isInteger(p.n) || p.n < 0) throw new TypeError('solveLP: n must be a whole number from 0 up');
  if (!Array.isArray(p.rows)) throw new TypeError('solveLP: rows must be an array');
  for (const [i, r] of p.rows.entries()) {
    if (!r || !(r.op in OPS)) throw new TypeError('solveLP: row ' + i + ' has no valid operator');
    if (!isNumberArray(r.a, p.n) || !r.a.every(Number.isFinite)) throw new TypeError('solveLP: row ' + i + ' needs ' + p.n + ' finite coefficients');
    if (typeof r.b !== 'number' || !Number.isFinite(r.b)) throw new TypeError('solveLP: row ' + i + ' needs a finite right-hand side');
  }
  if (!isNumberArray(p.lo, p.n) || !isNumberArray(p.hi, p.n)) throw new TypeError('solveLP: lo and hi need one number per variable');
  if (!isNumberArray(p.c, p.n) || !p.c.every(Number.isFinite)) throw new TypeError('solveLP: c needs one finite number per variable');
}

function constantRows(rows, feas) {
  const tol = feas * (1 + Math.max(0, ...rows.map(r => Math.abs(r.b))));
  const holds = r => (r.op === '<=' ? 0 <= r.b + tol : r.op === '>=' ? 0 >= r.b - tol : Math.abs(r.b) <= tol);
  return rows.every(holds) ? { ...outcome('optimal', new Float64Array(0), 0), y: new Float64Array(rows.length), d: new Float64Array(0) } : outcome('infeasible');
}

function withBounds(p) {
  const rows = p.rows.map(r => ({ a: r.a, op: OPS[r.op], b: r.b }));
  const unit = j => Array.from({ length: p.n }, (_, i) => (i === j ? 1 : 0));
  for (let j = 0; j < p.n; j++) {
    if (p.lo[j] > -Infinity) rows.push({ a: unit(j), op: '>', b: p.lo[j] });
    if (p.hi[j] < Infinity) rows.push({ a: unit(j), op: '<', b: p.hi[j] });
  }
  return rows;
}

function mapped(problem, solve) {
  const pre = presolve(problem);
  if (pre.status === 'infeasible') return outcome('infeasible');
  const r = solve(pre.reduced);
  if (r.status === 'unbounded' && !r.x) return outcome('unbounded');
  if (r.status === 'optimal' || r.status === 'unbounded') {
    const { x, f, y, d } = postsolve(pre, { x: r.x, y: r.y });
    const ray = r.ray ? Float64Array.from({ length: problem.n }, (_, j) => (pre.keptCols.includes(j) ? r.ray[pre.keptCols.indexOf(j)] : 0)) : null;
    return r.status === 'optimal' ? { ...outcome('optimal', x, f), y, d } : { ...outcome('unbounded', x), ray };
  }
  return outcome(r.status);
}

export function solveLP(problem) {
  validate(problem);
  if (problem.presolve && problem.n > 0) return mapped(problem, reduced => solveLP({ ...problem, ...reduced, presolve: false }));
  const { n, lo, hi, c, budget = null } = problem;
  const feas = problem.feas ?? DEFAULT_FEAS;
  if (budget && budget.exhausted) return outcome('limit');
  for (let j = 0; j < n; j++) if (lo[j] > hi[j] || lo[j] === Infinity || hi[j] === -Infinity) return outcome('infeasible');
  if (n === 0) return constantRows(problem.rows, feas);
  if (problem.core === 'revised') {
    const r = solveRevised({ n, rows: problem.rows, lo, hi, c, feas, budget });
    return { status: r.status, x: r.x, f: r.f, basis: r.basis, y: r.y, d: r.d, ray: r.ray, farkas: r.farkas };
  }
  const rows = withBounds(problem);
  const work = { work: 0 };
  const r = simplex(rows.map(k => k.a), rows.map(k => k.op), rows.map(k => k.b), Array.from(c), feas, work);
  if (budget) budget.charge(work.work);
  if (!r) return outcome('limit');
  if (r.status === 'optimal') return outcome('optimal', Float64Array.from(r.x), r.f);
  return outcome(r.status);
}
