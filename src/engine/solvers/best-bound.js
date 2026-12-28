import { simplex } from './lp/tableau.js';
import { findCuts, floatCut } from './lp/cuts.js';
import { branchFrom, weightOf } from './lp/warm.js';

const NODES = 5000;
const WORK = 4e8;
const ROUNDS = 10;
const STALL = 1e-7;
const HELD = 4e6;

const before = (p, q) => p.bound < q.bound || (p.bound === q.bound && (p.ex.length > q.ex.length || (p.ex.length === q.ex.length && p.id < q.id)));

function queue() {
  const list = [];
  return {
    get least() { return list.length ? list[0].bound : Infinity; },
    push(item) {
      let i = list.push(item) - 1;
      while (i > 0) {
        const up = (i - 1) >> 1;
        if (!before(item, list[up])) break;
        list[i] = list[up];
        i = up;
      }
      list[i] = item;
    },
    pop() {
      const top = list[0];
      const last = list.pop();
      if (!list.length || last === undefined) return top;
      let i = 0;
      for (;;) {
        let k = 2 * i + 1;
        if (k >= list.length) break;
        if (k + 1 < list.length && before(list[k + 1], list[k])) k++;
        if (!before(list[k], last)) break;
        list[i] = list[k];
        i = k;
      }
      list[i] = last;
      return top;
    }
  };
}

export function withCuts(L, rows, R, tol, cap = Infinity) {
  const form = { A: L.A.slice(), ops: L.ops.slice(), b: L.b.slice(), c: L.c };
  const cuts = [];
  if (!rows) return { form, cuts };
  const all = rows.slice();
  let last = -Infinity;
  let still = 0;
  for (let round = 0; round < ROUNDS && R.work < cap && !R.stopped; round++) {
    const r = simplex(form.A, form.ops, form.b, form.c, tol.feas, R);
    if (!r || r.status !== 'optimal') break;
    still = r.f - last > STALL * (1 + Math.abs(r.f)) ? 0 : still + 1;
    if (still > 2) break;
    last = r.f;
    const fresh = findCuts(all, r.basis, r.x, tol.whole);
    if (!fresh.length) break;
    for (const cut of fresh) {
      const f = floatCut(cut);
      form.A.push(f.a);
      form.ops.push('<');
      form.b.push(f.b);
      all.push(cut);
      cuts.push(cut);
    }
  }
  return { form, cuts };
}

export function bestBound(L, ints, R, tol, step = 0, start = null, rows = null) {
  const n = L.c.length;
  const cap = R.work + WORK;
  const { form, cuts } = withCuts(L, rows, R, tol, cap);
  const margin = step ? step * 0.999 : 1e-9;
  const open = queue();
  let best = start && start.status === 'optimal' ? start : null;
  let next = { ex: [], bound: -Infinity, id: 0 };
  let id = 1;
  let count = 0;
  let frac = false;
  let floor = null;
  let held = 0;
  const relax = node => {
    const last = node.ex[node.ex.length - 1];
    const near = node.from && branchFrom(node.from, last[0].indexOf(1), last[1], last[2], form, R);
    if (near || R.stopped) return near;
    return simplex(form.A.concat(node.ex.map(e => e[0])), form.ops.concat(node.ex.map(e => e[1])), form.b.concat(node.ex.map(e => e[2])), form.c, tol.feas, R, true);
  };
  const useful = f => !best || f < best.f - margin;
  for (;;) {
    const node = next || open.pop();
    next = null;
    if (!node) break;
    held -= node.held || 0;
    if (!useful(node.bound)) continue;
    const spent = count >= NODES || R.work > cap || R.stopped;
    const r = spent ? null : relax(node);
    if (!r) {
      floor = Math.min(node.bound, open.least);
      break;
    }
    count++;
    if (r.status === 'unbounded') return start;
    if (r.status !== 'optimal') continue;
    frac = true;
    if (!useful(r.f)) continue;
    let at = -1;
    let far = tol.whole;
    for (const j of ints) {
      const d = Math.abs(r.x[j] - Math.round(r.x[j]));
      if (d > far) {
        far = d;
        at = j;
      }
    }
    if (at < 0) {
      const x = r.x.slice();
      for (const j of ints) x[j] = Math.round(x[j]);
      const { state, ...rest } = r;
      best = { ...rest, x };
      continue;
    }
    const low = Math.floor(r.x[at]);
    const unit = Array(n).fill(0);
    unit[at] = 1;
    const down = { ex: node.ex.concat([[unit, '<', low]]), bound: r.f, id: id++ };
    const up = { ex: node.ex.concat([[unit, '>', low + 1]]), bound: r.f, id: id++ };
    const nearDown = r.x[at] - low < 0.5;
    next = nearDown ? down : up;
    const later = nearDown ? up : down;
    next.from = r.state;
    const size = weightOf(r.state);
    if (held + size <= HELD) {
      later.from = r.state;
      later.held = size;
      held += size;
    }
    open.push(later);
  }
  R.nodes += count;
  R.cuts = cuts.length;
  if (best) return { ...best, cut: floor !== null, bound: floor };
  return floor !== null ? null : { status: 'infeasible', frac };
}
