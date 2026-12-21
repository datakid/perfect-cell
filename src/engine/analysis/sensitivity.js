import { Q } from '../num/rational.js';
import { solveExact, slackBounds, exactProblem } from '../solvers/lp/exact.js';
import { build } from '../model/build.js';
import { Budget } from '../budget.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
const TWO = Q.from(2);
export const MAX_SOLVES = 200;
const HALVINGS = 10;

const sum = (terms, f) => terms.reduce((s, t, k) => (Q.isZero(t) ? s : Q.add(s, f(t, k))), ZERO);

function invert(M) {
  const m = M.length;
  const A = M.map((row, i) => [...row, ...Array.from({ length: m }, (_, j) => (i === j ? ONE : ZERO))]);
  for (let c = 0; c < m; c++) {
    let p = c;
    while (p < m && Q.isZero(A[p][c])) p++;
    if (p === m) return null;
    [A[c], A[p]] = [A[p], A[c]];
    const inv = Q.div(ONE, A[c][c]);
    A[c] = A[c].map(v => (Q.isZero(v) ? v : Q.mul(v, inv)));
    const pivot = [];
    A[c].forEach((v, j) => {
      if (!Q.isZero(v)) pivot.push(j);
    });
    for (let i = 0; i < m; i++) {
      if (i === c) continue;
      const f = A[i][c];
      if (Q.isZero(f)) continue;
      const row = A[i];
      for (const j of pivot) row[j] = Q.sub(row[j], Q.mul(f, A[c][j]));
    }
  }
  return A.map(r => r.slice(m));
}

const times = (M, v) => M.map(row => sum(row, (a, k) => Q.mul(a, v[k])));

function transposed(M) {
  return M.length ? M[0].map((_, j) => M.map(row => row[j])) : [];
}

function column(problem, j) {
  const n = problem.n;
  return problem.rows.map((r, i) => (j < n ? r.a[j] : i === j - n ? ONE : ZERO));
}

function bounds(problem) {
  const slacks = problem.rows.map(r => slackBounds(r.op));
  return { lo: [...problem.lo, ...slacks.map(s => s.lo)], hi: [...problem.hi, ...slacks.map(s => s.hi)] };
}

function basisInverse(problem, head) {
  const { n, rows } = problem;
  const m = rows.length;
  const slackAt = new Map();
  const structural = [];
  for (let p = 0; p < m; p++) {
    if (head[p] < n) structural.push(p);
    else if (slackAt.has(head[p] - n)) return null;
    else slackAt.set(head[p] - n, p);
  }
  const tight = [];
  for (let r = 0; r < m; r++) if (!slackAt.has(r)) tight.push(r);
  const W = invert(tight.map(r => structural.map(p => rows[r].a[head[p]])));
  if (!W) return null;
  const binv = Array.from({ length: m }, () => Array.from({ length: m }, () => ZERO));
  structural.forEach((p, a) => tight.forEach((r, b) => { binv[p][r] = W[a][b]; }));
  slackAt.forEach((p, r) => {
    binv[p][r] = ONE;
    const own = [];
    structural.forEach((q, c) => {
      if (!Q.isZero(rows[r].a[head[q]])) own.push([c, rows[r].a[head[q]]]);
    });
    tight.forEach((_, b) => {
      let acc = ZERO;
      for (const [c, v] of own) if (!Q.isZero(W[c][b])) acc = Q.add(acc, Q.mul(v, W[c][b]));
      binv[p][tight[b]] = Q.neg(acc);
    });
  });
  return binv;
}

