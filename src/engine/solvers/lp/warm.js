const EPS = 1e-9;
const AGE = 40;
const CLEAR = 1e-6;
const CLOSE = 1e-7;

export function compact(T, B, z, cols, n) {
  const w = z.length - 1;
  const cut = r => {
    const out = new Float64Array(cols + 1);
    out.set(r.subarray(0, cols));
    out[cols] = r[w];
    return out;
  };
  return { T: T.map(cut), B: B.map(k => (k < cols ? k : -1)), z: cut(z), cols, n, age: 0 };
}

export const weightOf = state => (state.T.length + 1) * (state.cols + 1);

function widen(r, cols) {
  const out = new Float64Array(cols + 2);
  out.set(r.subarray(0, cols));
  out[cols + 1] = r[cols];
  return out;
}

export function branchFrom(state, j, op, v, form, W) {
  if (state.age >= AGE) return null;
  const { n, cols } = state;
  const w = cols + 1;
  const T = state.T.map(r => widen(r, cols));
  const z = widen(state.z, cols);
  const B = state.B.slice();
  const sign = op === '<' ? 1 : -1;
  const row = new Float64Array(w + 1);
  row[j] = sign;
  row[n + j] = -sign;
  row[cols] = 1;
  row[w] = sign * v;
  T.forEach((r, i) => {
    const f = B[i] < 0 ? 0 : row[B[i]];
    if (f) for (let k = 0; k <= w; k++) row[k] -= f * r[k];
  });
  T.push(row);
  B.push(cols);
  const m = T.length;
  W.work += m * w;
  for (let turn = 0; turn < AGE; turn++) {
    if (W.work > (W.limit ?? Infinity)) {
      W.stopped ??= 'simplex';
      return null;
    }
    let l = -1;
    let least = -EPS;
    for (let i = 0; i < m; i++) if (T[i][w] < least) {
      least = T[i][w];
      l = i;
    }
    if (l < 0) return answer({ T, B, z, cols: w, n, age: state.age + turn + 1 }, form, j, op, v);
    if (B[l] < 0) return null;
    const r = T[l];
    let e = -1;
    let best = Infinity;
    for (let k = 0; k < w; k++) {
      if (r[k] >= -EPS) continue;
      const q = Math.max(z[k], 0) / -r[k];
      if (q < best - 1e-12) {
        best = q;
        e = k;
      }
    }
    if (e < 0) return least < -CLEAR ? { status: 'infeasible' } : null;
    const p = r[e];
    for (let k = 0; k <= w; k++) r[k] /= p;
    const clear = other => {
      const f = other[e];
      if (f) for (let k = 0; k <= w; k++) other[k] -= f * r[k];
    };
    for (let i = 0; i < m; i++) if (i !== l) clear(T[i]);
    clear(z);
    B[l] = e;
    W.work += m * w;
  }
  return null;
}

function answer(state, form, j, op, v) {
  const { T, B, z, cols, n } = state;
  const x = Array(n).fill(0);
  B.forEach((k, i) => {
    if (k >= 0 && k < n) x[k] += T[i][cols];
    else if (k >= n && k < 2 * n) x[k - n] -= T[i][cols];
  });
  const past = (o, d) => (o === '=' ? Math.abs(d) : o === '<' ? d : -d);
  if (past(op, x[j] - v) > CLOSE * (1 + Math.abs(v))) return null;
  for (let i = 0; i < form.A.length; i++) {
    let s = -form.b[i];
    for (let k = 0; k < n; k++) s += form.A[i][k] * x[k];
    if (!(past(form.ops[i], s) <= CLOSE * (1 + Math.abs(form.b[i])))) return null;
  }
  let f = 0;
  for (let k = 0; k < n; k++) f += form.c[k] * x[k];
  if (!(Math.abs(f + z[cols]) <= CLOSE * (1 + Math.abs(f)))) return null;
  for (let k = 0; k < cols; k++) if (z[k] < -CLOSE) return null;
  return { status: 'optimal', x, f, basis: null, state };
}
