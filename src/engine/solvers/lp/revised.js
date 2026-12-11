import { Budget } from '../../budget.js';

const REFACTOR_EVERY = 64;
const PIVOT_TOL = 1e-9;
const OPT_TOL = 1e-9;
const FEAS_TOL = 1e-9;
const SINGULAR = 1e-12;
const STALL_LIMIT = 400;
const RESIDUAL_TOL = 1e-7;
const DEFAULT_FEAS = 1e-7;

const outcome = (status, extra = {}) => ({ status, x: null, f: null, basis: null, y: null, d: null, ray: null, farkas: null, reason: null, ...extra });

function sparseColumns(rows, n) {
  const m = rows.length;
  const start = new Int32Array(n + 1);
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (rows[i].a[j] !== 0) start[j + 1]++;
  for (let j = 0; j < n; j++) start[j + 1] += start[j];
  const index = new Int32Array(start[n]);
  const value = new Float64Array(start[n]);
  const fill = start.slice(0, n);
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      const v = rows[i].a[j];
      if (v !== 0) {
        index[fill[j]] = i;
        value[fill[j]++] = v;
      }
    }
  }
  return { start, index, value };
}

function slackRange(op) {
  return op === '<=' ? [0, Infinity] : op === '>=' ? [-Infinity, 0] : [0, 0];
}

class Factor {
  constructor(sys, head) {
    this.sys = sys;
    const { n, m, cols } = sys;
    this.head = head.slice();
    this.covered = new Int8Array(m);
    const structural = [];
    this.units = [];
    for (let p = 0; p < m; p++) {
      const v = head[p];
      if (v < n) structural.push(p);
      else {
        this.covered[sys.unitRow(v)] = 1;
        this.units.push(p);
      }
    }
    this.structural = structural;
    this.free = [];
    this.local = new Int32Array(m).fill(-1);
    for (let i = 0; i < m; i++) {
      if (!this.covered[i]) {
        this.local[i] = this.free.length;
        this.free.push(i);
      }
    }
    this.k = structural.length;
    this.etas = [];
    this.ok = this.free.length === this.k && this.decompose(cols);
  }

  decompose(cols) {
    const k = this.k;
    const K = new Float64Array(k * k);
    this.structural.forEach((p, c) => {
      const j = this.head[p];
      for (let t = cols.start[j]; t < cols.start[j + 1]; t++) {
        const r = this.local[cols.index[t]];
        if (r >= 0) K[r * k + c] = cols.value[t];
      }
    });
    const perm = new Int32Array(k);
    for (let i = 0; i < k; i++) perm[i] = i;
    for (let c = 0; c < k; c++) {
      let best = c;
      let size = Math.abs(K[c * k + c]);
      for (let r = c + 1; r < k; r++) {
        const a = Math.abs(K[r * k + c]);
        if (a > size) {
          size = a;
          best = r;
        }
      }
      if (size < SINGULAR) return false;
      if (best !== c) {
        for (let t = 0; t < k; t++) {
          const tmp = K[c * k + t];
          K[c * k + t] = K[best * k + t];
          K[best * k + t] = tmp;
        }
        const q = perm[c];
        perm[c] = perm[best];
        perm[best] = q;
      }
      const pivot = K[c * k + c];
      for (let r = c + 1; r < k; r++) {
        const f = K[r * k + c] / pivot;
        if (f === 0) continue;
        K[r * k + c] = f;
        for (let t = c + 1; t < k; t++) K[r * k + t] -= f * K[c * k + t];
      }
    }
    this.lu = K;
    this.perm = perm;
    return true;
  }

  solveK(b) {
    const { k, lu, perm } = this;
    const x = new Float64Array(k);
    for (let i = 0; i < k; i++) {
      let s = b[perm[i]];
      for (let t = 0; t < i; t++) s -= lu[i * k + t] * x[t];
      x[i] = s;
    }
    for (let i = k - 1; i >= 0; i--) {
      let s = x[i];
      for (let t = i + 1; t < k; t++) s -= lu[i * k + t] * x[t];
      x[i] = s / lu[i * k + i];
    }
    return x;
  }

  solveKt(b) {
    const { k, lu, perm } = this;
    const w = Float64Array.from(b);
    for (let i = 0; i < k; i++) {
      const v = w[i] / lu[i * k + i];
      w[i] = v;
      if (v !== 0) for (let t = i + 1; t < k; t++) w[t] -= lu[i * k + t] * v;
    }
    for (let i = k - 1; i >= 0; i--) {
      const v = w[i];
      if (v !== 0) for (let t = 0; t < i; t++) w[t] -= lu[i * k + t] * v;
    }
    const z = new Float64Array(k);
    for (let i = 0; i < k; i++) z[perm[i]] = w[i];
    return z;
  }