function frame(problem, result) {
  if (!result || result.status !== 'optimal' || !result.basis) return null;
  const { n, rows } = problem;
  const m = rows.length;
  const { head, atUpper } = result.basis;
  if (head.length !== m) return null;
  const binv = basisInverse(problem, head);
  if (!binv) return null;
  const { lo, hi } = bounds(problem);
  const basic = new Set(head);
  const held = Array.from({ length: n + m }, (_, j) => {
    if (basic.has(j)) return ZERO;
    return atUpper[j] ? hi[j] : lo[j] ?? ZERO;
  });
  const rest = rows.map(r => Q.sub(r.b, sum(held.slice(0, n), (v, j) => Q.mul(r.a[j], v))));
  const beta = times(binv, rest);
  const cost = [...problem.c, ...rows.map(() => ZERO)];
  const y = Array.from({ length: m }, () => ZERO);
  head.forEach((h, i) => {
    if (Q.isZero(cost[h])) return;
    binv[i].forEach((v, j) => {
      if (!Q.isZero(v)) y[j] = Q.add(y[j], Q.mul(cost[h], v));
    });
  });
  const consistent = head.every((h, i) => h >= n || Q.cmp(beta[i], result.x[h]) === 0) && y.every((v, i) => Q.cmp(v, result.y[i]) === 0);
  return consistent ? { binv, beta, y, head, basic, held, lo, hi, cost, atUpper } : null;
}

function interval(F, shift) {
  let low = null;
  let high = null;
  F.head.forEach((h, i) => {
    const w = shift[i];
    if (Q.isZero(w)) return;
    const toLo = F.lo[h] === null ? null : Q.div(Q.sub(F.lo[h], F.beta[i]), w);
    const toHi = F.hi[h] === null ? null : Q.div(Q.sub(F.hi[h], F.beta[i]), w);
    const [floor, ceil] = Q.sign(w) > 0 ? [toLo, toHi] : [toHi, toLo];
    if (floor !== null && (low === null || Q.cmp(floor, low) > 0)) low = floor;
    if (ceil !== null && (high === null || Q.cmp(ceil, high) < 0)) high = ceil;
  });
  return [low, high];
}

export function rhsRanging(problem, result, direction) {
  const F = frame(problem, result);
  if (!F || direction.length !== problem.rows.length) return null;
  return { slope: sum(F.y, (v, i) => Q.mul(v, direction[i])), range: interval(F, times(F.binv, direction)) };
}

export function costRanging(problem, result, direction) {
  const F = frame(problem, result);
  if (!F || direction.length !== problem.n) return null;
  const { n, rows } = problem;
  const cols = Array.from({ length: n + rows.length }, (_, j) => column(problem, j));
  const dc = [...direction, ...rows.map(() => ZERO)];
  const yd = times(transposed(F.binv), F.head.map(h => dc[h]));
  let low = null;
  let high = null;
  const raise = edge => {
    if (low === null || Q.cmp(edge, low) > 0) low = edge;
  };
  const lower = edge => {
    if (high === null || Q.cmp(edge, high) < 0) high = edge;
  };
  for (let j = 0; j < n + rows.length; j++) {
    const fixed = F.lo[j] !== null && F.hi[j] !== null && Q.cmp(F.lo[j], F.hi[j]) === 0;
    if (fixed) continue;
    const delta = Q.sub(dc[j], sum(yd, (v, i) => Q.mul(v, cols[j][i])));
    if (Q.isZero(delta)) continue;
    const reduced = Q.sub(F.cost[j], sum(F.y, (v, i) => Q.mul(v, cols[j][i])));
    const edge = Q.neg(Q.div(reduced, delta));
    if (F.lo[j] === null && F.hi[j] === null) {
      raise(edge);
      lower(edge);
    } else if (F.atUpper[j] === (Q.sign(delta) > 0)) lower(edge);
    else raise(edge);
  }
  return { slope: sum(result.x, (v, j) => Q.mul(v, direction[j])), range: [low, high] };
}

function withRhs(problem, i, value) {
  return { ...problem, rows: problem.rows.map((r, k) => (k === i ? { ...r, b: value } : r)) };
}

