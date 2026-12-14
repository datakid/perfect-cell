import { nextUp, mid, point } from '../num/interval.js';
import { compileInterval } from '../eval/interval.js';

export function splitBox(box, at = 0.5) {
  let k = -1, width = -1, cut;
  for (let i = 0; i < box.length; i++) {
    const { lo, hi } = box[i];
    const m = at === 0.5 ? mid(box[i]) : lo + at * (hi - lo);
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

function push(heap, entry) {
  heap.push(entry);
  let i = heap.length - 1;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (before(heap[parent], heap[i])) break;
    [heap[parent], heap[i]] = [heap[i], heap[parent]];
    i = parent;
  }
}

function before(a, b) {
  return a.lower < b.lower || (a.lower === b.lower && a.seq < b.seq);
}

function pop(heap) {
  const top = heap[0];
  const last = heap.pop();
  if (heap.length) {
    heap[0] = last;
    let i = 0;
    for (;;) {
      const l = 2 * i + 1, r = l + 1;
      let m = i;
      if (l < heap.length && before(heap[l], heap[m])) m = l;
      if (r < heap.length && before(heap[r], heap[m])) m = r;
      if (m === i) break;
      [heap[m], heap[i]] = [heap[i], heap[m]];
      i = m;
    }
  }
  return top;
}

export function boundMinimum(box, { lowerBound, candidate, spend, tolerance = 0, maxDoubtDepth = 14 }) {
  const valid = box.length && box.every(b => Number.isFinite(b.lo) && Number.isFinite(b.hi) && b.lo <= b.hi);
  if (!valid || !Number.isFinite(tolerance) || tolerance < 0) throw new RangeError('Invalid search domain');
  let best = null, seq = 0;
  const heap = [], unresolved = [];
  const upper = () => (best ? best.upper : Infinity);
  const gap = lower => (best ? nextUp(upper() - lower) : Infinity);
  const admit = (region, inherited, depth) => {
    if (!spend(1)) {
      unresolved.push({ box: region, lower: inherited, depth });
      return;
    }
    const report = lowerBound(region);
    if (report && report.excluded) return;
    const lower = report && typeof report.lower === 'number' && !Number.isNaN(report.lower) ? Math.max(inherited, report.lower) : inherited;
    const probe = candidate(region);
    if (probe && Number.isFinite(probe.upper) && probe.upper < upper()) best = probe;
    push(heap, { box: region, lower, seq: seq++, depth });
  };
  admit(box, -Infinity, 0);
  let settled = Infinity;
  while (heap.length) {
    const entry = pop(heap);
    if (best && gap(entry.lower) <= tolerance) {
      settled = entry.lower;
      break;
    }
    const pair = entry.lower === -Infinity && entry.depth >= maxDoubtDepth ? null : splitBox(entry.box);
    if (!pair) unresolved.push(entry);
    else for (const part of pair) admit(part, entry.lower, entry.depth + 1);
  }
  const bound = unresolved.reduce((a, r) => Math.min(a, r.lower), Math.min(settled, upper()));
  return { best, bound, gap: gap(bound), unresolved };
}

export function minimizeGlobal(model, box, { spend, tolerance = 1e-6, maxDoubtDepth }) {
  if (!model.obj) throw new RangeError('minimizeGlobal needs a goal');
  const sign = model.obj.sign;
  const goal = compileInterval(model.obj.node, model);
  const rules = model.cons.map(con => ({ op: con.op, g: compileInterval({ t: 'sub', a: con.l, b: con.r, s: con.s, line: con.line }, model) }));
  if (rules.some(r => r.op === '=')) throw new RangeError('minimizeGlobal does not take equations');
  const value = f => (sign === 1 ? { lo: f.lo, hi: f.hi } : { lo: -f.hi, hi: -f.lo });
  const violated = (op, g) => (op === '<' ? g.lo > 0 : g.hi < 0);
  const holds = (op, g) => (op === '<' ? g.hi <= 0 : g.lo >= 0);
  const lowerBound = b => {
    const enclosures = rules.map(r => ({ op: r.op, g: r.g(b) }));
    if (enclosures.some(e => !e.g.d && violated(e.op, e.g))) return { excluded: true };
    const f = goal(b);
    return { lower: f.d ? -Infinity : value(f).lo };
  };
  const candidate = b => {
    const x = b.map(mid);
    const p = x.map(point);
    if (!rules.every(r => holds(r.op, r.g(p)))) return null;
    const f = goal(p);
    return { upper: value(f).hi, x };
  };
  const out = boundMinimum(box, { lowerBound, candidate, spend, tolerance, maxDoubtDepth });
  const certificate = out.best ? { lower: out.bound, upper: out.best.upper, xUpper: out.best.x, box: { lo: box.map(b => b.lo), hi: box.map(b => b.hi) } } : null;
  return { ...out, certificate };
}
