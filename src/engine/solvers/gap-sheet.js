import { soloBox } from '../audit/enclosure.js';
import { neg } from '../audit/rational.js';
import { iv, mid, point } from '../num/interval.js';
import { compileInterval } from '../eval/interval.js';
import { boundMinimum } from './ibb.js';
import { boxOf } from './box-sheet.js';
import { bfgs } from './bfgs.js';
import { gradient } from '../eval/reverse.js';

const MAX_UNKNOWNS = 4;
const MAX_REGIONS = 3000;
const RELATIVE_GAP = 1e-4;
const ROUGH_GAP = 1e-2;

export function gapProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || !M.obj || M.ints.length || M.cons.some(k => k.op === '=')) return null;
  try {
    const outer = boxOf(M, true);
    const inner = boxOf(M);
    return outer && inner ? { n, lo: outer.lo, hi: outer.hi, inner, ast: M.obj.ast, sign: M.obj.sign } : null;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function findGap(M, budget) {
  const problem = gapProblem(M);
  if (!problem) return null;
  let goal;
  try {
    goal = compileInterval(problem.ast, M);
  } catch (e) {
    if (e instanceof Error) return null;
    throw e;
  }
  const value = f => (problem.sign > 0 ? f : { lo: -f.hi, hi: -f.lo, d: f.d });
  const lowerBound = b => {
    const f = goal(b);
    return { lower: f.d ? -Infinity : value(f).lo };
  };
  const candidate = b => {
    const x = b.map(mid);
    const f = goal(x.map(point));
    return f.d ? null : { upper: value(f).hi, x };
  };
  const box = problem.lo.map((l, j) => iv(l, problem.hi[j]));
  const first = candidate(box);
  if (!first || !Number.isFinite(first.upper)) return null;
  let used = 0;
  const search = tolerance => {
    used = 0;
    return boundMinimum(box, { lowerBound, candidate, spend: units => used++ < MAX_REGIONS && budget.charge(units), tolerance });
  };
  const rough = search(ROUGH_GAP * (1 + Math.abs(first.upper)));
  const tolerance = RELATIVE_GAP * (1 + Math.abs(rough.best ? rough.best.upper : first.upper));
  const out = search(tolerance);
  if (!out.best || !Number.isFinite(out.bound)) return null;
  return {
    lower: out.bound,
    upper: out.best.upper,
    x: out.best.x,
    inner: problem.inner,
    gap: out.gap,
    regions: used,
    tolerance,
    settled: out.gap <= tolerance,
    certificate: { kind: 'gap', lower: out.bound, upper: out.best.upper, xUpper: out.best.x, box: { lo: problem.lo, hi: problem.hi } }
  };
}

export function refine(M, x, inner) {
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const slope = z => gradient(M, z, M.obj.ast).g.map(v => v * M.obj.sign);
  const better = bfgs(goal, x, 80, 1e9, slope).map((v, j) => Math.min(Math.max(v, inner.lo[j]), inner.hi[j]));
  return goal(better) <= goal(x) ? better : x;
}

const textOf = q => (q.d === 1n ? String(q.n) : q.n + '/' + q.d);

export function soloGap(M, x) {
  const box = soloBox(M);
  const v = Array.from(x ?? []);
  if (!box || v.length !== M.unk.length || !v.every(Number.isFinite)) return null;
  const minimize = M.obj.sign > 0;
  const closed = minimize ? box.lo[box.j] : box.hi[box.j];
  const lowerGoal = minimize ? closed : neg(closed);
  const lo = box.lo.map(q => (q === null ? null : textOf(q)));
  const hi = box.hi.map(q => (q === null ? null : textOf(q)));
  if (minimize) hi[box.j] = v[box.j];
  else lo[box.j] = v[box.j];
  const upper = minimize ? v[box.j] : -v[box.j];
  const lower = Number(lowerGoal.n) / Number(lowerGoal.d);
  const gap = upper - lower;
  const tolerance = RELATIVE_GAP * (1 + Math.abs(upper));
  return {
    lower,
    upper,
    x: v,
    inner: null,
    gap,
    regions: 1,
    tolerance,
    settled: gap <= tolerance,
    certificate: { kind: 'gap', lower: textOf(lowerGoal), upper, xUpper: v, box: { lo, hi } }
  };
}