  ftran(r) {
    const { m, cols } = this.sys;
    const rhs = new Float64Array(this.k);
    this.free.forEach((row, c) => {
      rhs[c] = r[row];
    });
    const xs = this.solveK(rhs);
    const acc = new Float64Array(m);
    this.structural.forEach((p, c) => {
      const v = xs[c];
      if (v === 0) return;
      const j = this.head[p];
      for (let t = cols.start[j]; t < cols.start[j + 1]; t++) {
        const i = cols.index[t];
        if (this.covered[i]) acc[i] += cols.value[t] * v;
      }
    });
    const x = new Float64Array(m);
    this.structural.forEach((p, c) => {
      x[p] = xs[c];
    });
    for (const p of this.units) {
      const row = this.sys.unitRow(this.head[p]);
      x[p] = this.sys.unitSign(this.head[p]) * (r[row] - acc[row]);
    }
    for (const e of this.etas) {
      const xp = x[e.p] / e.d;
      x[e.p] = xp;
      if (xp !== 0) for (let t = 0; t < e.index.length; t++) x[e.index[t]] -= e.value[t] * xp;
    }
    return x;
  }

  btran(w0) {
    const { m, cols } = this.sys;
    const w = Float64Array.from(w0);
    for (let q = this.etas.length - 1; q >= 0; q--) {
      const e = this.etas[q];
      let s = w[e.p];
      for (let t = 0; t < e.index.length; t++) s -= e.value[t] * w[e.index[t]];
      w[e.p] = s / e.d;
    }
    const y = new Float64Array(m);
    for (const p of this.units) y[this.sys.unitRow(this.head[p])] = this.sys.unitSign(this.head[p]) * w[p];
    const rhs = new Float64Array(this.k);
    this.structural.forEach((p, c) => {
      const j = this.head[p];
      let s = w[p];
      for (let t = cols.start[j]; t < cols.start[j + 1]; t++) {
        const i = cols.index[t];
        if (this.covered[i]) s -= cols.value[t] * y[i];
      }
      rhs[c] = s;
    });
    const z = this.solveKt(rhs);
    this.free.forEach((row, c) => {
      y[row] = z[c];
    });
    return y;
  }

  update(p, alpha) {
    const index = [];
    const value = [];
    for (let i = 0; i < alpha.length; i++) {
      if (i !== p && alpha[i] !== 0) {
        index.push(i);
        value.push(alpha[i]);
      }
    }
    this.etas.push({ p, d: alpha[p], index: Int32Array.from(index), value: Float64Array.from(value) });
  }
}

class System {
  constructor(problem) {
    const { n, rows, lo, hi, c } = problem;
    const m = rows.length;
    this.n = n;
    this.m = m;
    this.cols = sparseColumns(rows, n);
    this.b = Float64Array.from(rows.map(r => r.b));
    this.total = n + 2 * m;
    this.lo = new Float64Array(this.total);
    this.hi = new Float64Array(this.total);
    this.cost = new Float64Array(this.total);
    for (let j = 0; j < n; j++) {
      this.lo[j] = lo[j];
      this.hi[j] = hi[j];
      this.cost[j] = c[j];
    }
    rows.forEach((r, i) => {
      const [l, h] = slackRange(r.op);
      this.lo[n + i] = l;
      this.hi[n + i] = h;
      this.lo[n + m + i] = 0;
      this.hi[n + m + i] = Infinity;
    });
    this.sign = new Int8Array(m).fill(1);
  }

  unitRow(v) {
    return (v - this.n) % this.m;
  }

  unitSign(v) {
    return v < this.n + this.m ? 1 : this.sign[v - this.n - this.m];
  }

  column(j, into) {
    into.fill(0);
    if (j < this.n) for (let t = this.cols.start[j]; t < this.cols.start[j + 1]; t++) into[this.cols.index[t]] = this.cols.value[t];
    else into[this.unitRow(j)] = 1;
    return into;
  }

  dot(j, y) {
    if (j >= this.n) return y[this.unitRow(j)];
    let s = 0;
    for (let t = this.cols.start[j]; t < this.cols.start[j + 1]; t++) s += this.cols.value[t] * y[this.cols.index[t]];
    return s;
  }
}

