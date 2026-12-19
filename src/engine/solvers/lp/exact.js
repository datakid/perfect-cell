import { Q } from '../../num/rational.js';
import { withBudget } from '../../budget.js';
import { solveLP } from './interface.js';

const ZERO = Q.from(0);
const ONE = Q.from(1);
export const BIT_CAP = 4096;
const GUESS_WORK = 2e7;
const BIT_LIMIT = 1n << BigInt(BIT_CAP);

const eq = (a, b) => Q.cmp(a, b) === 0;
const lt = (a, b) => Q.cmp(a, b) < 0;
const dot = (a, x) => a.reduce((s, v, j) => (Q.isZero(v) ? s : Q.add(s, Q.mul(v, x[j]))), ZERO);

export function slackBounds(op) {
  return op === '<=' ? { lo: ZERO, hi: null } : op === '>=' ? { lo: null, hi: ZERO } : { lo: ZERO, hi: ZERO };
}

export function fromFloats(p) {
  const bound = v => (Number.isFinite(v) ? Q.fromDouble(v) : null);
  return {
    n: p.n,
    rows: p.rows.map(r => ({ a: Array.from(r.a, Q.fromDouble), op: r.op, b: Q.fromDouble(r.b) })),
    lo: Array.from(p.lo, bound),
    hi: Array.from(p.hi, bound),
    c: Array.from(p.c, Q.fromDouble)
  };
}

export function verifyFeasible(p, x) {
  if (x.length !== p.n) return false;
  for (let j = 0; j < p.n; j++) {
    if (p.lo[j] !== null && lt(x[j], p.lo[j])) return false;
    if (p.hi[j] !== null && lt(p.hi[j], x[j])) return false;
  }
  return p.rows.every(r => {
    const s = Q.cmp(dot(r.a, x), r.b);
    return r.op === '<=' ? s <= 0 : r.op === '>=' ? s >= 0 : s === 0;
  });
}

export function verifyOptimal(p, x, y) {
  if (!verifyFeasible(p, x) || y.length !== p.rows.length) return false;
  for (let j = 0; j < p.n; j++) {
    let d = p.c[j];
    for (let i = 0; i < y.length; i++) if (!Q.isZero(y[i]) && !Q.isZero(p.rows[i].a[j])) d = Q.sub(d, Q.mul(y[i], p.rows[i].a[j]));
    const atLo = p.lo[j] !== null && eq(x[j], p.lo[j]);
    const atHi = p.hi[j] !== null && eq(x[j], p.hi[j]);
    if (atLo && atHi) continue;
    if (atLo ? Q.sign(d) < 0 : atHi ? Q.sign(d) > 0 : !Q.isZero(d)) return false;
  }
  return p.rows.every((r, i) => {
    const gap = Q.sub(r.b, dot(r.a, x));
    if (Q.isZero(gap)) return r.op === '=' || (r.op === '<=' ? Q.sign(y[i]) <= 0 : Q.sign(y[i]) >= 0);
    return Q.isZero(y[i]);
  });
}

export function verifyInfeasible(p, y) {
  if (y.length !== p.rows.length) return false;
  for (let i = 0; i < y.length; i++) {
    const op = p.rows[i].op;
    if (op === '<=' ? Q.sign(y[i]) > 0 : op === '>=' && Q.sign(y[i]) < 0) return false;
  }
  let reach = ZERO;
  for (let j = 0; j < p.n; j++) {
    let g = ZERO;
    for (let i = 0; i < y.length; i++) if (!Q.isZero(y[i]) && !Q.isZero(p.rows[i].a[j])) g = Q.add(g, Q.mul(y[i], p.rows[i].a[j]));
    const s = Q.sign(g);
    if (s === 0) continue;
    const bound = s > 0 ? p.hi[j] : p.lo[j];
    if (bound === null) return false;
    reach = Q.add(reach, Q.mul(g, bound));
  }
  return lt(reach, dot(p.rows.map(r => r.b), y));
}

export function verifyUnbounded(p, x, ray) {
  if (!verifyFeasible(p, x) || ray.length !== p.n) return false;
  for (let j = 0; j < p.n; j++) {
    const s = Q.sign(ray[j]);
    if (s > 0 && p.hi[j] !== null) return false;
    if (s < 0 && p.lo[j] !== null) return false;
  }
  const rowsOk = p.rows.every(r => {
    const s = Q.sign(dot(r.a, ray));
    return r.op === '<=' ? s <= 0 : r.op === '>=' ? s >= 0 : s === 0;
  });
  return rowsOk && Q.sign(dot(p.c, ray)) < 0;
}

