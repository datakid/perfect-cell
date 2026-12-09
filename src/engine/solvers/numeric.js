import { viol } from './auglag.js';
import { lm } from './lm.js';

export function polish(C, x) {
  const c = C(x), act = c.g.map(g => g > -1e-5);
  if (!c.h.length && !act.some(Boolean)) return x;
  const Jf = C.d ? z => {
    const d = C.d(z);
    if (!d.ok) return null;
    const rows = [...d.dh, ...d.dg.filter((_, i) => act[i])];
    return z.map((_, j) => rows.map(r => r[j]));
  } : null;
  const xp = lm(z => { const q = C(z); return q.ok ? [...q.h, ...q.g.filter((_, i) => act[i])] : [NaN]; }, x, 40, Jf), cp = xp && C(xp);
  return cp && cp.ok && viol(cp) <= Math.max(1e-10, viol(c)) && cp.f <= c.f + 1e-5 * (1 + Math.abs(c.f)) ? xp : x;
}

