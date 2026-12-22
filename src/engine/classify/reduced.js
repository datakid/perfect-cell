import { Q } from '../num/rational.js';

const MAX = 40;

function freeDirections(n, rows) {
  const basis = [];
  const pivots = [];
  for (const row of rows) {
    const a = row.slice();
    basis.forEach((b, i) => {
      const f = a[pivots[i]];
      if (Q.isZero(f)) return;
      for (let j = 0; j < n; j++) a[j] = Q.sub(a[j], Q.mul(f, b[j]));
    });
    const p = a.findIndex(v => !Q.isZero(v));
    if (p < 0) continue;
    const unit = a.map(v => Q.div(v, a[p]));
    basis.forEach((b, i) => {
      const f = b[p];
      if (!Q.isZero(f)) basis[i] = b.map((v, j) => Q.sub(v, Q.mul(f, unit[j])));
    });
    basis.push(unit);
    pivots.push(p);
  }
  const taken = new Set(pivots);
  return Array.from({ length: n }, (_, j) => j)
    .filter(j => !taken.has(j))
    .map(free => {
      const z = Array(n).fill(Q.from(0));
      z[free] = Q.from(1);
      basis.forEach((b, i) => {
        z[pivots[i]] = Q.neg(b[free]);
      });
      return z;
    });
}

const dot = (a, b) => a.reduce((s, v, i) => (Q.isZero(v) || Q.isZero(b[i]) ? s : Q.add(s, Q.mul(v, b[i]))), Q.from(0));

function semidefinite(A) {
  for (let k = 0; k < A.length; k++) {
    const d = A[k][k];
    const sign = Q.sign(d);
    if (sign < 0) return false;
    if (!sign) {
      if (A[k].slice(k).some(v => !Q.isZero(v))) return false;
      continue;
    }
    for (let i = k + 1; i < A.length; i++) {
      if (Q.isZero(A[i][k])) continue;
      const f = Q.div(A[i][k], d);
      for (let j = k + 1; j < A.length; j++) A[i][j] = Q.sub(A[i][j], Q.mul(f, A[k][j]));
    }
  }
  return true;
}

export function convexOnEqualities({ n, rows, H }) {
  if (n > MAX) return false;
  const Z = freeDirections(n, rows.filter(r => r.op === '=').map(r => r.a));
  const HZ = Z.map(z => H.map(row => dot(row, z)));
  return semidefinite(Z.map(a => HZ.map(b => dot(a, b))));
}