class Simplex {
  constructor(p) {
    this.p = p;
    this.n = p.n;
    this.m = p.rows.length;
    this.base = p.n + p.rows.length;
    this.lo = [...p.lo, ...p.rows.map(r => slackBounds(r.op).lo)];
    this.hi = [...p.hi, ...p.rows.map(r => slackBounds(r.op).hi)];
    this.overflow = false;
    this.val = [];
    this.upper = [];
    for (let j = 0; j < this.base; j++) {
      const free = this.lo[j] === null && this.hi[j] === null;
      this.upper.push(this.lo[j] === null && !free);
      this.val.push(this.lo[j] !== null ? this.lo[j] : this.hi[j] !== null ? this.hi[j] : ZERO);
    }
    this.start();
  }

  fit(v) {
    if ((v.n < 0n ? -v.n : v.n) >= BIT_LIMIT || v.d >= BIT_LIMIT) this.overflow = true;
    return v;
  }

  start() {
    const { n, m, base, p } = this;
    this.T = [];
    this.head = [];
    this.beta = [];
    const arts = [];
    for (let i = 0; i < m; i++) {
      const r = p.rows[i];
      const rest = Q.sub(r.b, dot(r.a, this.val.slice(0, n)));
      const need = slackBounds(r.op);
      const sign = (need.lo !== null && lt(rest, need.lo)) || (need.hi !== null && lt(need.hi, rest)) ? Q.sign(rest) : 0;
      const line = Array(base).fill(ZERO);
      for (let j = 0; j < n; j++) line[j] = sign < 0 ? Q.neg(r.a[j]) : r.a[j];
      line[n + i] = sign < 0 ? Q.from(-1) : ONE;
      this.T.push(line);
      if (sign === 0) {
        this.head.push(n + i);
        this.beta.push(rest);
      } else {
        arts.push(i);
        this.head.push(base + arts.length - 1);
        this.beta.push(Q.abs(rest));
      }
    }
    arts.forEach(() => {
      this.lo.push(ZERO);
      this.hi.push(null);
      this.val.push(ZERO);
      this.upper.push(false);
    });
    this.arts = arts.length;
    this.where = new Map(this.head.map((h, i) => [h, i]));
  }

  costs(c) {
    const cost = Array(this.base).fill(ZERO);
    c.forEach((v, j) => {
      cost[j] = v;
    });
    return cost;
  }

  reduced(cost) {
    const z = cost.slice();
    for (let i = 0; i < this.m; i++) {
      const w = cost[this.head[i]];
      const row = this.T[i];
      for (let j = 0; j < row.length; j++) if (!Q.isZero(row[j])) z[j] = this.fit(Q.sub(z[j], Q.mul(w, row[j])));
    }
    return z;
  }

  entering(z, upto) {
    for (let j = 0; j < upto; j++) {
      const s = Q.sign(z[j]);
      if (s === 0) continue;
      const free = this.lo[j] === null && this.hi[j] === null;
      if (free || (this.upper[j] ? s > 0 : s < 0)) return { j, dir: s < 0 ? 1 : -1 };
    }
    return null;
  }

  blocking(e, dir) {
    let best = null;
    for (let i = 0; i < this.m; i++) {
      const alpha = this.T[i][e];
      if (Q.isZero(alpha)) continue;
      const h = this.head[i];
      const rate = dir > 0 ? alpha : Q.neg(alpha);
      const falling = Q.sign(rate) > 0;
      const bound = falling ? this.lo[h] : this.hi[h];
      if (bound === null) continue;
      const room = falling ? Q.sub(this.beta[i], bound) : Q.sub(bound, this.beta[i]);
      const step = Q.div(room, Q.abs(rate));
      const c = best ? Q.cmp(step, best.step) : -1;
      if (c < 0 || (c === 0 && h < this.head[best.row])) best = { row: i, step, falling };
    }
    return best;
  }

  advance(e, dir, step) {
    for (let i = 0; i < this.m; i++) {
      const alpha = this.T[i][e];
      if (!Q.isZero(alpha)) this.beta[i] = this.fit(Q.sub(this.beta[i], Q.mul(dir > 0 ? alpha : Q.neg(alpha), step)));
    }
  }

