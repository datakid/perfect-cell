import { dot, linsolve } from '../num/linalg.js';

export function lm(R, x0, maxIt = 90, Jf = null) {
  let x = x0.slice(), r = R(x), c = dot(r, r), lam = 1e-3; const n = x.length;
  if (!isFinite(c)) return null;
  for (let it = 0; it < maxIt && c > 1e-26; it++) {
    let J = Jf ? Jf(x) : null;
    if (!J || !J.every(col => col.every(isFinite))) {
      J = [];
      for (let j = 0; j < n; j++) { const h = 1e-7 * Math.max(1, Math.abs(x[j])), xs = x.slice(); xs[j] += h; const rj = R(xs); J.push(r.map((v, i) => (rj[i] - v) / h)); }
    }
    const A = [], g = [];
    for (let a = 0; a < n; a++) { g.push(-dot(J[a], r)); A.push(J.map(Jb => dot(J[a], Jb))); }
    let moved = false;
    for (let k = 0; k < 14 && !moved; k++) {
      const d = linsolve(A.map((row, i) => row.map((v, j) => i === j ? v + lam * (v + 1e-12) : v)), g);
      if (d) { const xn = x.map((v, i) => v + d[i]), rn = R(xn), cn = dot(rn, rn); if (cn < c) { if ((c - cn) / c < 1e-15) it = maxIt; x = xn; r = rn; c = cn; lam = Math.max(lam / 5, 1e-12); moved = true; } }
      if (!moved) lam *= 6;
    }
    if (!moved) break;
  }
  return x;
}

