import { boundsOf } from './box-sheet.js';

const DIGITS = 8;
const EDGE = 1e-9;
const RESIDUAL = 1e-12;
const GOAL = 4e-16;
const REPAIR = 16;
const NEAR = 1e-5;
const BETWEEN = [0.381966, 0.5];

function slackOf(c, E) {
  const l = c.l(E);
  const r = c.r(E);
  return RESIDUAL * ((l === 0 || r === 0 ? 1 : 0) + c.s * (Math.abs(l) + Math.abs(r)));
}

function holds(M, c, E) {
  const d = (c.l(E) - c.r(E)) * c.s;
  if (!Number.isFinite(d)) return false;
  if (c.op === '=') return Math.abs(d) <= slackOf(c, E);
  const v = c.op === '<' ? d : -d;
  return c.strict && !c.tightened ? v < -Math.min(M.tol.audit, 1e-9) : v <= 0;
}

function rulesHold(M, z) {
  const E = M.run(z);
  return M.cons.every(c => holds(M, c, E));
}

export function limitsHold(M, z) {
  const E = M.run(z);
  return M.cons.every(c => c.op === '=' || holds(M, c, E));
}

function breach(M, z) {
  const E = M.run(z);
  return M.cons.reduce((worst, c) => {
    const d = (c.l(E) - c.r(E)) * c.s;
    return Math.max(worst, c.op === '=' ? Math.abs(d) : c.op === '<' ? d : -d);
  }, 0);
}

function edgesOf(M) {
  try {
    return boundsOf(M);
  } catch (e) {
    if (e instanceof RangeError) return null;
    throw e;
  }
}

function toEdges(M, x, goal) {
  const edges = edgesOf(M);
  let z = Array.from(x);
  if (!edges) return z;
  const moved = (j, v) => z.map((w, k) => (k === j ? v : w));
  const inside = z.map((v, j) => {
    const w = Math.min(edges.hi[j], Math.max(edges.lo[j], v));
    return Math.abs(w - v) <= EDGE * (1 + Math.abs(w)) ? w : v;
  });
  if (inside.some((v, j) => v !== z[j]) && rulesHold(M, inside)) z = inside;
  if (!M.obj) return z;
  for (let j = 0; j < z.length; j++) {
    for (const v of [edges.lo[j], edges.hi[j]]) {
      if (!Number.isFinite(v) || Math.abs(v - z[j]) > NEAR * (1 + Math.abs(z[j]))) continue;
      const next = moved(j, v);
      const g = goal(next);
      if (Number.isFinite(g) && g < goal(z) && rulesHold(M, next)) z = next;
    }
  }
  return z;
}

export function cleanPoint(M, x) {
  const goal = z => (M.obj ? M.obj.sign * M.obj.f(M.run(z)) : 0);
  const start = toEdges(M, x, goal);
  const base = goal(start);
  const limit = base + GOAL * Math.abs(base) + REPAIR * breach(M, start);
  const acceptable = z => rulesHold(M, z) && Number.isFinite(goal(z)) && goal(z) <= limit;
  let z = start.map(v => (v === 0 ? 0 : v));
  const sameRoot = (j, v) => M.obj || Math.abs(v - z[j]) <= NEAR * (1 + Math.abs(z[j])) || BETWEEN.every(t => {
    const p = z.slice();
    p[j] += (v - z[j]) * t;
    return rulesHold(M, p);
  });
  for (let j = 0; j < z.length; j++) {
    const options = [0, M.g0[j], ...Array.from({ length: DIGITS }, (_, d) => Number(z[j].toPrecision(d + 1)))];
    for (const v of options) {
      if (v === z[j] || !Number.isFinite(v)) continue;
      const next = z.slice();
      next[j] = v;
      if (acceptable(next) && sameRoot(j, v)) {
        z = next;
        break;
      }
    }
  }
  return z;
}