function side(ctx, problem, i, sign, f0) {
  const b0 = problem.rows[i].b;
  const scale = Q.cmp(Q.abs(b0), ONE) > 0 ? Q.abs(b0) : ONE;
  let step = Q.div(scale, Q.from(16));
  const probe = h => {
    if (ctx.solves >= ctx.limit) return 'stop';
    ctx.solves++;
    const r = solveExact(withRhs(problem, i, sign > 0 ? Q.add(b0, h) : Q.sub(b0, h)), ctx.budget);
    return r.status === 'optimal' ? Q.div(Q.sub(r.f, f0), sign > 0 ? h : Q.neg(h)) : r.status === 'limit' ? 'stop' : null;
  };
  for (let k = 0; k < HALVINGS; k++) {
    const half = Q.div(step, TWO);
    const full = probe(step);
    const mid = full === null ? null : probe(half);
    if (full === 'stop' || mid === 'stop') return 'stop';
    if (mid !== null && Q.cmp(full, mid) === 0) return full;
    step = half;
  }
  return null;
}

export function rulePrices(problem, result, options = {}) {
  const F = frame(problem, result);
  if (!F) return null;
  const ctx = { solves: 0, limit: options.maxSolves ?? MAX_SOLVES, budget: options.budget };
  const prices = [];
  let complete = true;
  for (let i = 0; i < problem.rows.length; i++) {
    const r = problem.rows[i];
    const gap = Q.sub(r.b, sum(r.a, (v, j) => Q.mul(v, result.x[j])));
    if (!Q.isZero(gap)) continue;
    const price = F.y[i];
    const direction = problem.rows.map((_, k) => (k === i ? ONE : ZERO));
    const [low, high] = interval(F, times(F.binv, direction));
    const up = high === null || Q.sign(high) > 0 ? price : side(ctx, problem, i, 1, result.f);
    const down = low === null || Q.sign(low) < 0 ? price : side(ctx, problem, i, -1, result.f);
    if (up === 'stop' || down === 'stop') {
      complete = false;
      break;
    }
    if (up === null || down === null || Q.cmp(down, price) > 0 || Q.cmp(price, up) > 0) continue;
    prices.push({ row: i, price, down, up, degenerate: Q.cmp(down, up) !== 0, range: [low === null ? null : Q.add(r.b, low), high === null ? null : Q.add(r.b, high)] });
  }
  return { prices, solves: ctx.solves, complete };
}

export function plainNumber(v) {
  if (!isFinite(v)) return v !== v ? 'undefined' : v > 0 ? '∞' : '−∞';
  if (Math.abs(v) < 1e-9) return '0';
  if (Math.abs(v) >= 1e12 || Math.abs(v) < 1e-5) return v.toExponential(4).replace('e+', 'e').replace(/-/g, '−');
  return (+v.toPrecision(7)).toLocaleString('en-US', { maximumFractionDigits: 7 }).replace('-', '−');
}

const bound = (q, infinity) => (q === null ? infinity : Q.toNumber(q));

export function sensitivityOf(M, problem, result, options = {}) {
  if (!M.obj) return null;
  const found = rulePrices(problem, result, options);
  if (!found) return null;
  const maximise = M.obj.sign < 0;
  const own = q => (maximise ? Q.neg(q) : q);
  const rules = [];
  for (const p of found.prices) {
    const price = own(p.price);
    const below = maximise ? Q.neg(p.up) : p.down;
    const above = maximise ? Q.neg(p.down) : p.up;
    if (Q.isZero(price) && Q.isZero(below) && Q.isZero(above)) continue;
    const range = [bound(p.range[0], -Infinity), bound(p.range[1], Infinity)];
    const number = Q.toNumber(price);
    const line = M.cons[p.row].line;
    const rule = { line, row: p.row, price: number, priceQ: problem.inexact ? null : Q.toString(price) };
    if (p.degenerate) {
      rule.down = Q.toNumber(below);
      rule.up = Q.toNumber(above);
    }
    rule.range = range;
    rule.sentence = 'One more on line ' + (line + 1) + ' ' + (number >= 0 ? 'adds ' : 'removes ') + plainNumber(Math.abs(number)) + ' ' + M.obj.label + '. Holds from ' + plainNumber(range[0]) + ' to ' + plainNumber(range[1]);
    rules.push(rule);
  }
  return { rules, inputs: [] };
}

