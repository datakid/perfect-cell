import { Q } from '../num/rational.js';
import { solveExact, exactProblem, exactQuadratic } from '../solvers/lp/exact.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
export const MAX_SOLVES = 60;
const MAX_PLACES = 12;
const NICE_SLACK = Q.ratio(1n, 10n);

function counter(options) {
  return { solves: 0, limit: options.maxSolves ?? MAX_SOLVES, budget: options.budget };
}

function ownersOf(problem, owners) {
  const pick = (list, size) => Array.from({ length: size }, (_, k) => list?.[k] ?? null);
  return { rows: pick(owners.rows, problem.rows.length), lo: pick(owners.lo, problem.n), hi: pick(owners.hi, problem.n) };
}

function subset(problem, owners, kept) {
  const keep = line => line === null || kept.has(line);
  return {
    n: problem.n,
    rows: problem.rows.filter((_, i) => keep(owners.rows[i])),
    lo: problem.lo.map((v, j) => (keep(owners.lo[j]) ? v : null)),
    hi: problem.hi.map((v, j) => (keep(owners.hi[j]) ? v : null)),
    c: problem.c.map(() => ZERO)
  };
}

function judge(ctx, problem) {
  if (ctx.solves >= ctx.limit) return { status: 'limit' };
  ctx.solves++;
  return solveExact(problem, ctx.budget);
}

function verdict(ctx, problem, owners, kept) {
  const r = judge(ctx, subset(problem, owners, kept));
  return r.status === 'infeasible' ? 'infeasible' : r.status === 'optimal' ? 'feasible' : 'unknown';
}

function support(problem, owners, result) {
  const lines = new Set();
  if (result.crossed !== undefined) lines.add(owners.lo[result.crossed]).add(owners.hi[result.crossed]);
  else {
    result.farkas.forEach((y, i) => {
      if (!Q.isZero(y)) lines.add(owners.rows[i]);
    });
    for (let j = 0; j < problem.n; j++) {
      let g = ZERO;
      result.farkas.forEach((y, i) => {
        if (!Q.isZero(y) && !Q.isZero(problem.rows[i].a[j])) g = Q.add(g, Q.mul(y, problem.rows[i].a[j]));
      });
      lines.add(Q.sign(g) > 0 ? owners.hi[j] : Q.sign(g) < 0 ? owners.lo[j] : null);
    }
  }
  lines.delete(null);
  return lines;
}

function allLines(owners) {
  const lines = new Set([...owners.rows, ...owners.lo, ...owners.hi]);
  lines.delete(null);
  return lines;
}

export function explainInfeasible(problem, ownersIn, options = {}) {
  const owners = ownersOf(problem, ownersIn);
  const ctx = counter(options);
  const everything = allLines(owners);
  const first = judge(ctx, subset(problem, owners, everything));
  if (first.status !== 'infeasible') return null;
  let kept = support(problem, owners, first);
  if (verdict(ctx, problem, owners, kept) !== 'infeasible') kept = everything;
  for (const line of [...kept].sort((a, b) => a - b)) {
    const trial = new Set(kept);
    trial.delete(line);
    const v = verdict(ctx, problem, owners, trial);
    if (v === 'infeasible') kept = trial;
  }
  if (verdict(ctx, problem, owners, kept) !== 'infeasible') return null;
  for (const line of kept) {
    const trial = new Set(kept);
    trial.delete(line);
    if (verdict(ctx, problem, owners, trial) !== 'feasible') return null;
  }
  const lines = [...kept].sort((a, b) => a - b);
  return {
    lines,
    rows: problem.rows.map((_, i) => i).filter(i => kept.has(owners.rows[i])),
    bounds: problem.lo.flatMap((_, j) => [kept.has(owners.lo[j]) ? { var: j, side: 'lo' } : null, kept.has(owners.hi[j]) ? { var: j, side: 'hi' } : null]).filter(Boolean),
    solves: ctx.solves
  };
}

function floorQ(v) {
  const q = v.n / v.d;
  return v.n < 0n && q * v.d !== v.n ? q - 1n : q;
}

function roundAway(value, from, places) {
  const step = Q.ratio(1n, 10n ** BigInt(places));
  const scaled = Q.div(value, step);
  const down = floorQ(scaled);
  const up = Q.cmp(Q.from(down), scaled) === 0 ? down : down + 1n;
  return Q.mul(Q.from(Q.cmp(value, from) > 0 ? up : down), step);
}

export function niceValue(from, to) {
  const change = Q.abs(Q.sub(to, from));
  for (let places = 0; places <= MAX_PLACES; places++) {
    const candidate = roundAway(to, from, places);
    if (Q.cmp(Q.abs(Q.sub(candidate, to)), Q.mul(change, NICE_SLACK)) <= 0) return candidate;
  }
  return to;
}

function replaced(problem, target, value) {
  if (target.kind === 'row') return { ...problem, rows: problem.rows.map((r, i) => (i === target.row ? { ...r, b: value } : r)) };
  const key = target.side === 'lo' ? 'lo' : 'hi';
  return { ...problem, [key]: problem[key].map((v, j) => (j === target.var ? value : v)) };
}

function without(problem, target) {
  if (target.kind === 'row') return { ...problem, rows: problem.rows.filter((_, i) => i !== target.row) };
  const key = target.side === 'lo' ? 'lo' : 'hi';
  return { ...problem, [key]: problem[key].map((v, j) => (j === target.var ? null : v)) };
}

function unit(n, j, sign) {
  return Array.from({ length: n }, (_, k) => (k === j ? sign : ZERO));
}

