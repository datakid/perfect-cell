import { nextUp, mid } from '../num/interval.js';

export function splitBox(box) {
  let k = -1, width = -1, cut;
  for (let i = 0; i < box.length; i++) {
    const { lo, hi } = box[i];
    const m = mid(box[i]);
    if (m > lo && m < hi && hi - lo > width) {
      k = i;
      width = hi - lo;
      cut = m;
    }
  }
  if (k < 0) return null;
  const part = (lo, hi) => box.map((b, i) => (i === k ? { lo, hi, d: b.d } : b));
  return [part(box[k].lo, cut), part(cut, box[k].hi)];
}

export function boundMinimum(box, { lowerBound, candidate, spend, tolerance = 0 }) {
  const valid = box.length && box.every(b => Number.isFinite(b.lo) && Number.isFinite(b.hi) && b.lo <= b.hi);
  if (!valid || !Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Invalid search domain');
  let best = null, retired = Infinity;
  const stack = [{ box, lower: -Infinity }], unresolved = [];
  const upper = () => (best ? best.upper : Infinity);
  const gap = lower => (best ? nextUp(upper() - lower) : Infinity);
  while (stack.length && spend(1)) {
    const entry = stack.pop();
    const report = lowerBound(entry.box);
    if (report && report.excluded) continue;
    const lower = report && typeof report.lower === 'number' && !Number.isNaN(report.lower) ? Math.max(entry.lower, report.lower) : entry.lower;
    const probe = candidate(entry.box);
    if (probe && Number.isFinite(probe.upper) && probe.upper < upper()) best = probe;
    if (best && (lower >= upper() || gap(lower) <= tolerance)) {
      retired = Math.min(retired, lower);
      continue;
    }
    const pair = splitBox(entry.box);
    if (!pair) unresolved.push({ box: entry.box, lower });
    else for (let i = pair.length - 1; i >= 0; i--) stack.push({ box: pair[i], lower });
  }
  unresolved.push(...stack);
  const bound = unresolved.reduce((a, r) => Math.min(a, r.lower), Math.min(retired, upper()));
  return { best, bound, gap: gap(bound), unresolved };
}
