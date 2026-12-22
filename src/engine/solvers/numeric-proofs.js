import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { exactQuadratic, solveExact, certificateOf } from './lp/exact.js';
import { findRoots } from './roots-sheet.js';
import { findGap, refine } from './gap-sheet.js';
import { cleanPoint, limitsHold } from './clean.js';
import { boundsOf } from './box-sheet.js';
import { convexSheet } from '../classify/convexity.js';
import { convexOnEqualities } from '../classify/reduced.js';
import { iv } from '../num/interval.js';
import { assumedFunctions, compileInterval } from '../eval/interval.js';
import { provesEnclosure } from '../audit/enclosure.js';
import { Unsupported } from '../audit/rational.js';
import { note } from '../notes.js';

const WORK = 3e7;
const ROOTS_WORK = 3e4;
const REACH = [1, 1e-3, 1e3];
const RIM_WORK = 2e4;
const SHOWN = 40;
const KEPT = 5;
const SAME = 1e-9;
const CLOSE = 1e-6;
export const BOXED_WORK = 1000;

function gapProof(M, x, work) {
  const found = findGap(M, new Budget(work), x);
  if (!found) return null;
  const goal = z => M.obj.sign * M.obj.f(M.run(z));
  const worse = goal(x) > found.upper + found.tolerance;
  return { found, x: worse ? refine(M, found, found.x) : x, adopted: worse };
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
  const found = findRoots(M, new Budget(ROOTS_WORK));
  return found && found.certificate ? { problem: null, certificate: found.certificate, roots: found.roots, complete: found.coverage === 'complete' } : null;
}

const apart = (a, b, tol) => a.some((v, i) => Math.abs(v - b[i]) > tol * (1 + Math.abs(v)));
const distance = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

export function listRoots(M, out, proof) {
  const x = Array.from(out.x);
  const roots = proof?.roots ?? [];
  const complete = Boolean(proof?.complete);
  const shown = roots.reduce((best, r, i) => (best < 0 || distance(r, x) < distance(roots[best], x) ? i : best), -1);
  const kept = [];
  const add = (r, tol) => {
    if (limitsHold(M, r) && apart(r, x, tol) && kept.every(o => apart(o, r, tol))) kept.push(r);
  };
  roots.forEach((r, i) => {
    if (i === shown && !apart(x, r, CLOSE)) return;
    const tidy = cleanPoint(M, r);
    add(apart(tidy, x, SAME) && kept.every(o => apart(o, tidy, SAME)) ? tidy : r, SAME);
  });
  const found = out.alts.length;
  if (complete) kept.sort((a, b) => a[0] - b[0]);
  else for (const a of out.alts) add(cleanPoint(M, a.x), CLOSE);
  out.alts = kept.slice(0, SHOWN).map(r => ({ x: r }));
  if (kept.length > SHOWN || (!complete && found >= KEPT)) out.notes.push(note('N_ANSWERS_CUT', 'Only some of the other answers are listed.'));
}

function assumption(M, nodes, out) {
  const used = [...new Set(nodes.flatMap(node => assumedFunctions(node, M)))].sort();
  if (used.length) out.notes.push(note('N_ENCLOSED_ASSUMPTION', 'The proof assumes the interval versions of ' + used.join(', ') + ' are accurate to a few units in the last digit.'));
}

const text = v => String(+v.toPrecision(8));

function finishGap(gap, M, out) {
  const { found } = gap;
  if (gap.adopted) out.notes = out.notes.filter(n => n.code !== 'N_STARTS_AGREE');
  const flip = M.obj.sign < 0;
  const lower = flip ? -found.upper : found.lower;
  const upper = flip ? -found.lower : found.upper;
  out.gap = { lower, upper, box: found.certificate.box };
  if (!found.settled) out.notes.push(note('N_GAP_OPEN', 'The ' + (flip ? 'highest' : 'lowest') + ' value is between ' + text(lower) + ' and ' + text(upper) + ' (gap ' + text(upper - lower) + '); the search could not close it, so it is not proven.'));
  else if (out.trust === 'enclosed') assumption(M, [M.obj.ast], out);
}