function constantOf(problem, target) {
  return target.kind === 'row' ? problem.rows[target.row].b : target.side === 'lo' ? problem.lo[target.var] : problem.hi[target.var];
}

function direction(problem, target) {
  if (target.kind === 'row') return { vector: problem.rows[target.row].a, at: target.row, op: problem.rows[target.row].op };
  return { vector: unit(problem.n, target.var, ONE), at: -1, op: target.side === 'lo' ? '>=' : '<=' };
}

function boundary(ctx, problem, target, from) {
  const { vector, op } = direction(problem, target);
  const rest = without(problem, target);
  const low = op !== '>=';
  const high = op !== '<=';
  const probe = sign => judge(ctx, { ...rest, c: vector.map(v => (sign > 0 ? v : Q.neg(v))) });
  let best = null;
  if (low) {
    const r = probe(1);
    if (r.status === 'limit') return null;
    if (r.status === 'infeasible') return null;
    if (r.status === 'optimal' && Q.cmp(r.f, from) > 0) best = r.f;
  }
  if (high && best === null) {
    const r = probe(-1);
    if (r.status === 'limit') return null;
    if (r.status === 'infeasible') return null;
    if (r.status === 'optimal' && Q.cmp(Q.neg(r.f), from) < 0) best = Q.neg(r.f);
  }
  return best;
}

export function suggestFixes(problem, ownersIn, conflict, options = {}) {
  const owners = ownersOf(problem, ownersIn);
  const ctx = counter(options);
  const targets = [
    ...conflict.rows.map(row => ({ kind: 'row', row, line: owners.rows[row] })),
    ...conflict.bounds.map(b => ({ kind: 'bound', var: b.var, side: b.side, line: owners[b.side][b.var] }))
  ];
  const found = [];
  for (const target of targets) {
    const from = constantOf(problem, target);
    const to = boundary(ctx, problem, target, from);
    if (to === null) continue;
    const feasible = value => judge(ctx, { ...replaced(problem, target, value), c: problem.c.map(() => ZERO) }).status === 'optimal';
    const nice = niceValue(from, to);
    const chosen = Q.cmp(nice, to) !== 0 && feasible(nice) ? nice : feasible(to) ? to : null;
    if (chosen === null) continue;
    const scale = Q.cmp(Q.abs(from), ONE) > 0 ? Q.abs(from) : ONE;
    found.push({ ...target, from, to, value: chosen, change: Q.toNumber(Q.div(Q.abs(Q.sub(chosen, from)), scale)) });
  }
  return found.sort((a, b) => a.change - b.change || a.line - b.line);
}


function slotsIn(node, out) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const item of node) slotsIn(item, out);
    return out;
  }
  if (node.t === 'var' && Number.isInteger(node.slot)) out.add(node.slot);
  for (const key of Object.keys(node)) if (key !== 's') slotsIn(node[key], out);
  return out;
}

function involvedLines(M, rows) {
  const defs = new Map(M.defs.map(d => [d.slot, d.ast]));
  const seen = new Set();
  const lines = new Set();
  const visit = slot => {
    if (seen.has(slot) || !defs.has(slot)) return;
    seen.add(slot);
    const ast = defs.get(slot);
    lines.add(ast.line);
    for (const next of slotsIn(ast, new Set())) visit(next);
  };
  for (const i of rows) for (const slot of slotsIn([M.cons[i].la, M.cons[i].ra], new Set())) visit(slot);
  return [...lines].sort((a, b) => a - b);
}

function decimalText(q) {
  let k = 0;
  let scale = 1n;
  while (scale % q.d !== 0n && k < MAX_PLACES) {
    scale *= 10n;
    k++;
  }
  if (scale % q.d !== 0n) return null;
  const digits = (q.n < 0n ? -q.n : q.n) * (scale / q.d);
  const text = digits.toString().padStart(k + 1, '0');
  const body = k ? text.slice(0, -k) + '.' + text.slice(-k) : text;
  return (q.n < 0n ? '-' : '') + (body === '' ? '0' : body);
}

function literalSpan(node) {
  if (node.t === 'num') return { from: node.s[0], to: node.s[1], sign: 1 };
  if (node.t === 'neg' && node.a.t === 'num') return { from: node.s[0], to: node.s[1], sign: -1 };
  return null;
}

function fixOf(M, found) {
  for (const target of found) {
    const k = M.cons[target.row];
    const left = M.affineExact(k.la);
    const right = M.affineExact(k.ra);
    const own = right.coef.size === 0 && Q.isZero(left.c0) ? { node: k.ra, flip: 1 } : left.coef.size === 0 && Q.isZero(right.c0) ? { node: k.la, flip: -1 } : null;
    const span = own && literalSpan(own.node);
    if (!span) continue;
    const insert = decimalText(own.flip < 0 ? Q.neg(target.value) : target.value);
    if (insert === null) continue;
    const old = M.lines[k.line].slice(span.from, span.to);
    return { label: 'Line ' + (k.line + 1) + ': ' + old + ' → ' + insert, line: k.line, from: span.from, to: span.to, insert };
  }
  return null;
}

export function conflictOf(M, options = {}) {
  const problem = exactProblem(M) ?? exactQuadratic(M);
  if (!problem) return null;
  const owners = { rows: M.cons.map(k => k.line) };
  const found = explainInfeasible(problem, owners, options);
  if (!found) return null;
  const fixes = suggestFixes(problem, owners, found, options);
  return { lines: found.lines, involved: involvedLines(M, found.rows), fix: fixOf(M, fixes) };
}
