import { Q, gcdBig } from '../../num/rational.js';
import { verifyOptimal, verifyUnbounded, verifyInfeasible, solveExact, slackBounds, BIT_CAP } from './exact.js';

const ZERO = Q.from(0);
const LIMIT = 1n << BigInt(BIT_CAP);

const small = q => q.n < LIMIT && q.n > -LIMIT && q.d < LIMIT;

const fit = q => { if (!small(q)) throw new RangeError('bits'); return q; };

const wide = v => { if (v >= LIMIT || v <= -LIMIT) throw new RangeError('bits'); return v; };

function integerRow(entries, rhs) {
  let lcm = rhs.d;
  for (const [, v] of entries) lcm = (lcm / gcdBig(lcm, v.d)) * v.d;
  const row = new Map();
  for (const [j, v] of entries) row.set(j, wide(v.n * (lcm / v.d)));
  return [row, wide(rhs.n * (lcm / rhs.d))];
}

function content(row, rhs) {
  let g = rhs < 0n ? -rhs : rhs;
  for (const v of row.values()) {
    if (g === 1n) return 1n;
    g = gcdBig(g, v);
  }
  return g === 0n ? 1n : g;
}

function solveInteger(matrix, rhs, step) {
  const k = rhs.length;
  const rows = [];
  const b = [];
  matrix.forEach((r, i) => {
    const entries = [];
    r.forEach((v, j) => { if (!Q.isZero(v)) entries.push([j, fit(v)]); });
    const [row, value] = integerRow(entries, fit(rhs[i]));
    const g = content(row, value);
    if (g !== 1n) {
      for (const [j, v] of row) row.set(j, v / g);
      rows.push(row);
      b.push(value / g);
    } else {
      rows.push(row);
      b.push(value);
    }
  });
  const colRows = Array.from({ length: k }, () => new Set());
  rows.forEach((r, i) => { for (const j of r.keys()) colRows[j].add(i); });
  const live = new Set(rows.keys());
  const pivots = [];
  while (live.size) {
    let pick = null;
    let cost = Infinity;
    for (const i of live) {
      const r = rows[i];
      for (const j of r.keys()) {
        const c = (r.size - 1) * (colRows[j].size - 1);
        if (c < cost) { cost = c; pick = [i, j]; if (c === 0) break; }
      }
      if (cost === 0) break;
    }
    if (!pick) return null;
    const [p, c] = pick;
    const prow = rows[p];
    const pv = prow.get(c);
    for (const i of [...colRows[c]]) {
      if (i === p) continue;
      const r = rows[i];
      const a = r.get(c);
      const g = gcdBig(pv, a);
      const keep = pv / g;
      const take = a / g;
      for (const [j, v] of r) r.set(j, wide(v * keep));
      for (const [j, v] of prow) {
        const next = wide((r.get(j) ?? 0n) - take * v);
        if (next === 0n) { if (r.delete(j)) colRows[j].delete(i); }
        else { if (!r.has(j)) colRows[j].add(i); r.set(j, next); }
      }
      b[i] = wide(b[i] * keep - take * b[p]);
      const h = content(r, b[i]);
      if (h !== 1n) {
        for (const [j, v] of r) r.set(j, v / h);
        b[i] /= h;
      }
      step();
    }
    pivots.push([p, c]);
    live.delete(p);
    for (const j of prow.keys()) colRows[j].delete(p);
  }
  const z = Array(k).fill(ZERO);
  for (let t = pivots.length - 1; t >= 0; t--) {
    const [p, c] = pivots[t];
    let v = Q.ratio(b[p], 1n);
    for (const [j, a] of rows[p]) if (j !== c) v = Q.sub(v, Q.mul(Q.ratio(a, 1n), z[j]));
    z[c] = Q.div(v, Q.ratio(rows[p].get(c), 1n));
  }
  return z;
}

function sparse(rows) {
  return rows.map(r => {
    const m = new Map();
    r.forEach((v, j) => { if (!Q.isZero(v)) m.set(j, fit(v)); });
    return m;
  });
}

