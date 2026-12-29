import { gradient } from '../eval/reverse.js';
import { Q } from '../num/rational.js';
import { Budget } from '../budget.js';
import { exactQuadratic, solveExact, certificateOf } from './lp/exact.js';
import { findRoots } from './roots-sheet.js';
import { findGap, refine } from './gap-sheet.js';
import { cleanPoint } from './clean.js';
import { boundsOf } from './box-sheet.js';
import { convexSheet } from '../classify/convexity.js';
import { iv, ivAdd, ivMul, ivNeg, ivSub } from '../num/interval.js';
import { assumedFunctions, compileIntervalSystem } from '../eval/interval.js';
import { provesEnclosure } from '../audit/enclosure.js';
import { provesConvexFloat } from '../audit/floatproof.js';
import { Unsupported } from '../audit/rational.js';
import { note } from '../notes.js';

const WORK = 3e7;
const ROOTS_WORK = 3e4;
const REACH = [1e-3, 1, 1e-6, 1e3];
const SLACK = 1e-6;
const CEILING = 1e-3;
const EDGE = 1e-6;
const ACTIVE = 1e-5;
const RIM_WORK = 2e3;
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

const DRIFT = 1e-4;
const SPECK = 1e-12;

function adrift(M, x) {
  if (M.cons.length || !x) return false;
  const at = x.map(Number), slope = p => gradient(M, p, M.obj.ast).g;
  const g = slope(at);
  return at.some((v, i) => {
    const h = 1e-7 * Math.max(Math.abs(v), 1e-3), up = at.slice(), down = at.slice();
    up[i] += h;
    down[i] -= h;
    const bend = (slope(up)[i] - slope(down)[i]) / (2 * h);
    const move = bend ? Math.abs(g[i] / bend) : 0;
    return move > Math.max(SPECK, DRIFT * Math.max(Math.abs(v), Math.abs(v - g[i] / bend)));
  });
}

function finishGap(gap, M, out) {
  const { found } = gap;
  if (gap.adopted) out.notes = out.notes.filter(n => n.code !== 'N_STARTS_AGREE' && n.code !== 'N_UNSETTLED');
  const flip = M.obj.sign < 0;
  const lower = flip ? -found.upper : found.lower;
  const upper = flip ? -found.lower : found.upper;
  out.gap = { lower, upper, box: found.certificate.box };
  if (!found.settled) out.notes.push(note('N_GAP_OPEN', 'The ' + (flip ? 'highest' : 'lowest') + ' value is between ' + text(lower) + ' and ' + text(upper) + ' (gap ' + text(upper - lower) + '); the search could not close it, so it is not proven.'));
  else if (out.trust === 'enclosed') assumption(M, [M.obj.ast], out);
}

function convexGap(M, { lower, upper, box }) {
  return M.obj.sign > 0 ? { lower, upper, box } : { lower: -upper, upper: -lower, box };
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
  const bounds = guardedBounds(M);
  if (!bounds) return false;
  const box = M.unk.map((_, j) => iv(bounds.lo[j], bounds.hi[j]));
  const model = { ints: M.ints, unk: M.unk, defs: M.defs, obj: M.obj && { sign: M.obj.sign, node: M.obj.ast }, cons: M.cons.map(k => ({ op: k.op, l: k.la, r: k.ra })) };
  try {
    return convexSheet(model, box, { wide: true }).convex && within(M, x, bounds);
  } catch (e) {
    if (e instanceof Error) return false;
    throw e;
  }
}

function weights(rules, slope, free) {
  let used = rules.map((_, i) => i).filter(i => rules[i].active);
  const out = rules.map(() => 0);
  while (used.length) {
    const A = used.map(i => used.map(k => free.reduce((s, j) => s + rules[i].slope[j] * rules[k].slope[j], 0)));
    const b = used.map(i => -free.reduce((s, j) => s + rules[i].slope[j] * slope[j], 0));
    const got = leastSquares(A, b);
    const bad = used.filter((i, p) => !rules[i].equal && got[p] < 0);
    if (!bad.length) {
      used.forEach((i, p) => { out[i] = got[p]; });
      break;
    }
    used = used.filter(i => !bad.includes(i));
  }
  return out;
}

function leastSquares(A, b) {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  const pivots = [];
  for (let col = 0; col < n; col++) {
    const top = pivots.length;
    let at = top;
    for (let i = top + 1; i < n; i++) if (Math.abs(M[i][col]) > Math.abs(M[at][col])) at = i;
    if (!(Math.abs(M[at][col]) > 1e-12 * (1 + Math.abs(A[col][col])))) continue;
    [M[top], M[at]] = [M[at], M[top]];
    for (let i = 0; i < n; i++) {
      if (i === top) continue;
      const factor = M[i][col] / M[top][col];
      for (let j = col; j <= n; j++) M[i][j] -= factor * M[top][j];
    }
    pivots.push(col);
  }
  const x = Array(n).fill(0);
  pivots.forEach((col, i) => { x[col] = M[i][n] / M[i][col]; });
  return x;
}