class Search {
  constructor(sys, budget, stall) {
    this.sys = sys;
    this.stallLimit = stall;
    this.budget = budget ?? new Budget(Infinity);
    const { n, m } = sys;
    this.val = new Float64Array(sys.total);
    this.upper = new Uint8Array(sys.total);
    this.pos = new Int32Array(sys.total).fill(-1);
    this.head = new Int32Array(m);
    this.beta = new Float64Array(m);
    this.arts = 0;
    for (let j = 0; j < n; j++) this.rest(j);
    const slackStart = this.slackRest();
    const residual = Float64Array.from(sys.b);
    for (let j = 0; j < n; j++) {
      if (this.val[j] === 0) continue;
      for (let t = sys.cols.start[j]; t < sys.cols.start[j + 1]; t++) residual[sys.cols.index[t]] -= sys.cols.value[t] * this.val[j];
    }
    for (let i = 0; i < m; i++) {
      const s = n + i;
      const low = sys.lo[s];
      const high = sys.hi[s];
      const r = residual[i];
      if (r >= low - FEAS_TOL && r <= high + FEAS_TOL) {
        this.head[i] = s;
        this.beta[i] = Math.min(Math.max(r, low), high);
      } else {
        sys.sign[i] = r > 0 ? 1 : -1;
        const a = n + m + i;
        this.head[i] = a;
        this.beta[i] = Math.abs(r);
        this.arts++;
        this.val[s] = slackStart[i];
        this.upper[s] = sys.hi[s] === slackStart[i] && sys.lo[s] !== slackStart[i] ? 1 : 0;
      }
      this.pos[this.head[i]] = i;
    }
    this.factor = new Factor(sys, this.head);
    this.stall = 0;
    this.bland = false;
    this.iterations = 0;
  }

  rest(j) {
    const { lo, hi } = this.sys;
    if (lo[j] > -Infinity) {
      this.val[j] = lo[j];
      this.upper[j] = 0;
    } else if (hi[j] < Infinity) {
      this.val[j] = hi[j];
      this.upper[j] = 1;
    } else {
      this.val[j] = 0;
      this.upper[j] = 0;
    }
  }

  slackRest() {
    const { n, m, lo, hi } = this.sys;
    return Array.from({ length: m }, (_, i) => (lo[n + i] > -Infinity ? lo[n + i] : hi[n + i] < Infinity ? hi[n + i] : 0));
  }

  work(units) {
    this.budget.charge(units);
  }

  duals(cost) {
    const w = new Float64Array(this.sys.m);
    for (let p = 0; p < this.sys.m; p++) w[p] = cost[this.head[p]];
    return this.factor.btran(w);
  }

  reduced(cost, upto, y = this.duals(cost)) {
    const d = new Float64Array(upto);
    for (let j = 0; j < upto; j++) if (this.pos[j] < 0) d[j] = cost[j] - this.sys.dot(j, y);
    return d;
  }

  price(d, w, upto) {
    const { lo, hi } = this.sys;
    let best = -1;
    let size = 0;
    for (let j = 0; j < upto; j++) {
      if (this.pos[j] >= 0) continue;
      const dj = d[j];
      const free = lo[j] === -Infinity && hi[j] === Infinity;
      const attractive = free ? Math.abs(dj) > OPT_TOL : this.upper[j] ? dj > OPT_TOL : dj < -OPT_TOL;
      if (!attractive) continue;
      if (this.bland) return { j, dir: dj < 0 ? 1 : -1 };
      const score = (dj * dj) / w[j];
      if (score > size) {
        size = score;
        best = j;
      }
    }
    return best < 0 ? null : { j: best, dir: d[best] < 0 ? 1 : -1 };
  }

  pivotRow(row, e, d, w, upto, alpha, unit) {
    unit.fill(0);
    unit[row] = 1;
    const rho = this.factor.btran(unit);
    const ar = alpha[row];
    const theta = d[e] / ar;
    const we = w[e];
    const leaving = this.head[row];
    for (let j = 0; j < upto; j++) {
      if (this.pos[j] >= 0) continue;
      const arj = this.sys.dot(j, rho);
      d[j] -= theta * arj;
      const ratio = arj / ar;
      const grown = ratio * ratio * we;
      if (grown > w[j]) w[j] = grown;
    }
    if (leaving < upto) {
      d[leaving] = -theta;
      w[leaving] = Math.max(we / (ar * ar), 1);
    }
  }

