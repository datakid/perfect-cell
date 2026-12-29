import { bfgs } from './bfgs.js';

export const viol = c => { let m = 0; for (const h of c.h) m = Math.max(m, Math.abs(h)); for (const g of c.g) m = Math.max(m, g); return m; };

export function auglag(C, x0, nh, ng, tol = 1e-9, least = bfgs) {
  let x = x0.slice(), mu = 10, pv = Infinity, dx = 0;
  const lh = Array(nh).fill(0), lg = Array(ng).fill(0), lim = 1e7 * (1 + Math.max(...x0.map(Math.abs)));
  if (!C(x).ok) return null;
  for (let o = 0; o < 40; o++) {
    const F = z => { const c = C(z); if (!c.ok) return NaN; let s = c.f; for (let i = 0; i < nh; i++) s += lh[i] * c.h[i] + mu / 2 * c.h[i] * c.h[i]; for (let i = 0; i < ng; i++) { const q = Math.max(0, lg[i] + mu * c.g[i]); s += (q * q - lg[i] * lg[i]) / (2 * mu); } return s; };
    const G = C.d ? z => {
      const d = C.d(z);
      if (!d.ok) return null;
      const out = d.df.slice();
      for (let i = 0; i < nh; i++) { const k = lh[i] + mu * d.h[i]; for (let j = 0; j < out.length; j++) out[j] += k * d.dh[i][j]; }
      for (let i = 0; i < ng; i++) { const q = Math.max(0, lg[i] + mu * d.g[i]); for (let j = 0; j < out.length; j++) out[j] += q * d.dg[i][j]; }
      return out;
    } : null;
    const xn = least(F, x, 120, lim, G), c = C(xn);
    if (!c.ok || xn.some(v => Math.abs(v) > lim)) { if (mu >= 1e10) return { x: xn, drift: true }; mu *= 10; continue; }
    dx = Math.max(...xn.map((v, i) => Math.abs(v - x[i]) / (1 + Math.abs(v)))); x = xn;
    const v = viol(c);
    for (let i = 0; i < nh; i++) lh[i] += mu * c.h[i];
    for (let i = 0; i < ng; i++) lg[i] = Math.max(0, lg[i] + mu * c.g[i]);
    if (v < tol && dx < 1e-9 && o) break;
    if (v > .25 * pv) mu = Math.min(mu * 5, 1e10);
    pv = v;
  }
  const moving = dx > 1e-4, away = x.some(v => Math.abs(v) > 10 * (1 + Math.max(...x0.map(Math.abs))));
  return { x, drift: moving && away, unsettled: moving && !away };
}

