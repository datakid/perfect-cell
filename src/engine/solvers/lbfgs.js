import { dot } from '../num/linalg.js';

const MEMORY = 20;
const STALLED = 20;

function direction(g, pairs) {
  const d = g.map(v => -v), k = [];
  for (let i = pairs.length - 1; i >= 0; i--) {
    const { s, y, r } = pairs[i];
    k[i] = r * dot(s, d);
    for (let j = 0; j < d.length; j++) d[j] -= k[i] * y[j];
  }
  if (pairs.length) {
    const { y, r } = pairs[pairs.length - 1], scale = 1 / (r * dot(y, y));
    for (let j = 0; j < d.length; j++) d[j] *= scale;
  }
  for (let i = 0; i < pairs.length; i++) {
    const { s, y, r } = pairs[i], b = r * dot(y, d);
    for (let j = 0; j < d.length; j++) d[j] += s[j] * (k[i] - b);
  }
  return d;
}

function search(F, G, x, fx, d, slope, first) {
  let lo = 0, hi = Infinity, a = first, best = null;
  for (let t = 0; t < 60; t++) {
    const xn = x.map((v, i) => v + a * d[i]), fn = F(xn);
    const gn = fn <= fx + 1e-4 * a * slope ? G(xn) : null;
    if (gn && gn.every(isFinite)) {
      best = { x: xn, f: fn, g: gn };
      if (dot(gn, d) >= .9 * slope) return best;
      lo = a;
    } else hi = a;
    a = hi < Infinity ? (lo + hi) / 2 : 2 * a;
  }
  return best;
}

export function lbfgs(F, x0, maxIt, lim, G, halt = () => false) {
  let x = x0, fx = F(x), g = G(x), pairs = [], still = 0;
  if (!Number.isFinite(fx) || !g || !g.every(isFinite)) return x;
  for (let it = 0; it < maxIt && still < STALLED && !halt(); it++) {
    let d = direction(g, pairs), slope = dot(d, g);
    if (!(slope < 0)) { pairs = []; d = g.map(v => -v); slope = -dot(g, g); }
    if (!(slope < 0)) break;
    const next = search(F, G, x, fx, d, slope, pairs.length ? 1 : Math.min(1, 1 / Math.sqrt(dot(g, g))));
    if (!next) {
      if (!pairs.length) break;
      pairs = [];
      continue;
    }
    const s = next.x.map((v, i) => v - x[i]), y = next.g.map((v, i) => v - g[i]), sy = dot(s, y);
    still = fx - next.f <= 1e-15 * Math.abs(fx) ? still + 1 : 0;
    ({ x, f: fx, g } = next);
    if (x.some(v => Math.abs(v) > lim)) break;
    if (sy > 0 && Number.isFinite(1 / sy)) {
      pairs.push({ s, y, r: 1 / sy });
      if (pairs.length > MEMORY) pairs.shift();
    }
  }
  return x;
}
