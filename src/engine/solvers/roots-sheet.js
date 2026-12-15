import { Q } from '../num/rational.js';
import { iv, mid, nextUp, nextDown } from '../num/interval.js';
import { compileIntervalSystem } from '../eval/interval.js';
import { isolateRoots } from './krawczyk.js';

const MAX_UNKNOWNS = 6;
const GROW = 1e-9;
const CUT = 0.3819660112501051;

function inward(q, lower) {
  let d = Q.toNumber(q);
  const c = Q.cmp(Q.fromDouble(d), q);
  if (lower ? c < 0 : c > 0) d = lower ? nextUp(d) : nextDown(d);
  return d;
}

function boundsOf(M) {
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
    if ((Q.sign(s) > 0) === (k.op === '<')) hi[j] = Math.min(hi[j], inward(limit, false));
    else lo[j] = Math.max(lo[j], inward(limit, true));
  }
  if (M.inexactInput()) return null;
  return lo.every((l, j) => Number.isFinite(l) && Number.isFinite(hi[j]) && l <= hi[j]) ? { lo, hi } : null;
}

export function rootProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || M.obj || M.ints.length) return null;
  const equations = M.cons.filter(k => k.op === '=');
  if (equations.length !== n) return null;
  try {
    const box = boundsOf(M);
    if (!box) return null;
    return { n, lo: box.lo, hi: box.hi, nodes: equations.map(k => ({ t: 'sub', a: k.la, b: k.ra })) };
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function grown(box, lo, hi) {
  const widen = (v, j, up) => {
    const room = GROW * (1 + Math.abs(v));
    return up ? Math.min(hi[j], v + room) : Math.max(lo[j], v - room);
  };
  return { lo: box.map((b, j) => widen(b.lo, j, false)), hi: box.map((b, j) => widen(b.hi, j, true)) };
}

function cells(box) {
  let out = [box];
  box.forEach((b, j) => {
    const at = b.lo + CUT * (b.hi - b.lo);
    if (!(at > b.lo && at < b.hi)) return;
    out = out.flatMap(c => [c.map((v, k) => (k === j ? iv(v.lo, at) : v)), c.map((v, k) => (k === j ? iv(at, v.hi) : v))]);
  });
  return out;
}

export function findRoots(M, budget) {
  const problem = rootProblem(M);
  if (!problem) return null;
  let system;
  try {
    system = compileIntervalSystem(problem.nodes, M);
  } catch (e) {
    if (e instanceof Error) return null;
    throw e;
  }
  const found = [];
  const unresolved = [];
  let limit = false;
  for (const cell of cells(problem.lo.map((l, j) => iv(l, problem.hi[j])))) {
    const out = isolateRoots(system, cell, { spend: units => budget.charge(units) });
    found.push(...out.list);
    unresolved.push(...out.unresolved);
    limit = limit || out.limit;
  }
  const boxes = found.map(b => grown(b, problem.lo, problem.hi));
  return {
    coverage: unresolved.length === 0 ? 'complete' : 'incomplete',
    limit,
    roots: found.map(b => b.map(mid)),
    unresolved,
    certificate: boxes.length ? { kind: 'enclosure', boxes } : null
  };
}