function solveRational(matrix, rhs, step) {
  const k = rhs.length;
  const rows = sparse(matrix);
  const b = rhs.map(fit);
  const colRows = Array.from({ length: k }, () => new Set());
  rows.forEach((r, i) => { for (const j of r.keys()) colRows[j].add(i); });
  const live = new Set(rows.keys());
  const pivots = [];
  while (live.size) {
    let pick = null;
    let cost = Infinity;
    for (const i of live) {
      const r = rows[i];
      for (const j of r.keys()) {
        const c = (r.size - 1) * (colRows[j].size - 1);
        if (c < cost) { cost = c; pick = [i, j]; if (c === 0) break; }
      }
      if (cost === 0) break;
    }
    if (!pick) return null;
    const [p, c] = pick;
    const prow = rows[p];
    const pv = prow.get(c);
    for (const i of [...colRows[c]]) {
      if (i === p) continue;
      const r = rows[i];
      const f = Q.div(r.get(c), pv);
      for (const [j, v] of prow) {
        const next = fit(Q.sub(r.get(j) ?? ZERO, Q.mul(f, v)));
        if (Q.isZero(next)) { if (r.delete(j)) colRows[j].delete(i); }
        else { if (!r.has(j)) colRows[j].add(i); r.set(j, next); }
      }
      b[i] = fit(Q.sub(b[i], Q.mul(f, b[p])));
      step();
    }
    pivots.push([p, c]);
    live.delete(p);
    for (const j of prow.keys()) colRows[j].delete(p);
  }
  const z = Array(k).fill(ZERO);
  for (let t = pivots.length - 1; t >= 0; t--) {
    const [p, c] = pivots[t];
    let v = b[p];
    for (const [j, a] of rows[p]) if (j !== c) v = Q.sub(v, Q.mul(a, z[j]));
    z[c] = Q.div(v, rows[p].get(c));
  }
  return z;
}

export function solveSquare(matrix, rhs, step = () => {}) {
  try {
    return solveInteger(matrix, rhs, step);
  } catch (e) {
    if (e instanceof RangeError && e.message === 'bits') return solveRational(matrix, rhs, step);
    throw e;
  }
}

function rowScale(a) {
  let top = ZERO;
  for (const v of a) { const m = Q.sign(v) < 0 ? Q.neg(v) : v; if (Q.cmp(m, top) > 0) top = m; }
  return Q.isZero(top) ? Q.from(1) : Q.div(Q.from(1), top);
}

const transpose = matrix => matrix[0].map((_, j) => matrix.map(r => r[j]));

export function verifyBasis(problem, hint, step) {
  const n = problem.n;
  const m = problem.rows.length;
  if (!hint || hint.tight.length !== hint.cols.length) return null;
  const { tight, cols } = hint;
  const A = tight.map(i => cols.map(j => problem.rows[i].a[j]));
  const z = tight.length ? solveSquare(A, tight.map(i => problem.rows[i].b), step) : [];
  if (!z) return null;
  const x = Array(n).fill(ZERO);
  cols.forEach((j, t) => { x[j] = z[t]; });
  const w = tight.length ? solveSquare(transpose(A), cols.map(j => problem.c[j]), step) : [];
  if (!w) return null;
  const y = Array(m).fill(ZERO);
  tight.forEach((i, t) => { y[i] = w[t]; });
  if (!verifyOptimal(problem, x, y)) return null;
  return { x, y };
}

export function verifyRay(problem, hint, step) {
  const n = problem.n;
  const { tight, cols, ray: way } = hint;
  if (!way || tight.length !== cols.length) return null;
  const A = tight.map(i => cols.map(j => problem.rows[i].a[j]));
  const z = tight.length ? solveSquare(A, tight.map(i => problem.rows[i].b), step) : [];
  if (!z) return null;
  let rhs;
  if (way.col !== undefined) {
    if (cols.includes(way.col)) return null;
    rhs = tight.map(i => Q.neg(way.sign > 0 ? problem.rows[i].a[way.col] : Q.neg(problem.rows[i].a[way.col])));
  } else {
    const at = tight.indexOf(way.row);
    if (at < 0) return null;
    rhs = tight.map((_, k) => (k === at ? Q.from(problem.rows[way.row].op === '<=' ? -1 : 1) : ZERO));
  }
  const r = tight.length ? solveSquare(A, rhs, step) : [];
  if (!r) return null;
  const x = Array(n).fill(ZERO);
  const ray = Array(n).fill(ZERO);
  cols.forEach((j, t) => { x[j] = z[t]; ray[j] = r[t]; });
  if (way.col !== undefined) ray[way.col] = Q.from(way.sign);
  return verifyUnbounded(problem, x, ray) ? { x, ray } : null;
}

