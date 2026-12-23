import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { exactQuadratic, solveExact, certificateOf } from './lp/exact.js';
import { findRoots } from './roots-sheet.js';
import { findGap, refine } from './gap-sheet.js';
import { cleanPoint } from './clean.js';
import { boundsOf } from './box-sheet.js';
import { convexSheet } from '../classify/convexity.js';
import { iv, mid, ivNeg, ivAdd, ivMul } from '../num/interval.js';
import { assumedFunctions, compileIntervalSystem } from '../eval/interval.js';
import { provesEnclosure } from '../audit/enclosure.js';
import { Unsupported } from '../audit/rational.js';
import { note } from '../notes.js';

const WORK = 3e7;
const ROOTS_WORK = 3e4;
const REACH = [1e-3, 1, 1e-6, 1e3];
const RIM_WORK = 2e3;
const SLACK = 1e-6;
const ACTIVE = 1e-6;
const MAX_RULES = 30;
const NEWTON_STEPS = 2;
const NEWTON_SIZE = 60;
export const BOXED_WORK = 1000;

function gapProof(M, x, work) {
  const found = findGap(M, new Budget(work));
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
  return found && found.certificate ? { problem: null, certificate: found.certificate } : null;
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

function isConvex(M, x) {
  if (M.classes.sheet === 'nonsmooth') return false;
  const free = () => ({ lo: M.unk.map(() => -Infinity), hi: M.unk.map(() => Infinity), rest: M.cons });
  const bounds = guardedBounds(M) || free();
  const box = M.unk.map((_, j) => iv(bounds.lo[j], bounds.hi[j]));
  const model = { ints: M.ints, unk: M.unk, defs: M.defs, obj: M.obj && { sign: M.obj.sign, node: M.obj.ast }, cons: M.cons.map(k => ({ op: k.op, l: k.la, r: k.ra })) };
  try {
    return convexSheet(model, box, { wide: true }).convex && nearLowest(M, x, bounds);
  } catch (e) {
    if (e instanceof Error) return false;
    throw e;
  }
}

function independentSolve(A, b) {
  const rows = A.map((row, i) => [...row, b[i]]);
  const n = b.length;
  const pivots = [];
  const scale = Math.max(1, ...A.map((row, i) => Math.abs(row[i])));
  for (let col = 0; col < n; col++) {
    const rank = pivots.length;
    let at = rank;
    for (let i = rank + 1; i < n; i++) if (Math.abs(rows[i][col]) > Math.abs(rows[at][col])) at = i;
    if (!(Math.abs(rows[at]?.[col]) > 1e-12 * scale)) continue;
    [rows[rank], rows[at]] = [rows[at], rows[rank]];
    rows.forEach((row, i) => {
      if (i === rank) return;
      const factor = row[col] / rows[rank][col];
      for (let j = col; j <= n; j++) row[j] -= factor * rows[rank][j];
    });
    pivots.push(col);
  }
  const x = Array(n).fill(0);
  pivots.forEach((col, i) => { x[col] = rows[i][n] / rows[i][col]; });
  return x;
}

function multipliers(goal, slopes, equal, moving) {
  const dot = (a, b) => moving.reduce((sum, j) => sum + a[j] * b[j], 0);
  const use = slopes.map((_, i) => i);
  while (use.length) {
    const found = independentSolve(use.map(i => use.map(k => dot(slopes[i], slopes[k]))), use.map(i => -dot(slopes[i], goal)));
    let worst = -1;
    found.forEach((value, k) => {
      if (!equal[use[k]] && value < 0 && (worst < 0 || value < found[worst])) worst = k;
    });
    if (worst < 0) return use.map((i, k) => [i, found[k]]);
    use.splice(worst, 1);
  }
  return [];
}

function shortfall(slope, centre, box) {
  return slope.reduce((sum, g, j) => {
    const down = Math.max(0, centre[j] - box[j].lo), up = Math.max(0, box[j].hi - centre[j]);
    return sum + Math.max(0, down > 0 ? g.hi * down : 0, up > 0 ? -g.lo * up : 0);
  }, 0);
}

function polish(lagrangian, x, moving, bounds) {
  let z = x, here = lagrangian(x);
  if (!here) return null;
  const size = at => moving.reduce((sum, j) => sum + Math.abs(mid(at.slope[j])), 0);
  for (let pass = 0; pass < NEWTON_STEPS && moving.length && moving.length <= NEWTON_SIZE; pass++) {
    const g = here.slope.map(mid);
    const columns = moving.map(k => {
      const h = 1e-6 * Math.max(1, Math.abs(z[k]));
      const there = lagrangian(z.map((v, j) => (j === k ? v + h : v)));
      return there && moving.map(j => (mid(there.slope[j]) - g[j]) / h);
    });
    if (columns.some(c => !c)) break;
    const step = independentSolve(moving.map((_, r) => columns.map(c => c[r])), moving.map(j => -g[j]));
    const next = z.slice();
    moving.forEach((j, i) => { next[j] = Math.min(bounds.hi[j], Math.max(bounds.lo[j], z[j] + step[i])); });
    const there = next.every(Number.isFinite) ? lagrangian(next) : null;
    if (!there || !(size(there) < size(here))) break;
    z = next;
    here = there;
  }
  return { z, here };
}

function nearLowest(M, x, bounds) {
  if (bounds.rest.length > MAX_RULES) return false;
  const rules = bounds.rest.map(k => ({ equal: k.op === '=', node: { t: 'sub', a: k.op === '>' ? k.ra : k.la, b: k.op === '>' ? k.la : k.ra } }));
  const system = compileIntervalSystem([M.obj.ast, ...rules.map(r => r.node)], M);
  const read = point => {
    const out = system.evaluate(point.map(v => iv(v, v)));
    return out && !out.values.some(v => v.d) ? out : null;
  };
  const lower = (v, i) => (i === 0 && M.obj.sign < 0 ? ivNeg(v) : v);
  const at = read(x);
  if (!at) return false;
  const goal = lower(at.values[0], 0);
  const active = rules.map((r, i) => i).filter(i => rules[i].equal || mid(at.values[i + 1]) >= -ACTIVE);
  const moving = x.map((v, j) => j).filter(j => {
    const near = ACTIVE * Math.max(1, Math.abs(x[j]));
    return x[j] - bounds.lo[j] > near && bounds.hi[j] - x[j] > near;
  });
  const weights = multipliers(
    at.jacobian[0].map(g => M.obj.sign * mid(g)),
    active.map(i => at.jacobian[i + 1].map(mid)),
    active.map(i => rules[i].equal),
    moving
  ).map(([k, value]) => [active[k] + 1, iv(value, value)]);

  const lagrangian = point => {
    const out = read(point);
    if (!out) return null;
    let value = lower(out.values[0], 0);
    let slope = out.jacobian[0].map(g => lower(g, 0));
    for (const [i, weight] of weights) {
      value = ivAdd(value, ivMul(weight, out.values[i]));
      slope = slope.map((g, j) => ivAdd(g, ivMul(weight, out.jacobian[i][j])));
    }
    return { value, slope };
  };

  const centre = polish(lagrangian, x, moving, bounds);
  if (!centre) return false;
  const { z, here } = centre;
  const excess = Math.max(0, goal.hi - here.value.lo);
  const allowed = SLACK * (1 + Math.abs(goal.hi));
  if (!(excess <= allowed)) return false;

  let work = RIM_WORK;
  const above = face => {
    const centre = face.map(b => b.lo + (b.hi - b.lo) / 2);
    const there = lagrangian(centre);
    if (there && there.value.lo - shortfall(there.slope, centre, face) > here.value.hi) return true;
    if (there && there.value.hi <= here.value.lo) return false;
    let wide = -1;
    face.forEach((b, k) => {
      if (b.hi > b.lo && (wide < 0 || b.hi - b.lo > face[wide].hi - face[wide].lo)) wide = k;
    });
    if (wide < 0 || --work < 0) return false;
    const { lo, hi } = face[wide];
    const half = centre[wide];
    if (!(half > lo && half < hi)) return false;
    return [iv(lo, half), iv(half, hi)].every(part => above(face.map((b, k) => (k === wide ? part : b))));
  };

  return REACH.some(reach => {
    const span = z.map(v => reach * Math.max(1, Math.abs(v)));
    const near = z.map((v, j) => iv(Math.max(bounds.lo[j], v - span[j]), Math.min(bounds.hi[j], v + span[j])));
    if (!(excess + shortfall(here.slope, z, near) <= allowed)) return false;
    work = RIM_WORK;
    return z.every((v, j) => [v - span[j], v + span[j]].every(end => {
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
    return { x, proof, after: out => finishRoots(M, proof, out) };
  }
  const proof = status === 'infeasible' ? quadraticInfeasible(M) : null;
  return proof && { x: raw, proof, after: () => {} };
}
