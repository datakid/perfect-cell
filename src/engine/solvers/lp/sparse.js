const TINY = 1e-12;
const PIVOT = 1e-8;
const SLACK = 1e-9;
const REFRESH = 90;

export const LARGE_ROWS = 1500;
export const LARGE_UNKNOWNS = 400;

export function solveSparse(A, ops, b, c, feas = 1e-7) {
  const n = c.length;
  const cols = [];
  const column = (a, sign, cost) => {
    const idx = [], val = [];
    for (let j = 0; j < n; j++) if (a[j] !== 0) { idx.push(j); val.push(sign * a[j]); }
    if (idx.length) cols.push({ idx: Int32Array.from(idx), val: Float64Array.from(val), cost, art: false });
  };
  A.forEach((a, i) => {
    if (ops[i] !== '<') column(a, 1, -b[i]);
    if (ops[i] !== '>') column(a, -1, b[i]);
  });
  const head = new Int32Array(n).fill(-1);
  cols.forEach((col, k) => {
    const j = col.idx[0];
    if (col.idx.length === 1 && head[j] < 0 && col.val[0] * c[j] > 0) head[j] = k;
  });
  for (let j = 0; j < n; j++) {
    if (head[j] >= 0) continue;
    head[j] = cols.length;
    cols.push({ idx: Int32Array.of(j), val: Float64Array.of(c[j] < 0 ? -1 : 1), cost: 0, art: true });
  }
  const m = cols.length;
  const basic = new Uint8Array(m);
  const weight = new Float64Array(m).fill(1);
  const xB = new Float64Array(n);
  let etas = [];
  const push = (v, r) => {
    const idx = [], val = [];
    for (let i = 0; i < n; i++) if (i !== r && Math.abs(v[i]) > TINY) { idx.push(i); val.push(v[i]); }
    if (idx.length || v[r] !== 1) etas.push({ r, piv: v[r], idx: Int32Array.from(idx), val: Float64Array.from(val) });
  };
  const ftran = v => {
    for (let e = 0; e < etas.length; e++) {
      const { r, piv, idx, val } = etas[e];
      if (v[r] === 0) continue;
      const t = v[r] / piv;
      v[r] = t;
      for (let k = 0; k < idx.length; k++) v[idx[k]] -= val[k] * t;
    }
    return v;
  };
  const btran = v => {
    for (let e = etas.length - 1; e >= 0; e--) {
      const { r, piv, idx, val } = etas[e];
      let s = v[r];
      for (let k = 0; k < idx.length; k++) s -= val[k] * v[idx[k]];
      v[r] = s / piv;
    }
    return v;
  };
  const dense = k => {
    const v = new Float64Array(n), { idx, val } = cols[k];
    for (let t = 0; t < idx.length; t++) v[idx[t]] = val[t];
    return v;
  };
  const dot = (v, col) => {
    let s = 0;
    for (let t = 0; t < col.idx.length; t++) s += v[col.idx[t]] * col.val[t];
    return s;
  };
  let seed = 7;
  const noise = () => 1e-9 * (1 + (seed = (seed * 16807) % 2147483647) / 2147483647);
  const shift = new Float64Array(n);
  const refresh = () => {
    const order = Array.from(head).sort((i, j) => cols[i].idx.length - cols[j].idx.length);
    const used = new Uint8Array(n);
    etas = [];
    for (const k of order) {
      const v = ftran(dense(k));
      let r = -1;
      for (let i = 0; i < n; i++) if (!used[i] && (r < 0 || Math.abs(v[i]) > Math.abs(v[r]))) r = i;
      if (!(Math.abs(v[r]) > 1e-11)) return false;
      used[r] = 1;
      push(v, r);
      head[r] = k;
    }
    xB.set(ftran(Float64Array.from(c, (w, j) => w + shift[j])));
    return true;
  };
  head.forEach(k => { basic[k] = 1; });
  if (!refresh()) return null;
  for (let r = 0; r < n; r++) {
    const extra = noise();
    xB[r] += extra;
    const { idx, val } = cols[head[r]];
    for (let t = 0; t < idx.length; t++) shift[idx[t]] += extra * val[t];
  }
  const limit = 20 * (n + A.length);
  let phase = head.some(k => cols[k].art) ? 1 : 2;
  let pi = null, since = 0;
  for (let it = 0; it < limit; it++) {
    const cost = col => (phase === 1 ? (col.art ? 1 : 0) : col.cost);
    pi = btran(Float64Array.from(head, k => cost(cols[k])));
    let q = -1, best = 0;
    for (let k = 0; k < m; k++) {
      if (basic[k] || cols[k].art) continue;
      const d = cost(cols[k]) - dot(pi, cols[k]);
      if (d < -SLACK && d * d > best * weight[k]) { best = d * d / weight[k]; q = k; }
    }
    if (q < 0) {
      if (phase === 2) break;
      if (head.some((k, r) => cols[k].art && Math.abs(xB[r]) > 1e-6)) return null;
      phase = 2;
      weight.fill(1);
      continue;
    }
    const alpha = ftran(dense(q));
    const stuck = r => phase === 2 && cols[head[r]].art && alpha[r] < -PIVOT;
    let top = Infinity;
    for (let r = 0; r < n; r++) {
      if (alpha[r] > PIVOT) top = Math.min(top, (Math.max(xB[r], 0) + 1e-9) / alpha[r]);
      else if (stuck(r)) top = 0;
    }
    if (top === Infinity) return null;
    let out = -1;
    for (let r = 0; r < n; r++) {
      const fits = stuck(r) || (alpha[r] > PIVOT && Math.max(xB[r], 0) / alpha[r] <= top);
      if (fits && (out < 0 || Math.abs(alpha[r]) > Math.abs(alpha[out]))) out = r;
    }
    if (out < 0) return null;
    const step = stuck(out) ? 0 : Math.max(xB[out], 0) / alpha[out];
    const rho = new Float64Array(n);
    rho[out] = 1;
    btran(rho);
    for (let k = 0; k < m; k++) {
      if (basic[k] || k === q) continue;
      const ratio = dot(rho, cols[k]) / alpha[out];
      if (ratio !== 0) weight[k] = Math.max(weight[k], ratio * ratio * weight[q]);
    }
    weight[head[out]] = Math.max(1, weight[q] / (alpha[out] * alpha[out]));
    for (let r = 0; r < n; r++) xB[r] -= step * alpha[r];
    xB[out] = step;
    basic[head[out]] = 0;
    basic[q] = 1;
    head[out] = q;
    push(alpha, out);
    if (++since >= REFRESH) {
      since = 0;
      if (!refresh()) return null;
    }
  }
  shift.fill(0);
  if (!refresh()) return null;
  if (xB.some((v, r) => v < -1e-6 || (cols[head[r]].art && Math.abs(v) > 1e-6))) return null;
  pi = btran(Float64Array.from(head, k => cols[k].cost));
  const x = Array.from(pi, v => (v === 0 ? 0 : -v));
  let scale = 1;
  for (const v of b) scale = Math.max(scale, 1 + Math.abs(v));
  const room = Math.max(feas, 1e-9) * scale;
  for (let i = 0; i < A.length; i++) {
    let s = -b[i];
    for (let j = 0; j < n; j++) s += A[i][j] * x[j];
    if ((ops[i] !== '>' && s > room) || (ops[i] !== '<' && s < -room)) return null;
  }
  return { status: 'optimal', x, f: x.reduce((s, v, j) => s + c[j] * v, 0), basis: null };
}
