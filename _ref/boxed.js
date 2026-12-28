const DROP = 1e-9;
const WEAK = 1e-7;
const FEAS = 1e-9;
const REFRESH = 150;
const LOWER = 1;
const UPPER = -1;
const FIXED = 0;
const LOOSE = 2;

export const BOXED_SIZE = 100000;
export const BOXED_FROM = 10000;

export function sparseForm(M) {
  const n = M.unk.length;
  const index = new Map(M.unk.map((slot, j) => [slot, j]));
  const acc = new Float64Array(n);
  const seen = new Uint8Array(n);
  let used = [];
  let constant = 0;
  const put = (j, v) => {
    if (!seen[j]) {
      seen[j] = 1;
      used.push(j);
    }
    acc[j] += v;
  };
  const add = (node, k) => {
    let at = node;
    for (;;) {
      if (at.t === 'add' || at.t === 'sub') {
        add(at.b, at.t === 'add' ? k : -k);
        at = at.a;
      } else if (at.t === 'num') {
        constant += k * at.v;
        return;
      } else if (at.t === 'var' && index.has(at.slot)) {
        put(index.get(at.slot), k);
        return;
      } else if (at.t === 'mul' && at.a.t === 'num') {
        k *= at.a.v;
        at = at.b;
      } else {
        const f = M.affine(at);
        constant += k * f.c0;
        for (const [j, v] of f.coef) put(j, k * v);
        return;
      }
    }
  };
  const take = () => {
    const idx = used.filter(j => acc[j] !== 0).sort((a, b) => a - b);
    const val = idx.map(j => acc[j]);
    const c0 = constant;
    for (const j of used) {
      acc[j] = 0;
      seen[j] = 0;
    }
    used = [];
    constant = 0;
    return { idx, val, c0 };
  };
  const rows = M.cons.map(k => {
    add(k.la, 1);
    add(k.ra, -1);
    const f = take();
    let big = 0;
    for (const v of f.val) big = Math.max(big, Math.abs(v));
    const s = big || 1;
    return { idx: f.idx, val: f.val.map(v => v / s), op: k.op, b: -f.c0 / s };
  });
  const c = new Float64Array(n);
  if (M.obj) {
    add(M.obj.ast, 1);
    const f = take();
    let big = 0;
    for (const v of f.val) big = Math.max(big, Math.abs(v));
    f.idx.forEach((j, t) => { c[j] = M.obj.sign * f.val[t] / (big || 1); });
  }
  const finite = rows.every(r => Number.isFinite(r.b) && r.val.every(Number.isFinite)) && c.every(Number.isFinite);
  return finite ? { n, rows, c } : null;
}

export function boxOf({ n, rows }) {
  const lo = new Float64Array(n).fill(-Infinity);
  const hi = new Float64Array(n).fill(Infinity);
  const loRow = new Int32Array(n).fill(-1);
  const hiRow = new Int32Array(n).fill(-1);
  const wide = [];
  let broken = false;
  rows.forEach((r, i) => {
    if (!r.idx.length) {
      const tol = FEAS * (1 + Math.abs(r.b));
      if ((r.op !== '>' && r.b < -tol) || (r.op !== '<' && r.b > tol)) broken = true;
      return;
    }
    if (r.idx.length > 1) {
      wide.push(i);
      return;
    }
    const j = r.idx[0];
    const v = r.b / r.val[0];
    const up = r.op === '=' || (r.op === '<') === (r.val[0] > 0);
    const down = r.op === '=' || !up;
    if (up && v < hi[j]) {
      hi[j] = v;
      hiRow[j] = i;
    }
    if (down && v > lo[j]) {
      lo[j] = v;
      loRow[j] = i;
    }
  });
  return { lo, hi, loRow, hiRow, wide, broken };
}

const nothing = (status, iterations = 0) => ({ status, x: null, f: null, basis: null, iterations });

