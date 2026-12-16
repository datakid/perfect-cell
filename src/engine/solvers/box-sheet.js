import { Q } from '../num/rational.js';
import { nextUp, nextDown } from '../num/interval.js';

function round(q, up) {
  let d = Q.toNumber(q);
  const c = Q.cmp(Q.fromDouble(d), q);
  if (up ? c < 0 : c > 0) d = up ? nextUp(d) : nextDown(d);
  return d;
}

export function boxOf(M, outward = false) {
  const n = M.unk.length;
  const lo = Array(n).fill(-Infinity);
  const hi = Array(n).fill(Infinity);
  for (const k of M.cons) {
    if (k.op === '=') continue;
    let L, R;
    try {
      L = M.affineExact(k.la);
      R = M.affineExact(k.ra);
    } catch (e) {
      if (e instanceof Error) return null;
      throw e;
    }
    const slope = j => Q.sub(L.coef.get(j) ?? Q.from(0), R.coef.get(j) ?? Q.from(0));
    const used = Array.from({ length: n }, (_, j) => j).filter(j => !Q.isZero(slope(j)));
    if (used.length !== 1) return null;
    const j = used[0];
    const s = slope(j);
    const limit = Q.div(Q.sub(R.c0, L.c0), s);
    if ((Q.sign(s) > 0) === (k.op === '<')) hi[j] = Math.min(hi[j], round(limit, outward));
    else lo[j] = Math.max(lo[j], round(limit, !outward));
  }
  if (M.inexactInput()) return null;
  return lo.every((l, j) => Number.isFinite(l) && Number.isFinite(hi[j]) && l <= hi[j]) ? { lo, hi } : null;
}
