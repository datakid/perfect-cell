import { rank } from '../../classify/classify.js';
import { compact } from './warm.js';

function probe(M, forms) {
  const n = M.unk.length, H = 1024, pts = [3, 5, 8].map(k => M.unk.map((_, i) => ((i + 1) * k * 7919 % 997) / 9.97 - 50));
  const fs = M.cons.map(k => E => k.l(E) - k.r(E));
  if (M.obj) fs.push(E => M.obj.f(E));
  const users = Array.from({ length: n }, () => []);
  forms.forEach((sides, k) => {
    const used = new Set();
    for (const f of sides) for (const j of f.coef.keys()) used.add(j);
    for (const j of used) users[j].push(k);
  });
  const at = x => { const E = M.run(x); return fs.map(f => f(E)); };
  const z = Array(n).fill(0), c = at(z), a = fs.map(() => Array(n).fill(0));
  if (!c.every(isFinite)) return null;
  for (let j = 0; j < n; j++) {
    if (!users[j].length) continue;
    z[j] = H; const up = M.run(z); z[j] = -H; const down = M.run(z); z[j] = 0;
    for (const k of users[j]) {
      const u = fs[k](up), d = fs[k](down);
      if (!isFinite(u) || !isFinite(d)) return null;
      a[k][j] = (u - d) / (2 * H);
    }
  }
  for (const p of pts) {
    const v = at(p);
    for (let k = 0; k < fs.length; k++) { let s = c[k], w = Math.abs(c[k]); for (let j = 0; j < n; j++) { s += a[k][j] * p[j]; w += Math.abs(a[k][j] * p[j]); } if (!(Math.abs(v[k] - s) <= 1e-9 * (1 + w))) return null; }
  }
  const A = [], ops = [], b = [];
  M.cons.forEach((k, i) => {
    const s = Math.max(...a[i].map(Math.abs)) || 1;
    A.push(a[i].map(v => v / s)); ops.push(k.op); b.push(-c[i] / s);
  });
  let g = Array(n).fill(0);
  if (M.obj) { const q = a[M.cons.length], s = Math.max(...q.map(Math.abs)) || 1; g = q.map(v => M.obj.sign * v / s); }
  return { A, ops, b, c: g };
}

function exact(M, forms) {
  const n = M.unk.length;
  const dense = f => {
    const a = [];
    for (let j = 0; j < n; j++) a.push(f.coef.get(j) || 0);
    return a;
  };
  const A = [], ops = [], b = [];
  M.cons.forEach((k, i) => {
    const [L, R] = forms[i], l = dense(L), r = dense(R);
    const a = l.map((v, j) => v - r[j]), s = Math.max(...a.map(Math.abs)) || 1;
    A.push(a.map(v => v / s)); ops.push(k.op); b.push(-(L.c0 - R.c0) / s);
  });
  let c = Array(n).fill(0);
  if (M.obj) {
    const a = dense(forms[M.cons.length][0]), s = Math.max(...a.map(Math.abs)) || 1;
    c = a.map(v => M.obj.sign * v / s);
  }
  return { A, ops, b, c };
}

export function linear(M) {
  if (rank(M.classes.sheet) > rank('affine')) return null;
  const forms = M.cons.map(k => [M.affine(k.la), M.affine(k.ra)]);
  if (M.obj) forms.push([M.affine(M.obj.ast)]);
  const p = probe(M, forms);
  const q = p && agrees(M, forms, p.A, p.b, p.c) ? p : exact(M, forms);
  return [...q.A.flat(), ...q.b, ...q.c].every(Number.isFinite) ? q : null;
}

function agrees(M, forms, A, b, c) {
  const n = M.unk.length;
  const dense = f => {
    const a = [];
    for (let j = 0; j < n; j++) a.push(f.coef.get(j) || 0);
    return a;
  };
  for (let i = 0; i < M.cons.length; i++) {
    const [L, R] = forms[i], l = dense(L), r = dense(R);
    const a = l.map((v, j) => v - r[j]), c0 = L.c0 - R.c0, s = Math.max(...a.map(Math.abs)) || 1;
    for (let j = 0; j < n; j++) if (!(Math.abs(A[i][j] - a[j] / s) <= 1e-9)) return false;
    if (!(Math.abs(b[i] + c0 / s) <= 1e-9 * (1 + Math.abs(c0 / s)))) return false;
  }
  if (M.obj) {
    const q = dense(forms[M.cons.length][0]), s = Math.max(...q.map(Math.abs)) || 1;
    for (let j = 0; j < n; j++) if (!(Math.abs(c[j] - M.obj.sign * q[j] / s) <= 1e-9)) return false;
  }
  return true;
}

