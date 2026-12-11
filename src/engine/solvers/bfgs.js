import { dot } from '../num/linalg.js';

function grad(F, x) {
  const g = [];
  for (let i = 0; i < x.length; i++) { const h = 1e-6 * Math.max(1, Math.abs(x[i])), a = x.slice(), b = x.slice(); a[i] += h; b[i] -= h; g.push((F(a) - F(b)) / (2 * h)); }
  return g;
}

export function bfgs(F, x, maxIt, lim, G = null) {
  const slope = z => {
    const e = G ? G(z) : null;
    return e && e.every(isFinite) ? e : grad(F, z);
  };
  const n = x.length, eye = () => x.map((_, i) => x.map((_, j) => +(i === j)));
  let H = eye(), plain = true, fx = F(x), g = slope(x);
  for (let it = 0; it < maxIt; it++) {
    let d = H.map(r => -dot(r, g)), sl = dot(d, g);
    if (!(sl < 0)) { H = eye(); plain = true; d = g.map(v => -v); sl = -dot(g, g); }
    if (!(-sl > 1e-20)) break;
    let a = 1, xn, fn, gn, retried = false;
    for (;;) {
      xn = x.map((v, i) => v + a * d[i]); fn = F(xn);
      if (fn <= fx + 1e-4 * a * sl) { gn = slope(xn); if (gn.every(isFinite)) break; }
      a *= .5;
      if (G && a < 1e-4 && !plain && !retried) { retried = true; H = eye(); plain = true; d = g.map(v => -v); sl = -dot(g, g); a = 1; continue; }
      if (a < 1e-13) return x;
    }
    if (G && a === 1) for (let k = 0; k < 60; k++) {
      const xt = x.map((v, i) => v + 2 * a * d[i]), ft = F(xt);
      if (!(ft <= fx + 1e-4 * 2 * a * sl && ft < fn)) break;
      const gt = slope(xt);
      if (!gt.every(isFinite)) break;
      a *= 2; xn = xt; fn = ft; gn = gt;
      if (xn.some(v => Math.abs(v) > lim)) return xn;
    }
    if (xn.some(v => Math.abs(v) > lim)) return xn;
    const s = xn.map((v, i) => v - x[i]), y = gn.map((v, i) => v - g[i]), sy = dot(s, y);
    if (sy > 1e-16) { plain = false; const Hy = H.map(r => dot(r, y)), k = (sy + dot(y, Hy)) / (sy * sy); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i][j] += k * s[i] * s[j] - (Hy[i] * s[j] + s[i] * Hy[j]) / sy; }
    const tiny = Math.abs(fx - fn) <= 1e-15 * (1 + Math.abs(fx));
    x = xn; fx = fn; g = gn;
    if (tiny) break;
  }
  return x;
}