  pivot(l, e, z) {
    const row = this.T[l];
    const inv = Q.div(ONE, row[e]);
    const nz = [];
    for (let j = 0; j < row.length; j++) {
      if (Q.isZero(row[j])) continue;
      row[j] = this.fit(Q.mul(row[j], inv));
      nz.push(j);
    }
    const eliminate = target => {
      const f = target[e];
      if (Q.isZero(f)) return;
      for (const j of nz) target[j] = j === e ? ZERO : this.fit(Q.sub(target[j], Q.mul(f, row[j])));
    };
    for (let i = 0; i < this.m; i++) if (i !== l) eliminate(this.T[i]);
    eliminate(z);
  }

  swap(l, e, value, leavesAt, z) {
    const h = this.head[l];
    this.pivot(l, e, z);
    this.where.delete(h);
    this.where.set(e, l);
    this.head[l] = e;
    this.beta[l] = value;
    this.val[h] = leavesAt.bound;
    this.upper[h] = leavesAt.upper;
  }

  run(z, upto, budget) {
    for (;;) {
      if (budget.exhausted) return { status: 'limit', reason: 'budget' };
      if (this.overflow) return { status: 'limit', reason: 'bits' };
      const pick = this.entering(z, upto);
      if (!pick) return { status: 'optimal' };
      const { j: e, dir } = pick;
      const hit = this.blocking(e, dir);
      const span = this.lo[e] !== null && this.hi[e] !== null ? Q.sub(this.hi[e], this.lo[e]) : null;
      if (!hit && span === null) return { status: 'unbounded', e, dir };
      if (span !== null && (!hit || Q.cmp(span, hit.step) <= 0)) {
        this.advance(e, dir, span);
        this.upper[e] = !this.upper[e];
        this.val[e] = this.upper[e] ? this.hi[e] : this.lo[e];
        continue;
      }
      this.advance(e, dir, hit.step);
      const moved = Q.add(this.val[e], dir > 0 ? hit.step : Q.neg(hit.step));
      const h = this.head[hit.row];
      this.swap(hit.row, e, moved, hit.falling ? { bound: this.lo[h], upper: false } : { bound: this.hi[h], upper: true }, z);
    }
  }

  driveOut() {
    for (let i = 0; i < this.m; i++) {
      if (this.head[i] < this.base) continue;
      const e = this.T[i].findIndex((v, j) => j < this.base && !this.where.has(j) && !Q.isZero(v));
      this.swap(i, e, this.val[e], { bound: ZERO, upper: false }, Array(this.T[i].length).fill(ZERO));
    }
  }

  point() {
    return Array.from({ length: this.n }, (_, j) => (this.where.has(j) ? this.beta[this.where.get(j)] : this.val[j]));
  }

  basis() {
    return { head: this.head.slice(), atUpper: Array.from({ length: this.base }, (_, j) => !this.where.has(j) && this.upper[j]) };
  }
}

const limit = reason => ({ status: 'limit', reason, x: null, f: null, y: null, d: null, basis: null, ray: null, farkas: null });
const none = status => ({ status, reason: null, x: null, f: null, y: null, d: null, basis: null, ray: null, farkas: null });

function searchPhases(p, budget) {
  const S = new Simplex(p);
  const { n, m, base } = S;
  if (S.arts > 0) {
    const cost = Array(base + S.arts).fill(ZERO);
    for (let k = 0; k < S.arts; k++) cost[base + k] = ONE;
    const z = S.reduced(cost);
    const out = S.run(z, base, budget);
    if (out.status === 'limit') return limit(out.reason);
    let left = ZERO;
    for (let i = 0; i < m; i++) if (S.head[i] >= base) left = Q.add(left, S.beta[i]);
    if (Q.sign(left) > 0) {
      const y = Array.from({ length: m }, (_, i) => Q.neg(z[n + i]));
      return verifyInfeasible(p, y) ? { ...none('infeasible'), farkas: y } : limit('unverified');
    }
    S.driveOut();
  }
  const z = S.reduced(S.costs(p.c));
  const out = S.run(z, base, budget);
  if (out.status === 'limit') return limit(out.reason);
  const x = S.point();
  if (out.status === 'unbounded') {
    const ray = Array(n).fill(ZERO);
    if (out.e < n) ray[out.e] = out.dir > 0 ? ONE : Q.from(-1);
    for (let i = 0; i < m; i++) {
      const h = S.head[i];
      if (h < n && !Q.isZero(S.T[i][out.e])) ray[h] = out.dir > 0 ? Q.neg(S.T[i][out.e]) : S.T[i][out.e];
    }
    return verifyUnbounded(p, x, ray) ? { ...none('unbounded'), x, ray, basis: S.basis() } : limit('unverified');
  }
  const y = Array.from({ length: m }, (_, i) => Q.neg(z[n + i]));
  if (!verifyOptimal(p, x, y)) return limit('unverified');
  return { ...none('optimal'), x, f: dot(p.c, x), y, d: z.slice(0, n), basis: S.basis() };
}