export function solveBoxed(form, box = boxOf(form)) {
  const { n, rows, c } = form;
  const { wide } = box;
  const m = wide.length;
  const total = n + m;
  if (box.broken) return nothing('infeasible');
  const low = new Float64Array(total).fill(-Infinity);
  const high = new Float64Array(total).fill(Infinity);
  for (let j = 0; j < n; j++) {
    low[j] = box.lo[j];
    high[j] = box.hi[j];
    if (low[j] > high[j] + FEAS * (1 + Math.abs(high[j]))) return nothing('infeasible');
  }
  let size = 0;
  for (const i of wide) size += rows[i].idx.length;
  const start = new Int32Array(m + 1);
  const index = new Int32Array(size);
  const value = new Float64Array(size);
  let fill = 0;
  wide.forEach((i, k) => {
    const r = rows[i];
    for (let t = 0; t < r.idx.length; t++) {
      index[fill] = r.idx[t];
      value[fill++] = r.val[t];
    }
    start[k + 1] = fill;
    if (r.op !== '<') low[n + k] = r.b;
    if (r.op !== '>') high[n + k] = r.b;
  });
  const act = new Int32Array(n);
  const side = new Int8Array(n);
  const where = new Int32Array(total).fill(-1);
  const y = Float64Array.from(c);
  const W = new Float64Array(n * n);
  const x = new Float64Array(n);
  const ax = new Float64Array(m);
  const weight = new Float64Array(total).fill(1);
  const bound = p => (side[p] === LOOSE ? 0 : side[p] === UPPER ? high[act[p]] : low[act[p]]);
  for (let j = 0; j < n; j++) {
    const below = low[j] > -Infinity;
    const above = high[j] < Infinity;
    if ((c[j] > 0 && !below) || (c[j] < 0 && !above)) return nothing('open');
    act[j] = j;
    where[j] = j;
    W[j * n + j] = 1;
    side[j] = below && above && low[j] >= high[j] ? FIXED : c[j] > 0 ? LOWER : c[j] < 0 ? UPPER : below ? LOWER : above ? UPPER : LOOSE;
    x[j] = bound(j);
  }
  for (let k = 0; k < m; k++) {
    let w = 0;
    for (let t = start[k]; t < start[k + 1]; t++) w += value[t] * value[t];
    weight[n + k] = w;
  }
  const activity = () => {
    for (let k = 0; k < m; k++) {
      let s = 0;
      for (let t = start[k]; t < start[k + 1]; t++) s += value[t] * x[index[t]];
      ax[k] = s;
    }
  };
  const gap = new Float64Array(n);
  const refine = () => {
    let worst = 0;
    for (let p = 0; p < n; p++) {
      const a = act[p];
      if (a < n) {
        x[a] = bound(p);
        gap[p] = 0;
      }
    }
    activity();
    for (let p = 0; p < n; p++) {
      const a = act[p];
      if (a < n) continue;
      const h = bound(p);
      gap[p] = h - ax[a - n];
      worst = Math.max(worst, Math.abs(gap[p]) / (1 + Math.abs(h)));
    }
    if (worst > 0) {
      for (let j = 0; j < n; j++) {
        if (where[j] >= 0) continue;
        let s = 0;
        for (let p = 0, o = j * n; p < n; p++) s += W[o + p] * gap[p];
        x[j] += s;
      }
      activity();
    }
    const miss = Float64Array.from(c);
    for (let p = 0; p < n; p++) {
      const a = act[p];
      if (a < n) miss[a] -= y[p];
      else for (let t = start[a - n]; t < start[a - n + 1]; t++) miss[index[t]] -= value[t] * y[p];
    }
    for (let j = 0; j < n; j++) {
      const v = miss[j];
      if (v === 0) continue;
      for (let p = 0, o = j * n; p < n; p++) y[p] += v * W[o + p];
    }
    return worst;
  };
  activity();
  const beta = new Float64Array(n);
  const dir = new Float64Array(n);
  const tau = new Float64Array(n);
  const dx = new Float64Array(n);
  const nz = new Int32Array(n);
  const cand = new Int32Array(n);
  const pace = new Float64Array(n);
  const limit = 20 * total + 1000;
  let since = 0;
  let settled = 0;
  for (let it = 0; it < limit; it++) {
    if (++since > REFRESH) {
      since = 0;
      if (refine() > 1e-5) return nothing('limit', it);
    }
    let q = -1;
    let best = 0;
    let up = 1;
    for (let a = 0; a < total; a++) {
      if (where[a] >= 0) continue;
      const v = a < n ? x[a] : ax[a - n];
      const under = low[a] - v;
      const over = v - high[a];
      const miss = under > over ? under : over;
      if (miss <= FEAS * (1 + Math.abs(v))) continue;
      const score = miss * miss / weight[a];
      if (score > best) {
        best = score;
        q = a;
        up = under > over ? 1 : -1;
      }
    }
    if (q < 0) {
      if (settled < 3) {
        settled++;
        since = 0;
        refine();
        continue;
      }
      let f = 0;
      for (let p = 0; p < n; p++) if ((side[p] === LOWER || side[p] === UPPER) && side[p] * y[p] < -1e-8) return nothing('limit', it);
      for (let j = 0; j < n; j++) f += c[j] * x[j];
      let unique = true;
      for (let p = 0; p < n; p++) if (side[p] === LOOSE || (side[p] !== FIXED && Math.abs(y[p]) <= 1e-7)) unique = false;
      const tight = [];
      const cols = [];
      const free = new Set();
      for (let p = 0; p < n; p++) {
        const a = act[p];
        if (side[p] === LOOSE) free.add(a);
        else tight.push(a >= n ? wide[a - n] : side[p] === UPPER ? box.hiRow[a] : box.loRow[a]);
      }
      for (let j = 0; j < n; j++) if (!free.has(j)) cols.push(j);
      return { status: 'optimal', x: Array.from(x, v => (v === 0 ? 0 : v)), f, basis: tight.includes(-1) ? null : { tight, cols }, unique, iterations: it };
    }
    settled = 0;
    if (q < n) beta.set(W.subarray(q * n, q * n + n));
    else {
      beta.fill(0);
      for (let t = start[q - n]; t < start[q - n + 1]; t++) {
        const j = index[t];
        const v = value[t];
        const at = where[j];
        if (at >= 0) beta[at] += v;
        else for (let p = 0, o = j * n; p < n; p++) beta[p] += v * W[o + p];
      }
    }
    let need = up > 0 ? low[q] - (q < n ? x[q] : ax[q - n]) : (q < n ? x[q] : ax[q - n]) - high[q];
    let count = 0;
    let choices = 0;
    let norm = 0;
    let leave = -1;
    for (let p = 0; p < n; p++) {
      const v = beta[p];
      if (v === 0) continue;
      if (Math.abs(v) < 1e-13) {
        beta[p] = 0;
        continue;
      }
      nz[count++] = p;
      norm += v * v;
      if (side[p] === LOOSE) {
        if (Math.abs(v) > DROP && (leave < 0 || Math.abs(v) > Math.abs(beta[leave]))) leave = p;
      } else {
        const k = up * side[p] * v;
        if (k > DROP) {
          pace[p] = k;
          cand[choices++] = p;
        }
      }
    }
    dx.fill(0);
    let step = 0;
    while (leave < 0) {
      let top = Infinity;
      for (let t = 0; t < choices; t++) {
        const p = cand[t];
        top = Math.min(top, (Math.max(side[p] * y[p], 0) + 1e-10) / pace[p]);
      }
      if (top === Infinity) return nothing('infeasible', it);
      let pick = -1;
      for (let t = 0; t < choices; t++) {
        const p = cand[t];
        if (Math.max(side[p] * y[p], 0) / pace[p] <= top && (pick < 0 || pace[p] > pace[cand[pick]])) pick = t;
      }
      const p = cand[pick];
      const width = high[act[p]] - low[act[p]];
      if (need - pace[p] * width > FEAS) {
        need -= pace[p] * width;
        const move = side[p] * width;
        for (let j = 0, o = p; j < n; j++, o += n) dx[j] += W[o] * move;
        side[p] = -side[p];
        cand[pick] = cand[--choices];
        continue;
      }
      leave = p;
      step = Math.max(side[p] * y[p], 0) / pace[p];
    }
    const pivot = beta[leave];
    if (Math.abs(pivot) < WEAK) return nothing('limit', it);
    const move = up * need / pivot;
    for (let j = 0, o = leave; j < n; j++, o += n) {
      const v = W[o];
      dir[j] = v;
      if (v !== 0) dx[j] += v * move;
    }
    const slide = up * step;
    if (slide !== 0) for (let t = 0; t < count; t++) y[nz[t]] -= slide * beta[nz[t]];
    y[leave] = slide;
    const full = count > n * 0.4;
    for (let j = 0; j < n; j++) {
      const at = where[j];
      if (at >= 0 && at !== leave) {
        tau[j] = beta[at];
        continue;
      }
      const o = j * n;
      const k = dir[j] / pivot;
      let s = 0;
      if (full) {
        for (let p = 0; p < n; p++) {
          const w = W[o + p];
          s += w * beta[p];
          W[o + p] = w - k * beta[p];
        }
      } else {
        for (let t = 0; t < count; t++) {
          const p = nz[t];
          const w = W[o + p];
          s += w * beta[p];
          W[o + p] = w - k * beta[p];
        }
      }
      W[o + leave] = k;
      tau[j] = s;
    }
    const grown = norm + 1;
    for (let j = 0; j < n; j++) {
      x[j] += dx[j];
      if (where[j] >= 0 || dir[j] === 0) continue;
      const k = dir[j] / pivot;
      weight[j] = Math.max(weight[j] - 2 * k * tau[j] + k * k * grown, k * k, 1e-8);
    }
    for (let i = 0; i < m; i++) {
      let g = 0;
      let h = 0;
      let s = 0;
      for (let t = start[i]; t < start[i + 1]; t++) {
        const j = index[t];
        const v = value[t];
        g += v * dir[j];
        h += v * tau[j];
        s += v * dx[j];
      }
      ax[i] += s;
      if (g === 0) continue;
      const k = g / pivot;
      weight[n + i] = Math.max(weight[n + i] - 2 * k * h + k * k * grown, k * k, 1e-8);
    }
    const gone = act[leave];
    weight[gone] = Math.max(grown / (pivot * pivot) - 1, 1e-8);
    where[gone] = -1;
    where[q] = leave;
    act[leave] = q;
    side[leave] = low[q] === high[q] ? FIXED : up > 0 ? LOWER : UPPER;
    if (q < n) x[q] = bound(leave);
  }
  return nothing('limit', limit);
}