function finishRoots(M, proof, out) {
  if (out.trust !== 'enclosed') return;
  try {
    provesEnclosure(M, proof.certificate);
  } catch (e) {
    if (!(e instanceof Unsupported)) throw e;
    assumption(M, M.cons.flatMap(k => [k.la, k.ra]), out);
  }
}

function reducedConvex(M) {
  const quad = exactQuadratic(M);
  return Boolean(quad && !quad.inexact && convexOnEqualities(quad));
}

function isConvex(M, x) {
  if (M.classes.sheet === 'nonsmooth') return false;
  const bounds = guardedBounds(M);
  const open = Boolean(bounds) && bounds.rest.length === 0;
  const box = M.unk.map((_, j) => (bounds ? iv(bounds.lo[j], bounds.hi[j]) : iv(-Infinity, Infinity)));
  const model = { ints: M.ints, unk: M.unk, defs: M.defs, obj: M.obj && { sign: M.obj.sign, node: M.obj.ast }, cons: M.cons.map(k => ({ op: k.op, l: k.la, r: k.ra })) };
  try {
    return (convexSheet(model, box).convex || reducedConvex(M)) && (!open || attained(M, x, bounds));
  } catch (e) {
    if (e instanceof Error) return false;
    throw e;
  }
}

function attained(M, x, bounds) {
  const goal = compileInterval(M.obj.ast, M);
  const value = box => {
    const v = goal(box);
    return v.d ? null : M.obj.sign > 0 ? v : { lo: -v.hi, hi: -v.lo };
  };
  const at = value(x.map(v => iv(v, v)));
  if (!at) return false;
  let work = RIM_WORK;
  const above = box => {
    const face = value(box);
    if (face !== null && face.lo > at.hi) return true;
    let wide = -1;
    box.forEach((b, k) => {
      if (b.hi > b.lo && (wide < 0 || b.hi - b.lo > box[wide].hi - box[wide].lo)) wide = k;
    });
    if (wide < 0 || --work < 0) return false;
    const { lo, hi } = box[wide];
    const mid = lo + (hi - lo) / 2;
    if (!(mid > lo && mid < hi)) return false;
    const middle = value(box.map(b => iv(b.lo + (b.hi - b.lo) / 2, b.lo + (b.hi - b.lo) / 2)));
    if (middle !== null && middle.hi <= at.lo) return false;
    return [iv(lo, mid), iv(mid, hi)].every(half => above(box.map((b, k) => (k === wide ? half : b))));
  };
  return REACH.some(reach => {
    const span = x.map(v => reach * Math.max(1, Math.abs(v)));
    const near = x.map((v, j) => iv(Math.max(bounds.lo[j], v - span[j]), Math.min(bounds.hi[j], v + span[j])));
    return x.every((v, j) => [v - span[j], v + span[j]].every(end => {
      if (!(end > bounds.lo[j] && end < bounds.hi[j])) return true;
      return above(near.map((b, k) => (k === j ? iv(end, end) : b)));
    }));
  });
}

function guardedBounds(M) {
  try {
    return boundsOf(M, true);
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

export function numericProofs(M, status, raw, work = WORK) {
  const x = status === 'optimal' || status === 'solved' ? cleanPoint(M, raw) : raw;
  const moved = x.some((v, j) => v !== raw[j]);
  if (status === 'optimal') {
    const gap = gapProof(M, x, work);
    const convex = isConvex(M, x);
    if (!gap && !convex && !moved) return null;
    if (!gap) return { x, proof: null, convex, after: () => {} };
    return { x: gap.x, convex, proof: gap.found.settled ? { problem: null, certificate: gap.found.certificate } : null, after: out => finishGap(gap, M, out) };
  }
  if (status === 'solved') {
    const proof = rootsProof(M);
    if (!proof) return moved ? { x, proof: null, after: () => {} } : null;
    return {
      x,
      proof,
      after: out => finishRoots(M, proof, out)
    };
  }
  const proof = status === 'infeasible' ? quadraticInfeasible(M) : null;
  return proof && { x: raw, proof, after: () => {} };
}
