import { gradient } from '../eval/reverse.js';
import { compileInterval } from '../eval/interval.js';
import { iv } from '../num/interval.js';
import { bfgs } from './bfgs.js';
import { boxOf } from './box-sheet.js';

const GRID = 3000;
const LINE_SIZE = 513;
const STARTS = 8;
const TIE = 1e-9;
const FIRST_STEP = 0.01;
const ITERATIONS = 300;
const HALVINGS = 60;
const BASES = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53];

const radical = (i, base) => {
  let f = 1, r = 0;
  for (let k = i; k > 0; k = Math.floor(k / base)) { f /= base; r += f * (k % base); }
  return r;
};

function samples(lo, hi) {
  const n = lo.length, at = (j, u) => Math.min(hi[j], lo[j] + (hi[j] - lo[j]) * u), out = [];
  const k = Math.min(LINE_SIZE, Math.floor(GRID ** (1 / n)));
  if (k >= 3) {
    for (let idx = 0, total = k ** n; idx < total; idx++) {
      let r = idx;
      const z = [];
      for (let j = 0; j < n; j++) { z.push(at(j, (r % k) / (k - 1))); r = Math.floor(r / k); }
      out.push(z);
    }
    return out;
  }
  for (let i = 1; i <= GRID; i++) out.push(lo.map((_, j) => at(j, radical(i + 17 * (j >> 4), BASES[j % 16]))));
  out.push(lo.map((_, j) => at(j, 0.5)), lo.slice(), hi.slice());
  return out;
}

function continuousOver(M, box) {
  try {
    const f = compileInterval(M.obj.ast, M)(box.lo.map((l, j) => iv(l, box.hi[j])));
    return !f.d && Number.isFinite(f.lo) && Number.isFinite(f.hi);
  } catch (e) {
    if (e instanceof Error) return false;
    throw e;
  }
}

export function boxedAnswer(M, R) {
  const box = boxOf(M);
  if (!box || (M.cons.some(c => c.strict) && box.lo.some((l, i) => !(l < box.hi[i]))) || !continuousOver(M, box)) return null;
  const { lo, hi } = box, n = lo.length, sz = M.names.length + M.cons.length + 1;
  const over = () => R.work > R.limit;
  const clamp = z => z.map((v, i) => Math.min(hi[i], Math.max(lo[i], v)));
  const size = Math.max(...lo.map((l, i) => hi[i] - l));
  const goal = z => {
    R.work += sz;
    if (R.work >= R.next) R.beat();
    const v = M.obj.sign * M.obj.f(M.run(z));
    return Number.isFinite(v) ? v : Infinity;
  };
  const slope = z => {
    R.work += 3 * sz;
    if (R.work >= R.next) R.beat();
    return gradient(M, z, M.obj.ast).g.map(v => v * M.obj.sign);
  };
  const descend = x0 => {
    let x = x0, fx = goal(x), t = 0, g = null;
    for (let it = 0; it < ITERATIONS && !over(); it++) {
      g = slope(x);
      if (!g.every(Number.isFinite)) break;
      const top = Math.max(...g.map(Math.abs));
      if (top === 0) break;
      t = t === 0 ? FIRST_STEP * size / top : t * 2;
      let moved = false;
      for (let h = 0; h < HALVINGS; h++, t *= 0.5) {
        const z = clamp(x.map((v, i) => v - t * g[i]));
        const drop = g.reduce((s, v, i) => s + v * (x[i] - z[i]), 0);
        if (!(drop > 0)) continue;
        const fz = goal(z);
        if (fz <= fx - 1e-4 * drop) { moved = fx - fz > 1e-15 * (1 + Math.abs(fx)); x = z; fx = fz; break; }
      }
      if (!moved) break;
    }
    if (!g || !g.every(Number.isFinite)) return { x, f: fx };
    const free = x.map((v, i) => !((v <= lo[i] && g[i] > 0) || (v >= hi[i] && g[i] < 0)));
    const ids = free.map((f, i) => (f ? i : -1)).filter(i => i >= 0);
    if (!ids.length || over()) return { x, f: fx };
    const embed = u => { const z = x.slice(); ids.forEach((i, k) => { z[i] = u[k]; }); return z; };
    const u = bfgs(u2 => goal(embed(u2)), ids.map(i => x[i]), 80, 1e9, u2 => { const s = slope(embed(u2)); return ids.map(i => s[i]); });
    const z = clamp(embed(u)), fz = goal(z);
    return fz < fx ? { x: z, f: fz } : { x, f: fx };
  };
  const scored = [];
  for (const z of samples(lo, hi)) {
    if (over()) { R.stopped ??= 'box search'; break; }
    const v = goal(z);
    scored.push({ z, v });
  }
  if (!scored.length) return null;
  scored.sort((a, b) => a.v - b.v);
  const starts = [];
  for (const s of scored) {
    if (starts.length >= STARTS) break;
    if (starts.every(p => s.z.some((v, i) => Math.abs(v - p.z[i]) > 0.02 * (hi[i] - lo[i])))) starts.push(s);
  }
  const found = starts.map(s => descend(s.z));
  const top = found.reduce((a, b) => (b.f < a.f ? b : a));
  const tied = found.filter(r => Math.abs(r.f - top.f) <= TIE * Math.abs(top.f));
  const first = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };
  const best = tied.reduce((a, b) => (first(b.x, a.x) < 0 ? b : a));
  const agree = found.filter(r => Math.abs(r.f - best.f) <= 1e-6 * (1 + Math.abs(best.f))).length;
  return { x: best.x, tried: found.length, agree, n };
}