const MAX_RANGE_SOLVES = 200;
const MAX_INPUTS = 6;
const FIRST_STEP = 0.01;
const GROWTH = 8;
const LAST_STEP = 1e6;
const RANGE_HALVINGS = 14;

function reachable(M) {
  const defs = new Map(M.defs.map(d => [d.slot, d.ast]));
  const seen = new Set();
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node.t === 'var' && defs.has(node.slot) && !seen.has(node.slot)) {
      seen.add(node.slot);
      walk(defs.get(node.slot));
    }
    for (const key of Object.keys(node)) if (key !== 's') walk(node[key]);
  };
  walk([M.cons.map(k => [k.la, k.ra]), M.obj ? M.obj.ast : null]);
  return seen;
}

function typedNumber(ast) {
  if (ast.t === 'num') return { value: ast.v, span: ast.s, line: ast.line };
  if (ast.t === 'neg' && ast.a.t === 'num') return { value: -ast.a.v, span: ast.s, line: ast.line };
  return null;
}

function tightRows(problem, x) {
  return problem.rows.map((r, i) => (Q.cmp(r.a.reduce((s, v, j) => (Q.isZero(v) ? s : Q.add(s, Q.mul(v, x[j]))), Q.from(0)), r.b) === 0 ? i : -1)).filter(i => i >= 0).join(',');
}

export function inputRanges(M, problem, result, options = {}) {
  const used = reachable(M);
  const base = tightRows(problem, result.x);
  const text = M.lines.join('\n');
  const lineStarts = M.lines.map((_, i) => M.lines.slice(0, i).reduce((s, l) => s + l.length + 1, 0));
  let solves = 0;
  const holds = (input, value) => {
    if (solves >= (options.solves ?? MAX_RANGE_SOLVES)) return null;
    solves++;
    const at = lineStarts[input.line];
    const changed = text.slice(0, at + input.span[0]) + String(value) + text.slice(at + input.span[1]);
    const model = build(changed);
    if (model.err >= 0 || model.ints.length || model.unk.length !== M.unk.length) return false;
    const next = exactProblem(model);
    if (!next) return false;
    const found = solveExact(next, new Budget(options.work ?? 5e6));
    return found.status === 'optimal' && tightRows(next, found.x) === base;
  };
  const reach = (input, direction) => {
    let good = 0;
    let bad = null;
    for (let step = Math.max(Math.abs(input.value), 1) * FIRST_STEP; step <= Math.max(Math.abs(input.value), 1) * LAST_STEP; step *= GROWTH) {
      const ok = holds(input, input.value + direction * step);
      if (ok === null) return null;
      if (!ok) {
        bad = step;
        break;
      }
      good = step;
    }
    if (bad === null) return direction > 0 ? Infinity : -Infinity;
    for (let i = 0; i < RANGE_HALVINGS; i++) {
      const middle = (good + bad) / 2;
      const ok = holds(input, input.value + direction * middle);
      if (ok === null) return null;
      if (ok) good = middle;
      else bad = middle;
    }
    return input.value + direction * good;
  };
  const inputs = [];
  for (const d of M.defs) {
    if (!used.has(d.slot) || inputs.length >= MAX_INPUTS) continue;
    const typed = typedNumber(d.ast);
    if (!typed) continue;
    const input = { ...typed, name: M.names[d.slot] };
    const low = reach(input, -1);
    const high = reach(input, 1);
    if (low === null || high === null) break;
    const range = [Number.isFinite(low) ? low : null, Number.isFinite(high) ? high : null];
    inputs.push({ name: input.name, line: input.line, value: input.value, range, approx: true, sentence: input.name + ' can move from ' + plainNumber(low) + ' to ' + plainNumber(high) + ' before the tight rules change' });
  }
  return inputs;
}