export function simplex(A, ops, b, c, feas = 1e-7, W = { work: 0 }, keep = false) {
  const m = A.length, n = c.length, EPS = 1e-9;
  let w = 2 * n;
  const sc = ops.map(o => o === '=' ? -1 : w++), a0 = w, T = [], B = [];
  w += m; W.work += m * w;
  for (let i = 0; i < m; i++) {
    const sg = b[i] < 0 || (b[i] === 0 && ops[i] === '>') ? -1 : 1, r = new Float64Array(w + 1);
    for (let j = 0; j < n; j++) { r[j] = sg * A[i][j]; r[n + j] = -r[j]; }
    if (sc[i] >= 0) r[sc[i]] = sg * (ops[i] === '<' ? 1 : -1);
    r[w] = sg * b[i];
    if (sc[i] >= 0 && r[sc[i]] > 0) B.push(sc[i]); else { r[a0 + i] = 1; B.push(a0 + i); }
    T.push(r);
  }
  const nz = new Int32Array(w + 1);
  const eliminate = (row, f, r, count) => {
    if (!Number.isFinite(f)) { for (let j = 0; j <= w; j++) row[j] -= f * r[j]; return; }
    for (let k = 0; k < count; k++) { const j = nz[k]; row[j] -= f * r[j]; }
  };
  const pivot = (l, e, z) => {
    const r = T[l], p = r[e];
    let count = 0;
    for (let j = 0; j <= w; j++) if (r[j] !== 0) { r[j] /= p; nz[count++] = j; }
    for (let i = 0; i < m; i++) if (i !== l) { const f = T[i][e]; if (f) eliminate(T[i], f, r, count); }
    const f = z[e]; if (f) eliminate(z, f, r, count);
    B[l] = e; W.work += m * w;
  };
  let entering = -1, costs = null;
  const run = cost => {
    const z = new Float64Array(w + 1);
    for (let j = 0; j <= w; j++) { let s = j < w ? cost[j] : 0; for (let i = 0; i < m; i++) s -= cost[B[i]] * T[i][j]; z[j] = s; }
    costs = z;
    for (let it = 0; it < 20000; it++) {
      if (W.work > (W.limit ?? Infinity)) { W.stopped ??= 'simplex'; return NaN; }
      let e = -1, l = -1, best = Infinity;
      for (let j = 0; j < a0; j++) if (z[j] < -EPS) { e = j; break; }
      if (e < 0) return -z[w];
      for (let i = 0; i < m; i++) if (T[i][e] > EPS) { const q = T[i][w] / T[i][e]; if (q < best - 1e-12 || (Math.abs(q - best) <= 1e-12 && B[i] < B[l])) { best = q; l = i; } }
      if (l < 0) { entering = e; return -Infinity; }
      pivot(l, e, z);
    }
    return NaN;
  };
  const p1 = run(new Float64Array(w).fill(1, a0));
  if (!isFinite(p1)) return null;
  if (p1 > Math.max(feas, 1e-9) * (1 + Math.max(0, ...b.map(Math.abs)))) return { status: 'infeasible', basis: farkasHint(B, sc, a0, n, m, A.map((_, i) => (b[i] < 0 || (b[i] === 0 && ops[i] === '>') ? -1 : 1))) };
  const z0 = new Float64Array(w + 1);
  for (let i = 0; i < m; i++) if (B[i] >= a0) { let e = -1; for (let j = 0; j < a0; j++) if (Math.abs(T[i][j]) > EPS) { e = j; break; } if (e >= 0) pivot(i, e, z0); }
  const c2 = new Float64Array(w);
  for (let j = 0; j < n; j++) { c2[j] = c[j]; c2[n + j] = -c[j]; }
  const f = run(c2), x = Array(n).fill(0);
  if (f !== f) return null;
  for (let i = 0; i < m; i++) { const k = B[i]; if (k < n) x[k] += T[i][w]; else if (k < 2 * n) x[k - n] -= T[i][w]; }
  const base = basisHint(B, sc, a0, n);
  const ray = f === -Infinity && base ? rayHint(entering, sc, n) : null;
  return { status: f === -Infinity ? 'unbounded' : 'optimal', x, f, basis: f === -Infinity ? (ray ? { ...base, ray } : null) : base, ...(keep && f !== -Infinity ? { state: compact(T, B, costs, a0, n) } : {}) };
}

function rayHint(e, sc, n) {
  if (e < 2 * n) return { col: e % n, sign: e < n ? 1 : -1 };
  const row = sc.indexOf(e);
  return row >= 0 ? { row } : null;
}

function farkasHint(B, sc, a0, n, m, sg) {
  const inBasis = new Set(B), tight = [], art = [], cols = new Set();
  for (let i = 0; i < m; i++) {
    if (inBasis.has(a0 + i)) art.push({ row: i, sign: sg[i] });
    else if (!inBasis.has(sc[i])) tight.push(i);
  }
  for (const k of B) {
    if (k < 2 * n) cols.add(k % n);
  }
  return tight.length === cols.size ? { tight, cols: [...cols], art } : null;
}

function basisHint(B, sc, a0, n) {
  const inBasis = new Set(B), tight = [], cols = new Set();
  for (let i = 0; i < sc.length; i++) if (!inBasis.has(sc[i])) tight.push(i);
  for (const k of B) {
    if (k < 2 * n) cols.add(k % n);
  }
  return tight.length === cols.size && !B.some(k => k >= a0) ? { tight, cols: [...cols] } : null;
}

