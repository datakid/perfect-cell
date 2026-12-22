import { iv, mid, point, ivAdd, ivSub, ivMul } from '../num/interval.js';
import { compileInterval, compileIntervalSystem } from '../eval/interval.js';
import { boundMinimum } from './ibb.js';
import { boundsOf } from './box-sheet.js';
import { bfgs } from './bfgs.js';
import { gradient } from '../eval/reverse.js';

const MAX_UNKNOWNS = 4;
const MAX_REGIONS = 4000;
const ROUGH_GAP = 1e-2;
const ROUNDING = 1e-12;

const difference = k => ({ t: 'sub', a: k.la, b: k.ra });
const violated = (op, g) => !g.d && (op === '<' ? g.lo > 0 : g.hi < 0);
const holds = (op, g) => !g.d && (op === '<' ? g.hi <= 0 : g.lo >= 0);

export function gapProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || !M.obj || M.ints.length) return null;
  try {
    const outer = boundsOf(M, true);
    const inner = boundsOf(M);
    if (!outer || !inner || outer.rest.some(k => k.op === '=')) return null;
    return { n, lo: outer.lo, hi: outer.hi, inner, rest: outer.rest, ast: M.obj.ast, sign: M.obj.sign };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function corners(box) {
  const point0 = box.map(mid);
  const lows = box.map(I => (Number.isFinite(I.lo) ? I.lo : mid(I)));
  const highs = box.map(I => (Number.isFinite(I.hi) ? I.hi : mid(I)));
  if (box.length > 2) return [point0, lows, highs];
  const out = [point0];
  for (let mask = 0; mask < 1 << box.length; mask++) out.push(box.map((_, j) => (mask >> j & 1 ? highs[j] : lows[j])));
  return out;
}

export function findGap(M, budget, hint = null) {
  const problem = gapProblem(M);
  if (!problem) return null;
  let tools;
  try {
    const nodes = [problem.ast, ...problem.rest.map(difference)];
    tools = { natural: nodes.map(node => compileInterval(node, M)), system: compileIntervalSystem(nodes, M) };
  } catch (e) {
    if (e instanceof Error) return null;
    throw e;
  }
  const { natural, system } = tools;
  const rest = problem.rest;
  const value = f => (problem.sign > 0 ? f : { lo: -f.hi, hi: -f.lo, d: f.d });
  const lowerBound = b => {
    if (rest.some((k, i) => violated(k.op, natural[i + 1](b)))) return { excluded: true };
    const f = natural[0](b);
    let lower = f.d ? -Infinity : value(f).lo;
    if (b.every(I => Number.isFinite(I.lo) && Number.isFinite(I.hi))) {
      const c = b.map(mid);
      const centre = system.values(c.map(point));
      const wide = system.evaluate(b);
      if (centre && wide) {
        let w = centre[0];
        b.forEach((I, j) => {
          w = ivAdd(w, ivMul(wide.jacobian[0][j], ivSub(I, point(c[j]))));
        });
        if (!w.d) lower = Math.max(lower, value(w).lo);
      }
    }
    return { lower };
  };
  const feasible = x => {
    const v = system.values(x.map(point));
    return v && !v[0].d && rest.every((k, i) => holds(k.op, v[i + 1])) ? value(v[0]) : null;
  };
  let top = Infinity;
  const beaten = x => problem.sign * M.obj.f(M.run(x)) > top + ROUNDING * (1 + Math.abs(top));
  const candidate = b => {
    let best = null;
    for (const raw of corners(b)) {
      const x = raw.map((v, j) => Math.min(Math.max(v, problem.inner.lo[j]), problem.inner.hi[j]));
      if (beaten(x)) continue;
      const v = feasible(x);
      if (v && Number.isFinite(v.hi) && (!best || v.hi < best.upper)) best = { upper: v.hi, x };
      if (best && best.upper < top) top = best.upper;
    }
    return best;
  };
  const box = problem.lo.map((l, j) => iv(l, problem.hi[j]));
  const tolerance = scale => (M.tol.audit) * (1 + Math.abs(scale));
  let out;
  if (box.every(I => Number.isFinite(I.lo) && Number.isFinite(I.hi))) {
    const first = candidate(box);
    if (!first) return null;
    const search = gapLimit => {
      let used = 0;
      top = Infinity;
      return boundMinimum(box, { lowerBound, candidate, spend: units => used++ < MAX_REGIONS && budget.charge(units), tolerance: gapLimit });
    };
    const known = hint && feasible(Array.from(hint, (v, j) => Math.min(Math.max(v, problem.inner.lo[j]), problem.inner.hi[j])));
    if (known && Number.isFinite(known.hi)) {
      out = search(tolerance(known.hi));
      if (out.best && out.gap > tolerance(out.best.upper) && tolerance(out.best.upper) < tolerance(known.hi)) out = search(tolerance(out.best.upper));
    } else {
      const rough = search(ROUGH_GAP * (1 + Math.abs(first.upper)));
      out = search(tolerance(rough.best ? rough.best.upper : first.upper));
    }
  } else {
    const report = lowerBound(box);
    const best = report.excluded ? null : candidate(box);
    out = best && { best, bound: report.lower, gap: best.upper - report.lower };
    if (!out || out.gap > tolerance(best.upper)) return null;
  }
  if (!out || !out.best || !Number.isFinite(out.bound)) return null;
  const limit = tolerance(out.best.upper);
  const lower = out.bound - ROUNDING * (1 + Math.abs(out.bound));
  return {
    lower,
    upper: out.best.upper,
    x: out.best.x,
    inner: problem.inner,
    feasible: x => feasible(x) !== null,
    gap: out.best.upper - lower,
    tolerance: limit,
    settled: out.best.upper - lower <= limit,
    certificate: { kind: 'gap', lower, upper: out.best.upper, xUpper: out.best.x, box: { lo: problem.lo, hi: problem.hi } }
  };
}

export function refine(M, found, x) {
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const slope = z => gradient(M, z, M.obj.ast).g.map(v => v * M.obj.sign);
  const { lo, hi } = found.inner;
  const better = bfgs(goal, x, 80, 1e9, slope).map((v, j) => Math.min(Math.max(v, lo[j]), hi[j]));
  return found.feasible(better) && goal(better) <= goal(x) ? better : x;
}
