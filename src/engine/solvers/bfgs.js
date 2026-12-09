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
  let H = eye(), fx = F(x), g = slope(x);
  for (let it = 0; it < maxIt; it++) {
    let d = H.map(r => -dot(r, g)), sl = dot(d, g);
    if (!(sl < 0)) { H = eye(); d = g.map(v => -v); sl = -dot(g, g); }
    if (!(-sl > 1e-20)) break;
    let a = 1, xn, fn;
    for (;;) { xn = x.map((v, i) => v + a * d[i]); fn = F(xn); if (fn <= fx + 1e-4 * a * sl) break; a *= .5; if (a < 1e-13) return x; }
    if (xn.some(v => Math.abs(v) > lim)) return xn;
    const gn = slope(xn), s = xn.map((v, i) => v - x[i]), y = gn.map((v, i) => v - g[i]), sy = dot(s, y);
    if (sy > 1e-16) { const Hy = H.map(r => dot(r, y)), k = (sy + dot(y, Hy)) / (sy * sy); for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) H[i][j] += k * s[i] * s[j] - (Hy[i] * s[j] + s[i] * Hy[j]) / sy; }
    const tiny = Math.abs(fx - fn) <= 1e-15 * (1 + Math.abs(fx));
    x = xn; fx = fn; g = gn;
    if (tiny) break;
  }
  return x;
}

