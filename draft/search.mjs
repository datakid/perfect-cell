import { nextUp } from './interval.mjs';

function split(box) {
  let k = -1, width = -1, mid;
  for (let i = 0; i < box.length; i++) {
    const [lo, hi] = box[i];
    const m = lo / 2 + hi / 2;
    if (m > lo && m < hi && hi - lo > width) { k = i; width = hi - lo; mid = m; }
  }
  if (k < 0) return null;
  return [box.map((b, i) => i === k ? [b[0], mid] : b), box.map((b, i) => i === k ? [mid, b[1]] : b)];
}

export function boundMinimum(box, { lowerBound, candidate, spend, tolerance = 0 }) {
  const valid = box.length && box.every(b => Number.isFinite(b[0]) && Number.isFinite(b[1]) && b[0] <= b[1]);
  if (!valid || !Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Invalid search domain');
  let best = null, retired = Infinity;
  const stack = [{ box, lower: -Infinity }], unresolved = [];
  const upper = () => best?.upper ?? Infinity;
  const gap = lower => best ? nextUp(upper() - lower) : Infinity;
  while (stack.length && spend(1)) {
    const entry = stack.pop();
    const report = lowerBound(entry.box);
    if (report?.excluded) continue;
    const lower = typeof report?.lower === 'number' && !Number.isNaN(report.lower) ? Math.max(entry.lower, report.lower) : entry.lower;
    const probe = candidate(entry.box);
    if (probe && Number.isFinite(probe.upper) && probe.upper < upper()) best = probe;
    if (best && (lower >= upper() || gap(lower) <= tolerance)) {
      retired = Math.min(retired, lower);
      continue;
    }
    const pair = split(entry.box);
    if (!pair) unresolved.push({ ...entry, lower });
    else for (let i = pair.length - 1; i >= 0; i--) stack.push({ box: pair[i], lower });
  }
  unresolved.push(...stack);
  const bound = unresolved.reduce((a, r) => Math.min(a, r.lower), Math.min(retired, upper()));
  return { best, bound, gap: gap(bound), unresolved };
}

export function irreducibleConflict(lines, classify, spend) {
  let kept = [...new Set(lines)];
  const call = set => spend(1) ? classify(set) : null;
  if (call(kept) !== 'infeasible') return null;
  for (const line of kept.slice()) {
    const trial = kept.filter(n => n !== line);
    const outcome = call(trial);
    if (outcome === 'infeasible') kept = trial;
    else if (outcome !== 'feasible') return null;
  }
  if (call(kept) !== 'infeasible') return null;
  for (const line of kept) if (call(kept.filter(n => n !== line)) !== 'feasible') return null;
  return kept;
}