  blocking(alpha, dir) {
    const { lo, hi, m } = this.sys;
    const room = p => (dir * alpha[p] > 0 ? this.beta[p] - lo[this.head[p]] : hi[this.head[p]] - this.beta[p]);
    let limit = Infinity;
    for (let p = 0; p < m; p++) {
      const r = room(p);
      if (Math.abs(alpha[p]) > PIVOT_TOL && Number.isFinite(r)) limit = Math.min(limit, (Math.max(r, 0) + FEAS_TOL) / Math.abs(alpha[p]));
    }
    let row = -1;
    let size = 0;
    let exact = 0;
    for (let p = 0; p < m; p++) {
      const r = room(p);
      const mag = Math.abs(alpha[p]);
      if (mag <= PIVOT_TOL || !Number.isFinite(r)) continue;
      const step = Math.max(r, 0) / mag;
      if (step > limit) continue;
      if (mag > size || (this.bland && row >= 0 && this.head[p] < this.head[row])) {
        size = mag;
        row = p;
        exact = step;
      }
    }
    return row < 0 ? null : { row, step: exact, falling: dir * alpha[row] > 0 };
  }

  advance(alpha, dir, step) {
    if (step === 0) return;
    for (let p = 0; p < this.sys.m; p++) if (alpha[p] !== 0) this.beta[p] -= dir * step * alpha[p];
  }

  swap(row, e, value, leavesAt) {
    const leaving = this.head[row];
    this.pos[leaving] = -1;
    this.val[leaving] = leavesAt.bound;
    this.upper[leaving] = leavesAt.upper;
    this.head[row] = e;
    this.pos[e] = row;
    this.beta[row] = value;
  }

  refactor() {
    this.factor = new Factor(this.sys, this.head);
    if (!this.factor.ok) return false;
    const { n, cols } = this.sys;
    const rest = Float64Array.from(this.sys.b);
    for (let j = 0; j < this.sys.total; j++) {
      if (this.pos[j] >= 0 || this.val[j] === 0) continue;
      if (j < n) for (let t = cols.start[j]; t < cols.start[j + 1]; t++) rest[cols.index[t]] -= cols.value[t] * this.val[j];
      else rest[this.sys.unitRow(j)] -= this.sys.unitSign(j) * this.val[j];
    }
    const beta = this.factor.ftran(rest);
    this.beta.set(beta);
    return this.residual() <= RESIDUAL_TOL;
  }

  residual() {
    const { n, m, cols } = this.sys;
    const total = Float64Array.from(this.sys.b);
    const add = (j, v) => {
      if (v === 0) return;
      if (j < n) for (let t = cols.start[j]; t < cols.start[j + 1]; t++) total[cols.index[t]] -= cols.value[t] * v;
      else total[this.sys.unitRow(j)] -= this.sys.unitSign(j) * v;
    };
    for (let j = 0; j < this.sys.total; j++) add(j, this.pos[j] >= 0 ? this.beta[this.pos[j]] : this.val[j]);
    let worst = 0;
    let scale = 1;
    for (let i = 0; i < m; i++) {
      worst = Math.max(worst, Math.abs(total[i]));
      scale = Math.max(scale, Math.abs(this.sys.b[i]));
    }
    return worst / scale;
  }

  run(cost, upto) {
    const { m } = this.sys;
    const column = new Float64Array(m);
    const unit = new Float64Array(m);
    let d = this.reduced(cost, upto);
    let w = new Float64Array(upto).fill(1);
    for (;;) {
      if (this.budget.exhausted) return { status: 'limit', reason: 'budget' };
      let pick = this.price(d, w, upto);
      this.work(this.sys.cols.start[this.sys.n] + this.factor.k * this.factor.k + m);
      if (!pick) {
        const y = this.duals(cost);
        d = this.reduced(cost, upto, y);
        pick = this.price(d, w, upto);
        if (!pick) return { status: 'optimal', y };
      }
      const { j: e, dir } = pick;
      const alpha = this.factor.ftran(this.sys.column(e, column));
      const hit = this.blocking(alpha, dir);
      const span = this.sys.hi[e] - this.sys.lo[e];
      const finiteSpan = Number.isFinite(span);
      if (!hit && !finiteSpan) return { status: 'unbounded', e, dir, alpha };
      this.iterations++;
      if (finiteSpan && (!hit || span <= hit.step)) {
        this.advance(alpha, dir, span);
        this.upper[e] = this.upper[e] ? 0 : 1;
        this.val[e] = this.upper[e] ? this.sys.hi[e] : this.sys.lo[e];
        this.stall = 0;
        continue;
      }
      this.advance(alpha, dir, hit.step);
      const moved = this.val[e] + dir * hit.step;
      const h = this.head[hit.row];
      this.pivotRow(hit.row, e, d, w, upto, alpha, unit);
      this.swap(hit.row, e, moved, hit.falling ? { bound: this.sys.lo[h], upper: 0 } : { bound: this.sys.hi[h], upper: 1 });
      this.factor.update(hit.row, alpha);
      this.stall = hit.step <= 1e-12 ? this.stall + 1 : 0;
      this.bland = this.stall > this.stallLimit;
      if (this.factor.etas.length >= REFACTOR_EVERY) {
        if (!this.refactor()) return { status: 'limit', reason: 'numerics' };
        d = this.reduced(cost, upto);
      }
    }
  }