const wide = v => (v.n < 0n ? -v.n : v.n) >= BIT_LIMIT || v.d >= BIT_LIMIT;

function solveSquare(M, rhs, budget, fit) {
  const k = M.length;
  const A = M.map((row, i) => [...row, rhs[i]]);
  for (let col = 0; col < k; col++) {
    if (budget.exhausted) return null;
    let pivot = -1;
    for (let i = col; i < k; i++) if (!Q.isZero(A[i][col]) && (pivot < 0 || Q.cmp(Q.abs(A[i][col]), Q.abs(A[pivot][col])) > 0)) pivot = i;
    if (pivot < 0) return null;
    [A[col], A[pivot]] = [A[pivot], A[col]];
    const inv = Q.div(ONE, A[col][col]);
    for (let j = col; j <= k; j++) if (!Q.isZero(A[col][j])) A[col][j] = fit(Q.mul(A[col][j], inv));
    for (let i = 0; i < k; i++) {
      if (i === col || Q.isZero(A[i][col])) continue;
      const f = A[i][col];
      for (let j = col; j <= k; j++) if (!Q.isZero(A[col][j])) A[i][j] = fit(Q.sub(A[i][j], Q.mul(f, A[col][j])));
    }
  }
  return A.map(row => row[k]);
}

function verifyBasis(p, guess, budget) {
  const { n } = p;
  const m = p.rows.length;
  const base = n + m;
  const { head, atUpper } = guess;
  if (!Array.isArray(head) || head.length !== m) return null;
  if (head.some(h => !Number.isInteger(h) || h < 0 || h >= base)) return null;
  const lo = [...p.lo, ...p.rows.map(r => slackBounds(r.op).lo)];
  const hi = [...p.hi, ...p.rows.map(r => slackBounds(r.op).hi)];
  const basic = new Set(head);
  let over = false;
  const fit = q => {
    if (wide(q)) over = true;
    return q;
  };
  const upper = Array.from({ length: base }, (_, j) => {
    if (basic.has(j) || (lo[j] === null && hi[j] === null)) return false;
    return hi[j] !== null && (lo[j] === null || Boolean(atUpper && atUpper[j]));
  });
  const cols = head.filter(h => h < n).sort((a, b) => a - b);
  const tight = [];
  for (let i = 0; i < m; i++) if (!basic.has(n + i)) tight.push(i);
  if (tight.length !== cols.length) return null;
  const x = Array.from({ length: n }, (_, j) => (basic.has(j) ? ZERO : lo[j] === null && hi[j] === null ? ZERO : upper[j] ? hi[j] : lo[j]));
  const rhs = tight.map(i => {
    let v = p.rows[i].b;
    for (let j = 0; j < n; j++) if (!basic.has(j) && !Q.isZero(x[j]) && !Q.isZero(p.rows[i].a[j])) v = fit(Q.sub(v, Q.mul(p.rows[i].a[j], x[j])));
    return v;
  });
  const solved = solveSquare(tight.map(i => cols.map(j => p.rows[i].a[j])), rhs, budget, fit);
  if (!solved) return null;
  cols.forEach((j, s) => {
    x[j] = solved[s];
  });
  const duals = solveSquare(cols.map(j => tight.map(i => p.rows[i].a[j])), cols.map(j => p.c[j]), budget, fit);
  if (!duals) return null;
  const y = Array(m).fill(ZERO);
  tight.forEach((i, s) => {
    y[i] = duals[s];
  });
  if (!verifyOptimal(p, x, y)) return null;
  const d = Array.from({ length: n }, (_, j) => {
    let v = p.c[j];
    for (const i of tight) if (!Q.isZero(y[i]) && !Q.isZero(p.rows[i].a[j])) v = fit(Q.sub(v, Q.mul(y[i], p.rows[i].a[j])));
    return v;
  });
  if (over) return { status: 'limit', reason: 'bits' };
  if (!isUnique(p, basic, x, y, d)) return null;
  return { ...none('optimal'), x, f: dot(p.c, x), y, d, basis: { head: head.slice(), atUpper: upper } };
}

