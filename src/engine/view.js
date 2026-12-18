import { unitView } from './model/unit-check.js';
import { children } from './parse/ast.js';
const GOOD = ['solved', 'optimal', 'calc'];
const PLOTTED = ['solved', 'optimal', 'infeasible'];
const STEPS = 96;
const TIGHT = 1e-6;
const WAS = 1e-9;

function constraintView(M, E, c, strictly) {
  const l = c.l(E);
  const r = c.r(E);
  const ok = M.holds(c, E, strictly);
  return { l, r, op: c.op, ok, tight: Boolean(ok && c.op !== '=' && Math.abs(l - r) * c.s < TIGHT && M.unk.length) };
}

function unknownView(M, R, row, good) {
  const v = R.E[row.slot];
  if (R.status === 'free' || (!M.uset.has(row.slot) && !good)) return { k: 'unk', shown: 'unknown' };
  const view = { k: 'unk', value: v, shown: good ? 'arrow' : 'approx' };
  if (row.was != null && Math.abs(row.was - v) > WAS * (1 + Math.abs(v))) view.was = row.was;
  return view;
}

function dateCount(M, n, seen) {
  switch (n.t) {
    case 'num':
      return n.date ? 1 : 0;
    case 'neg':
      return -dateCount(M, n.a, seen);
    case 'pct':
      return dateCount(M, n.a, seen);
    case 'add':
      return dateCount(M, n.a, seen) + dateCount(M, n.b, seen);
    case 'sub':
      return dateCount(M, n.a, seen) - dateCount(M, n.b, seen);
    case 'var':
    case 'ref': {
      const d = seen.has(n.slot) ? null : M.defs.find(k => k.slot === n.slot);
      if (!d) return 0;
      seen.add(n.slot);
      const c = dateCount(M, d.ast, seen);
      seen.delete(n.slot);
      return c;
    }
    default:
      return children(n).some(k => dateCount(M, k, seen) !== 0) ? NaN : 0;
  }
}

function lineView(M, R, row, i, good) {
  const listed = row.k === 'none' ? M.lists.find(l => l.line === i) : null;
  if (listed) return { k: 'list', name: listed.name, items: listed.items };
  const tabled = row.k === 'none' ? M.tables.find(l => l.line === i) : null;
  if (tabled) return { k: 'table', names: tabled.names, rows: tabled.rows };
  const E = R.E;
  switch (row.k) {
    case 'def': {
      const d = M.defs.find(k => k.slot === row.slot);
      return d && Number.isFinite(E[row.slot]) && dateCount(M, d.ast, new Set([row.slot])) === 1 ? { k: 'def', value: E[row.slot], date: true } : { k: 'def', value: E[row.slot] };
    }
    case 'val':
      return { k: 'val', value: row.f(E) };
    case 'decl':
      return { k: 'decl', tag: row.tag };
    case 'obj':
      return M.obj && M.obj.line === i ? { k: 'obj', value: R.f, dir: M.obj.sign < 0 ? 1 : -1 } : { k: 'obj', superseded: true };
    case 'unk':
      return unknownView(M, R, row, good);
    case 'con':
      return { k: 'con', cons: row.cons.map(c => constraintView(M, E, c, R.attained !== false)) };
    default:
      return { k: row.k };
  }
}

export function unitFor(M, slot, value) {
  if (!M.units) return null;
  const v = unitView(M.units.dims.get(slot), M.units.lit.get(slot));
  return v ? { unit: v.unit, shown: value / v.factor } : null;
}

export function lineViews(M, R) {
  const good = GOOD.includes(R.status);
  const marks = new Map();
  if (R.conflict) {
    for (const line of R.conflict.involved) marks.set(line, 'involved');
    for (const line of R.conflict.lines) marks.set(line, 'conflict');
  }
  return M.out.map((row, i) => {
    const base = lineView(M, R, row, i, good);
    const u = base.k === 'def' ? unitFor(M, row.slot, base.value) : base.k === 'val' && M.units && M.units.val.has(i) ? unitFor(M, M.units.val.get(i), base.value) : null;
    const view = u ? { ...base, unit: u.unit, shown: u.shown } : base;
    const warning = M.diagnostics.find(d => d.line === i && d.severity === 'warning');
    const marked = warning ? { ...view, diag: warning } : view;
    return marks.has(i) ? { ...marked, mark: marks.get(i) } : marked;
  });
}

export function plotData(M, R, plotVar) {
  const n = M.vis ?? M.unk.length;
  if (!n || !PLOTTED.includes(R.status)) return null;
  const vi = Math.min(plotVar, n - 1);
  const x0 = R.x[vi];
  const xs = [x0, ...R.alts.map(a => a.x[vi])];
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  const pad = Math.max((hi - lo) * 0.6, Math.abs(x0) * 0.9, 1);
  const a = lo - pad;
  const b = hi + pad;
  const equalities = M.cons.filter(c => c.op === '=');
  const measure = E => {
    if (M.obj) return M.obj.f(E);
    if (equalities.length === 1) return equalities[0].l(E) - equalities[0].r(E);
    return Math.hypot(...M.cons.map(c => {
      const d = (c.l(E) - c.r(E)) * c.s;
      return c.op === '=' ? d : Math.max(0, c.op === '<' ? d : -d);
    }));
  };
  const points = [];
  for (let i = 0; i <= STEPS; i++) {
    const z = R.x.slice();
    z[vi] = a + ((b - a) * i) / STEPS;
    const E = M.run(z);
    points.push({ x: z[vi], y: measure(E), ok: !M.obj || M.cons.every(c => M.holds(c, E)) });
  }
  if (points.filter(p => Number.isFinite(p.y)).length < 2) return null;
  const what = M.obj ? M.obj.label : equalities.length === 1 ? 'left − right' : 'total miss';
  const name = M.names[M.unk[vi]];
  return {
    var: vi,
    name,
    what,
    label: what + ' as ' + name + ' moves',
    points,
    x0,
    y0: measure(R.E),
    alts: R.alts.map(q => ({ x: q.x[vi], y: measure(M.run(q.x)) })),
    domain: [a, b]
  };
}
