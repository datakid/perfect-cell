import { iv, mid, point } from '../num/interval.js';
import { compileInterval } from '../eval/interval.js';
import { boundMinimum } from './ibb.js';
import { boxOf } from './box-sheet.js';

const MAX_UNKNOWNS = 4;
const MAX_REGIONS = 3000;
const RELATIVE_GAP = 1e-4;

export function gapProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || !M.obj || M.ints.length || M.cons.some(k => k.op === '=')) return null;
  try {
    const box = boxOf(M);
    return box ? { n, lo: box.lo, hi: box.hi, ast: M.obj.ast, sign: M.obj.sign } : null;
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
  if (!first) return null;
  let used = 0;
  const tolerance = RELATIVE_GAP * (1 + Math.abs(first.upper));
  const out = boundMinimum(box, { lowerBound, candidate, spend: units => used++ < MAX_REGIONS && budget.charge(units), tolerance });
  if (!out.best || !Number.isFinite(out.bound)) return null;
  return {
    lower: out.bound,
    upper: out.best.upper,
    x: out.best.x,
    gap: out.gap,
    tolerance,
    settled: out.gap <= tolerance,
    certificate: { kind: 'gap', lower: out.bound, upper: out.best.upper, xUpper: out.best.x, box: { lo: problem.lo, hi: problem.hi } }
  };
}