function isUnique(p, basic, x, y, d) {
  const { n } = p;
  for (let j = 0; j < n; j++) {
    const lo = p.lo[j];
    const hi = p.hi[j];
    if (basic.has(j)) {
      if ((lo !== null && !lt(lo, x[j])) || (hi !== null && !lt(x[j], hi))) return false;
    } else if (lo === null && hi === null) {
      return false;
    } else if (!(lo !== null && hi !== null && eq(lo, hi)) && Q.isZero(d[j])) {
      return false;
    }
  }
  return p.rows.every((r, i) => {
    if (r.op === '=') return !basic.has(n + i);
    const gap = Q.sub(r.b, dot(r.a, x));
    return basic.has(n + i) ? (r.op === '<=' ? Q.sign(gap) > 0 : Q.sign(gap) < 0) : !Q.isZero(y[i]);
  });
}

function degenerateDuals(p, r) {
  const basic = new Set(r.basis.head);
  let big = 0;
  for (const v of r.y) big = Math.max(big, Math.abs(v));
  return p.rows.some((row, i) => row.op !== '=' && !basic.has(p.n + i) && Math.abs(r.y[i]) <= 1e-9 * (1 + big));
}

function floatBasis(p, budget) {
  if (p.rows.length === 0 || p.n === 0) return null;
  const num = v => Q.toNumber(v);
  try {
    const r = solveLP({
      core: 'revised',
      n: p.n,
      rows: p.rows.map(row => ({ a: Float64Array.from(row.a, num), op: row.op, b: num(row.b) })),
      lo: Float64Array.from(p.lo, v => (v === null ? -Infinity : num(v))),
      hi: Float64Array.from(p.hi, v => (v === null ? Infinity : num(v))),
      c: Float64Array.from(p.c, num),
      budget: budget.child(GUESS_WORK)
    });
    return r.status === 'optimal' && r.basis && !degenerateDuals(p, r) ? r.basis : null;
  } catch (e) {
    if (e instanceof RangeError || e instanceof TypeError) return null;
    throw e;
  }
}

export function solveExact(problem, budget) {
  if (!budget) throw new TypeError('solveExact: a budget is required');
  for (let j = 0; j < problem.n; j++) {
    const lo = problem.lo[j];
    const hi = problem.hi[j];
    if (lo !== null && hi !== null && lt(hi, lo)) return { ...none('infeasible'), crossed: j };
  }
  return withBudget(budget, () => searchPhases(problem, budget));
}

const strings = list => list.map(v => Q.toString(v));

export function certificateOf(problem, result) {
  if (result.status === 'optimal') return { kind: 'lp-optimal', x: strings(result.x), y: strings(result.y) };
  if (result.status === 'unbounded') return { kind: 'lp-unbounded', x: strings(result.x), ray: strings(result.ray) };
  if (result.status !== 'infeasible' || !result.farkas) return null;
  const u = [];
  const rows = [];
  result.farkas.forEach((y, i) => {
    if (Q.isZero(y)) return;
    u.push(Q.neg(y));
    rows.push({ row: i });
  });
  for (let j = 0; j < problem.n; j++) {
    let g = ZERO;
    result.farkas.forEach((y, i) => {
      if (!Q.isZero(y) && !Q.isZero(problem.rows[i].a[j])) g = Q.add(g, Q.mul(Q.neg(y), problem.rows[i].a[j]));
    });
    if (Q.isZero(g)) continue;
    u.push(Q.neg(g));
    rows.push({ var: j, side: Q.sign(g) > 0 ? 'lo' : 'hi' });
  }
  return { kind: 'lp-infeasible', u: strings(u), rows };
}

const OPERATOR = { '<': '<=', '>': '>=', '=': '=' };

const WHOLE_LEAVES = 400;

