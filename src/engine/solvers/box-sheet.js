import { Q } from '../num/rational.js';
import { nextUp, nextDown } from '../num/interval.js';

function round(q, up) {
  let d = Q.toNumber(q);
  const c = Q.cmp(Q.fromDouble(d), q);
  if (up ? c < 0 : c > 0) d = up ? nextUp(d) : nextDown(d);
  return d;
}

export function boundsOf(M, outward = false) {
  const n = M.unk.length;
  const lo = Array(n).fill(-Infinity);
  const hi = Array(n).fill(Infinity);
  const rest = [];
  const slopeOf = (L, R) => j => Q.sub(L.coef.get(j) ?? Q.from(0), R.coef.get(j) ?? Q.from(0));
  for (const k of M.cons) {
    let L = null;
    let R = null;
    try {
      L = M.affineExact(k.la);
      R = M.affineExact(k.ra);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
    }
    const slope = L && R ? slopeOf(L, R) : null;
    const used = slope && k.op !== '=' ? Array.from({ length: n }, (_, j) => j).filter(j => !Q.isZero(slope(j))) : [];
    if (used.length !== 1) {
      rest.push(k);
      continue;
    }
    const j = used[0];
    const limit = Q.div(Q.sub(R.c0, L.c0), slope(j));
    if ((Q.sign(slope(j)) > 0) === (k.op === '<')) hi[j] = Math.min(hi[j], round(limit, outward));
    else lo[j] = Math.max(lo[j], round(limit, !outward));
  }
  return M.inexactInput() || lo.some((l, j) => !(l <= hi[j])) ? null : { lo, hi, rest };
}

export function boxOf(M, outward = false) {
  const found = boundsOf(M, outward);
  if (!found || found.rest.some(k => k.op !== '=')) return null;
  return found.lo.every((l, j) => Number.isFinite(l) && Number.isFinite(found.hi[j])) ? { lo: found.lo, hi: found.hi } : null;
}