  infeasibility() {
    let total = 0;
    for (let p = 0; p < this.sys.m; p++) if (this.head[p] >= this.sys.n + this.sys.m) total += this.beta[p];
    return total;
  }

  retire() {
    const { n, m } = this.sys;
    for (let p = 0; p < m; p++) {
      const a = this.head[p];
      if (a < n + m) continue;
      const slack = n + this.sys.unitRow(a);
      this.pos[a] = -1;
      this.val[a] = 0;
      this.head[p] = slack;
      this.pos[slack] = p;
    }
    for (let i = 0; i < m; i++) {
      this.sys.lo[n + m + i] = 0;
      this.sys.hi[n + m + i] = 0;
    }
  }

  point() {
    const { n } = this.sys;
    const x = new Float64Array(n);
    for (let j = 0; j < n; j++) x[j] = this.pos[j] >= 0 ? this.beta[this.pos[j]] : this.val[j];
    return x;
  }

  basis() {
    const { n, m } = this.sys;
    return { head: Array.from(this.head), atUpper: Array.from({ length: n + m }, (_, j) => this.pos[j] < 0 && this.upper[j] === 1) };
  }
}

function scaled(problem) {
  const scale = problem.rows.map(r => {
    let big = 0;
    for (let j = 0; j < problem.n; j++) big = Math.max(big, Math.abs(r.a[j]));
    return big > 0 ? 1 / big : 1;
  });
  const rows = problem.rows.map((r, i) => ({ a: Array.from(r.a, v => v * scale[i]), op: r.op, b: r.b * scale[i] }));
  return { scale, problem: { ...problem, rows } };
}

export function solveRevised(raw) {
  const { scale, problem } = scaled(raw);
  const { n, rows, c } = problem;
  const sys = new System(problem);
  const { m } = sys;
  const S = new Search(sys, problem.budget, problem.stall ?? STALL_LIMIT);
  const original = y => (y === null ? null : Float64Array.from(y, (v, i) => v * scale[i]));
  const tolerance = problem.feas ?? DEFAULT_FEAS;
  if (!S.factor.ok) return outcome('limit', { reason: 'numerics' });
  if (S.arts > 0) {
    const cost1 = new Float64Array(sys.total);
    for (let i = 0; i < m; i++) cost1[n + m + i] = 1;
    const out = S.run(cost1, n + m);
    if (out.status !== 'optimal') return outcome('limit', { reason: out.reason ?? 'numerics' });
    const size = 1 + Math.max(0, ...rows.map(r => Math.abs(r.b)));
    if (S.infeasibility() > Math.max(tolerance, 1e-9) * size) return outcome('infeasible', { farkas: original(out.y) });
    S.retire();
    if (!S.refactor()) return outcome('limit', { reason: 'numerics' });
  }
  const cost2 = new Float64Array(sys.total);
  for (let j = 0; j < n; j++) cost2[j] = c[j];
  const out = S.run(cost2, n + m);
  if (out.status === 'limit') return outcome('limit', { reason: out.reason });
  if (!S.refactor()) return outcome('limit', { reason: 'numerics' });
  const x = S.point();
  if (out.status === 'unbounded') {
    const ray = new Float64Array(n);
    if (out.e < n) ray[out.e] = out.dir;
    S.head.forEach((h, p) => {
      if (h < n) ray[h] = -out.dir * out.alpha[p];
    });
    return outcome('unbounded', { x, ray, basis: S.basis() });
  }
  const y = S.duals(cost2);
  const d = new Float64Array(n);
  for (let j = 0; j < n; j++) d[j] = S.pos[j] >= 0 ? 0 : cost2[j] - sys.dot(j, y);
  let f = 0;
  for (let j = 0; j < n; j++) f += c[j] * x[j];
  return outcome('optimal', { x, f, y: original(y), d, basis: S.basis(), iterations: S.iterations });
}