export function proveWhole(problem, ints, point, budget, leaf = null, why = {}) {
  const split = v => {
    const [p, q = '1'] = Q.toString(v).split('/');
    const n = BigInt(p);
    const d = BigInt(q);
    const integral = n % d === 0n;
    return { integral, floor: Number(n >= 0n || integral ? n / d : n / d - 1n) };
  };
  const edges = list => list.map((v, j) => (v === null || !ints.includes(j) ? null : Q.toString(v)));
  let x = null;
  let best = null;
  if (point) {
    const lo = problem.lo.slice();
    const hi = problem.hi.slice();
    for (const j of ints) lo[j] = hi[j] = Q.from(Math.round(point[j]));
    const fixed = solveExact({ ...problem, lo, hi }, budget);
    if (fixed.status !== 'optimal') return null;
    x = fixed.x;
    best = dot(problem.c, x);
  }
  const leaves = [];
  const stack = [{ lo: problem.lo.slice(), hi: problem.hi.slice() }];
  while (stack.length) {
    if (leaves.length + stack.length > WHOLE_LEAVES) { why.limit = 'leaves'; return null; }
    const { lo, hi } = stack.pop();
    const node = { ...problem, lo, hi };
    const result = (leaf && leaf(node)) || solveExact(node, budget);
    if (result.status !== 'optimal' && result.status !== 'infeasible') return null;
    if (result.status === 'infeasible' || (best !== null && !lt(dot(problem.c, result.x), best))) {
      const cert = certificateOf(node, result);
      if (!cert) return null;
      leaves.push({ lo: edges(lo), hi: edges(hi), cert });
      continue;
    }
    const j = ints.find(k => !split(result.x[k]).integral);
    if (j === undefined) return null;
    const at = split(result.x[j]).floor;
    const upper = hi.slice();
    const lower = lo.slice();
    upper[j] = Q.from(at);
    lower[j] = Q.from(at + 1);
    stack.push({ lo, hi: upper }, { lo: lower, hi });
  }
  return { kind: 'milp', x: x && x.map(v => Q.toString(v)), leaves };
}

export function exactQuadratic(M) {
  const n = M.unk.length;
  const kinds = M.classes;
  if (!n || !M.obj || M.ints.length || kinds.obj !== 'quadratic' || !kinds.cons.every(c => c === 'affine' || c === 'constant')) return null;
  const dense = f => Array.from({ length: n }, (_, j) => f.coef.get(j) ?? ZERO);
  try {
    const rows = M.cons.map(k => {
      const L = M.affineExact(k.la);
      const R = M.affineExact(k.ra);
      const right = dense(R);
      return { a: dense(L).map((v, j) => Q.sub(v, right[j])), op: OPERATOR[k.op], b: Q.sub(R.c0, L.c0) };
    });
    const f = M.quadExact(M.obj.ast);
    const s = Q.from(M.obj.sign > 0 ? 1 : -1);
    const H = Array.from({ length: n }, () => Array(n).fill(ZERO));
    for (const [key, v] of f.quad) {
      const [i, j] = key.split(',').map(Number);
      const t = Q.mul(v, s);
      if (i === j) H[i][i] = Q.mul(t, Q.from(2));
      else H[i][j] = H[j][i] = t;
    }
    const c = Array.from({ length: n }, (_, j) => Q.mul(f.lin.get(j) ?? ZERO, s));
    return { n, rows, lo: Array(n).fill(null), hi: Array(n).fill(null), c, H, inexact: M.inexactInput() };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function exactProblem(M) {
  if (M.classes.sheet !== 'affine' && M.classes.sheet !== 'constant') return null;
  const n = M.unk.length;
  const dense = f => Array.from({ length: n }, (_, j) => f.coef.get(j) ?? ZERO);
  try {
    const rows = M.cons.map(k => {
      const L = M.affineExact(k.la);
      const R = M.affineExact(k.ra);
      const right = dense(R);
      return { a: dense(L).map((v, j) => Q.sub(v, right[j])), op: OPERATOR[k.op], b: Q.sub(R.c0, L.c0) };
    });
    const goal = M.obj ? dense(M.affineExact(M.obj.ast)).map(v => (M.obj.sign > 0 ? v : Q.neg(v))) : Array(n).fill(ZERO);
    return { n, rows, lo: Array(n).fill(null), hi: Array(n).fill(null), c: goal, inexact: M.inexactInput() };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function solveGuided(problem, budget, basis = null) {
  if (!budget) throw new TypeError('solveGuided: a budget is required');
  const fast = withBudget(budget, () => {
    const guess = basis || floatBasis(problem, budget);
    return guess && !budget.exhausted ? verifyBasis(problem, guess, budget) : null;
  });
  return fast || solveExact(problem, budget);
}