const middleOf = a => a.lo + (a.hi - a.lo) / 2;

function within(M, raw, bounds) {
  const x = raw.map((v, j) => Math.min(Math.max(v, bounds.lo[j]), bounds.hi[j]));
  const system = compileIntervalSystem([M.obj.ast, ...bounds.rest.flatMap(k => [k.la, k.ra])], M);
  const read = box => {
    const got = system.evaluate(box);
    if (!got) return null;
    const flip = (v, sign) => (sign > 0 ? v : ivNeg(v));
    const goal = { value: flip(got.values[0], M.obj.sign), slope: got.jacobian[0].map(g => flip(g, M.obj.sign)) };
    const rules = bounds.rest.map((k, i) => {
      const [a, b] = k.op === '>' ? [2 + 2 * i, 1 + 2 * i] : [1 + 2 * i, 2 + 2 * i];
      return { value: ivSub(got.values[a], got.values[b]), slope: got.jacobian[a].map((g, j) => ivSub(g, got.jacobian[b][j])), scale: 1 + Math.abs(middleOf(got.values[a])) };
    });
    return { goal, rules };
  };
  const point = v => v.map(c => iv(c, c));
  const at = read(point(x));
  const reported = read(point(raw));
  if (!at || !reported) return false;
  const overshoot = x.every((v, j) => v === raw[j]) ? 0 : Math.max(0, at.goal.value.hi - reported.goal.value.lo);
  const free = x.map((v, j) => j).filter(j => x[j] - bounds.lo[j] > EDGE * (1 + Math.abs(x[j])) && bounds.hi[j] - x[j] > EDGE * (1 + Math.abs(x[j])));
  const lambda = weights(
    at.rules.map((r, i) => ({ equal: bounds.rest[i].op === '=', active: bounds.rest[i].op === '=' || middleOf(r.value) >= -ACTIVE * r.scale, slope: r.slope.map(middleOf) })),
    at.goal.slope.map(middleOf),
    free
  );
  const combined = got => got.rules.reduce((sum, r, i) => (lambda[i] === 0 ? sum : {
    value: ivAdd(sum.value, ivMul(iv(lambda[i], lambda[i]), r.value)),
    slope: sum.slope.map((g, j) => ivAdd(g, ivMul(iv(lambda[i], lambda[i]), r.slope[j])))
  }), got.goal);
  const here = combined(at);
  const loose = at.rules.reduce((sum, r, i) => sum + Math.abs(lambda[i]) * Math.max(Math.abs(r.value.lo), Math.abs(r.value.hi)), overshoot);
  const allowed = Math.min(CEILING, SLACK * (1 + Math.abs(at.goal.value.hi)));
  const short = (lo, hi) => loose + x.reduce((sum, v, j) => {
    const g = here.slope[j];
    return sum + (g.hi > 0 ? g.hi * (v - lo[j]) : 0) + (g.lo < 0 ? -g.lo * (hi[j] - v) : 0);
  }, 0);
  if (short(bounds.lo, bounds.hi) <= allowed) return true;
  let work = RIM_WORK;
  const above = box => {
    const face = read(box);
    if (face && combined(face).value.lo > here.value.hi) return true;
    const centre = box.map(middleOf);
    const mid = read(point(centre));
    if (!mid) return false;
    const tangent = combined(mid);
    if (tangent.value.hi <= here.value.lo) return false;
    const floor = tangent.slope.reduce((sum, g, j) => ivAdd(sum, ivMul(g, ivSub(box[j], iv(centre[j], centre[j])))), tangent.value);
    if (floor.lo > here.value.hi) return true;
    let wide = -1;
    box.forEach((b, k) => {
      if (b.hi > b.lo && (wide < 0 || b.hi - b.lo > box[wide].hi - box[wide].lo)) wide = k;
    });
    if (wide < 0 || --work < 0) return false;
    const { lo, hi } = box[wide];
    if (!(centre[wide] > lo && centre[wide] < hi)) return false;
    return [iv(lo, centre[wide]), iv(centre[wide], hi)].every(half => above(box.map((b, k) => (k === wide ? half : b))));
  };
  return REACH.some(reach => {
    const span = x.map(v => reach * Math.max(1, Math.abs(v)));
    const lo = x.map((v, j) => Math.max(bounds.lo[j], v - span[j]));
    const hi = x.map((v, j) => Math.min(bounds.hi[j], v + span[j]));
    if (!(short(lo, hi) <= allowed)) return false;
    const near = lo.map((v, j) => iv(v, hi[j]));
    return x.every((v, j) => [v - span[j], v + span[j]].every(end => {
      if (!(end > bounds.lo[j] && end < bounds.hi[j])) return true;
      return above(near.map((b, k) => (k === j ? iv(end, end) : b)));
    }));
  });
}

const REACHES = [Infinity, 1e-2, 1, 1e-4, 100];
const MAX_EQUATIONS = 24;

function equations(M, rules) {
  return rules.filter(k => k.op === '=').map(k => {
    const L = M.affineExact(k.la), R = M.affineExact(k.ra);
    return { a: M.unk.map((_, j) => Q.sub(L.coef.get(j) ?? Q.from(0), R.coef.get(j) ?? Q.from(0))), b: Q.sub(R.c0, L.c0) };
  });
}