export function verifyFarkas(problem, hint, step) {
  const m = problem.rows.length;
  const { tight, cols, art } = hint;
  if (!art || !art.length || tight.length !== cols.length) return null;
  const known = Array(m).fill(ZERO);
  for (const { row, sign } of art) known[row] = Q.mul(Q.from(sign), rowScale(problem.rows[row].a));
  let w = [];
  if (tight.length) {
    const A = tight.map(i => cols.map(j => problem.rows[i].a[j]));
    const rhs = cols.map(j => Q.neg(art.reduce((sum, { row }) => (Q.isZero(problem.rows[row].a[j]) ? sum : Q.add(sum, Q.mul(known[row], problem.rows[row].a[j]))), ZERO)));
    w = solveSquare(transpose(A), rhs, step);
    if (!w) return null;
  }
  const y = known.slice();
  tight.forEach((i, t) => { y[i] = w[t]; });
  return verifyInfeasible(problem, y) ? y : null;
}

function isUnique(problem, tight, x, y) {
  if (tight.length !== problem.n) return false;
  const live = new Set(tight);
  return problem.rows.every((row, i) => {
    if (row.op === '=') return live.has(i);
    if (live.has(i)) return !Q.isZero(y[i]);
    let s = ZERO;
    row.a.forEach((v, j) => { if (!Q.isZero(v) && !Q.isZero(x[j])) s = Q.add(s, Q.mul(v, x[j])); });
    const gap = Q.sub(row.b, s);
    return row.op === '<=' ? Q.sign(gap) > 0 : Q.sign(gap) < 0;
  });
}

function reducedCosts(problem, tight, y) {
  return Array.from({ length: problem.n }, (_, j) => {
    let d = problem.c[j];
    for (const i of tight) if (!Q.isZero(y[i]) && !Q.isZero(problem.rows[i].a[j])) d = Q.sub(d, Q.mul(y[i], problem.rows[i].a[j]));
    return d;
  });
}

function basisOf(problem, cols, tight) {
  const n = problem.n;
  const live = new Set(tight);
  const head = problem.rows.map((_, i) => n + i);
  tight.forEach((row, t) => { head[row] = cols[t]; });
  const atUpper = Array.from({ length: n + problem.rows.length }, (_, k) => {
    if (k < n) return false;
    const { lo, hi } = slackBounds(problem.rows[k - n].op);
    return live.has(k - n) && lo === null && hi !== null;
  });
  return { head, atUpper };
}

const bounded = problem => problem.lo.some(v => v !== null) || problem.hi.some(v => v !== null);

export function solveHinted(problem, budget, hint) {
  if (!hint || !Array.isArray(hint.tight) || !Array.isArray(hint.cols) || bounded(problem)) return solveExact(problem, budget);
  const step = () => { if (budget.charge(1) === false) throw new RangeError('exact work'); };
  let found;
  try {
    found = verifyBasis(problem, hint, step);
  } catch (e) {
    if (!(e instanceof RangeError)) throw e;
    return { status: 'limit', reason: e.message === 'bits' ? 'bits' : 'budget' };
  }
  if (!found || !isUnique(problem, hint.tight, found.x, found.y)) return solveExact(problem, budget);
  const f = problem.c.reduce((sum, v, j) => (Q.isZero(v) ? sum : Q.add(sum, Q.mul(v, found.x[j]))), ZERO);
  return {
    status: 'optimal', reason: null, x: found.x, f, y: found.y, d: reducedCosts(problem, hint.tight, found.y),
    basis: basisOf(problem, hint.cols, hint.tight), ray: null, farkas: null
  };
}
