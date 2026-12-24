import { iv, mid } from '../num/interval.js';
import { compileIntervalSystem } from '../eval/interval.js';
import { isolateRoots } from './krawczyk.js';
import { boxOf } from './box-sheet.js';

const MAX_UNKNOWNS = 6;
const GROW = 1e-9;
const CUT = 0.3819660112501051;

export function rootProblem(M) {
  const n = M.unk.length;
  if (!n || n > MAX_UNKNOWNS || M.err >= 0 || M.obj || M.ints.length) return null;
  const equations = M.cons.filter(k => k.op === '=');
  if (equations.length !== n) return null;
  try {
    const box = boxOf(M);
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

const searched = new WeakMap();

export function takeRoots(M) {
  const last = searched.get(M);
  searched.delete(M);
  return last;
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
  const roots = found.map(b => b.map(mid));
  searched.set(M, { roots, complete: unresolved.length === 0 });
  return {
    coverage: unresolved.length === 0 ? 'complete' : 'incomplete',
    limit,
    roots,
    unresolved,
    certificate: boxes.length ? { kind: 'enclosure', boxes } : null
  };
}
