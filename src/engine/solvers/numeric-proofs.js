import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { exactQuadratic, solveExact, certificateOf } from './lp/exact.js';
import { findRoots } from './roots-sheet.js';
import { findGap, refine } from './gap-sheet.js';

const WORK = 3e7;

function gapProof(M, x) {
  if (M.classes.sheet === 'constant' || M.classes.sheet === 'affine') return null;
  const found = findGap(M, new Budget(WORK));
  if (!found || !found.settled) return null;
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const worse = goal(x) > found.upper + found.tolerance;
  return { certificate: found.certificate, x: worse ? refine(M, found.x, found.inner) : x, adopted: worse, found };
}

function quadraticInfeasible(M) {
  const quad = exactQuadratic(M);
  if (!quad || quad.inexact) return null;
  const rows = { n: quad.n, rows: quad.rows, lo: quad.lo, hi: quad.hi, c: quad.c.map(() => Q.from(0)) };
  try {
    const certificate = certificateOf(rows, solveExact(rows, new Budget(WORK)));
    return certificate && certificate.kind === 'lp-infeasible' ? { problem: rows, certificate } : null;
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function rootsProof(M) {
  const found = findRoots(M, new Budget(WORK));
  return found && found.certificate ? { problem: null, certificate: found.certificate } : null;
}

function finishGap(gap, M, out) {
  if (gap.adopted) out.notes = out.notes.filter(n => n.code !== 'N_STARTS_AGREE');
  if (out.trust !== 'enclosed') return;
  const { lower, upper } = gap.found;
  const box = gap.certificate.box;
  out.gap = M.obj.sign > 0 ? { lower, upper, box } : { lower: -upper, upper: -lower, box };
}

export function numericProofs(M, status, x) {
  if (status === 'optimal') {
    const gap = gapProof(M, x);
    return gap && { x: gap.x, proof: { problem: null, certificate: gap.certificate }, after: out => finishGap(gap, M, out) };
  }
  const proof = status === 'solved' ? rootsProof(M) : status === 'infeasible' ? quadraticInfeasible(M) : null;
  return proof && { x, proof, after: () => {} };
}