function onto(rows, x) {
  const exact = x.map(v => Q.fromDouble(v));
  if (!rows.length) return exact;
  const dot = (u, v) => u.reduce((s, a, j) => Q.add(s, Q.mul(a, v[j])), Q.from(0));
  const table = rows.map(r => [...rows.map(q => dot(r.a, q.a)), Q.sub(r.b, dot(r.a, exact))]);
  const n = rows.length, pivots = [];
  for (let col = 0; col < n; col++) {
    const top = pivots.length, at = table.findIndex((row, i) => i >= top && !Q.isZero(row[col]));
    if (at < 0) continue;
    [table[top], table[at]] = [table[at], table[top]];
    table.forEach((row, i) => {
      if (i === top || Q.isZero(row[col])) return;
      const k = Q.div(row[col], table[top][col]);
      table[i] = row.map((v, j) => Q.sub(v, Q.mul(k, table[top][j])));
    });
    pivots.push(col);
  }
  const weight = Array(n).fill(Q.from(0));
  pivots.forEach((col, i) => { weight[col] = Q.div(table[i][n], table[i][col]); });
  return exact.map((v, j) => rows.reduce((s, r, i) => Q.add(s, Q.mul(weight[i], r.a[j])), v));
}

function convexProof(M, x) {
  const bounds = guardedBounds(M);
  if (!bounds) return null;
  try {
    const fixed = equations(M, bounds.rest);
    if (fixed.length > MAX_EQUATIONS) return null;
    const system = compileIntervalSystem([M.obj.ast, ...bounds.rest.flatMap(k => [k.la, k.ra])], M);
    const clamp = (v, j) => Math.min(Math.max(v, bounds.lo[j]), bounds.hi[j]);
    let at = x.map((v, j) => clamp(Number(v), j));
    for (let round = 0; round < 4; round++) {
      const exact = onto(fixed, at);
      const near = exact.map(v => Q.toNumber(v));
      const got = system.evaluate(near.map(v => iv(v, v)));
      if (!got) return null;
      const rules = bounds.rest.map((k, i) => {
        const [a, b] = k.op === '>' ? [2 + 2 * i, 1 + 2 * i] : [1 + 2 * i, 2 + 2 * i];
        return { equal: k.op === '=', value: ivSub(got.values[a], got.values[b]), slope: got.jacobian[a].map((g, j) => middleOf(ivSub(g, got.jacobian[b][j]))) };
      });
      const broken = rules.filter(r => !r.equal && r.value.hi > 0);
      if (broken.length) {
        for (const r of broken) {
          const size = r.slope.reduce((s, g) => s + g * g, 0);
          if (!(size > 0)) return null;
          const step = (r.value.hi + 1e-11 * (1 + Math.abs(r.value.hi))) / size;
          at = at.map((v, j) => clamp(v - step * r.slope[j], j));
        }
        continue;
      }
      const goal = M.obj.sign > 0 ? got.values[0] : ivNeg(got.values[0]);
      const slope = got.jacobian[0].map(g => M.obj.sign * middleOf(g));
      const free = near.map((_, j) => j).filter(j => near[j] - bounds.lo[j] > EDGE && bounds.hi[j] - near[j] > EDGE);
      const lambda = weights(rules.map(r => ({ equal: r.equal, active: r.equal || middleOf(r.value) >= -ACTIVE, slope: r.slope })), slope, free);
      const upper = goal.hi + 1e-12 * (1 + Math.abs(goal.hi));
      const allowed = M.tol.audit * (1 + Math.abs(upper));
      for (const reach of REACHES) {
        const span = near.map(v => reach * Math.max(1, Math.abs(v)));
        const inner = { lo: near.map((v, j) => Math.max(bounds.lo[j], v - span[j])), hi: near.map((v, j) => Math.min(bounds.hi[j], v + span[j])) };
        if (![...inner.lo, ...inner.hi].every(Number.isFinite)) continue;
        const certificate = { kind: 'convex', lower: upper - 0.9 * allowed, upper, xUpper: exact.map(v => Q.toString(v)), lambda, box: { lo: bounds.lo, hi: bounds.hi }, inner };
        if (provesConvexFloat(M, certificate, fixed)) return { certificate, x: near };
      }
      return null;
    }
    return null;
  } catch (e) {
    if (e instanceof Error) return null;
    throw e;
  }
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
    const proved = convex && !(gap && gap.found.settled) ? convexProof(M, gap ? gap.x : x) : null;
    if (proved) return { x: proved.x, convex, proof: { problem: null, certificate: proved.certificate }, after: out => { out.gap = convexGap(M, proved.certificate); assumption(M, [M.obj.ast], out); } };
    if (!gap && !convex && !moved) return null;
    if (!gap) return { x, proof: null, convex, after: () => {} };
    if (adrift(M, gap.x)) return { x: gap.x, convex: false, proof: null, after: out => finishGap(gap, M, out) };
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
