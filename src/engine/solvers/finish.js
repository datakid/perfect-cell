import { auglag, viol } from './auglag.js';
import { lbfgs } from './lbfgs.js';
import { lm } from './lm.js';

const STEPS = 10000;
const SPANS = [1e2, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8];
const BEYOND = [1e10, 1e12, 1e15];
const FAR = 1e3;
const DECAY = .55;

const size = x => Math.max(...x.map(Math.abs));

export function descend(C, res, { nh, ng, sf, feas, tol, halt }) {
  const at = C(res.x);
  if (!at.ok) return res;
  const inside = !nh && at.g.every(g => g < -1e-6);
  if (!inside && !res.unsettled && !res.drift) return res;
  let x, settled;
  if (inside) {
    const F = z => { const c = C(z); return c.ok && viol(c) <= 0 ? c.f : NaN; };
    const G = z => { const d = C.exact.d(z); return d.ok ? d.df : null; };
    x = lbfgs(F, res.x, STEPS, 1e7 * (1 + size(res.x)), G, halt);
    const g = G(x), f = F(x);
    settled = !!g && g.every((v, i) => Math.abs(v) * (1 + Math.abs(x[i])) <= 1e-6 * (sf + Math.abs(f)));
  } else {
    const r = auglag(C.exact, res.x, nh, ng, tol, (F, z, its, lim, G) => lbfgs(F, z, STEPS / 10, lim, G, halt));
    if (!r || r.drift) return res;
    x = r.x;
    settled = !r.unsettled;
  }
  const c = C(x);
  if (!c.ok || viol(c) > feas || c.f > at.f + 1e-9 * (sf + Math.abs(at.f)) || (res.drift && !settled)) return res;
  const better = at.f - c.f > 1e-10 * (sf + Math.abs(at.f));
  return { ...res, ...(better ? { x, f: c.f, agree: 1 } : {}), drift: false, unsettled: !settled && !!res.unsettled };
}

export function levelsOff(C, x, start, { sf, feas }) {
  const far = x.map((v, j) => Math.abs(v) > FAR * (1 + Math.abs(start[j]))), here = C(x);
  if (!far.some(Boolean) || !here.ok) return null;
  const rows = z => { const c = C(z); return c.ok ? [...c.h, ...c.g.map(v => Math.max(0, v))] : [NaN]; };
  const slopes = z => {
    const d = C.exact.d(z);
    if (!d.ok) return null;
    const all = [...d.dh, ...d.dg.map((r, i) => (d.g[i] > 0 ? r : r.map(() => 0)))];
    return z.map((_, j) => all.map(r => r[j]));
  };
  const point = (way, span) => {
    const room = Math.max(feas, 1e-14 * span), fits = z => { const c = z && C(z); return c && c.ok && viol(c) <= room && z.some((v, j) => far[j] && Math.abs(v) >= span / 2) ? { x: z, f: c.f } : null; };
    const z = x.map((v, j) => (far[j] ? way[j] * span : v));
    return fits(z) || (C(z).ok ? fits(lm(rows, z, 30, slopes)) : null);
  };
  const follow = way => {
    const points = SPANS.map(s => point(way, s)), from = points.findLastIndex(p => !p) + 1, p = points.slice(from);
    if (p.length < 4) return null;
    const noise = 1e-15 * Math.max(...p.map(q => Math.abs(q.f))), gains = p.slice(1).map((q, i) => p[i].f - q.f), last = p[p.length - 1];
    if (!(gains[0] > noise) || gains.some((g, i) => g < -noise || (i > 0 && g > DECAY * gains[i - 1] + 2 * noise))) return null;
    const [a, b] = gains.slice(-2), ratio = b > 100 * noise ? b / a : 0, raw = last.f - b * ratio / (1 - ratio);
    const f = Math.abs(raw) <= 1e-12 * (p[0].f - last.f) ? 0 : raw, slack = 1e-9 * (sf + Math.abs(f));
    if (f > here.f + slack) return null;
    return BEYOND.every(s => { const q = point(way, s); return q && q.f >= f - slack && q.f <= last.f + slack; }) ? { x: last.x, f } : null;
  };
  const top = size(x), found = [x.map(Math.sign), x.map(v => v / top)].map(follow).filter(Boolean);
  return found.length ? found.reduce((a, b) => (b.f < a.f ? b : a)) : null;
}
